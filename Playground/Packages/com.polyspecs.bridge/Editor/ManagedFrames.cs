using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool IncludeSourceLocations {get;set;}
        bool needsFrames,needsFrameMethods,needsFrameFiles,needsCurrent,needsUnityTrace,needsLogFrames;
        readonly List<(int offset,int pc)> frameSites=new List<(int,int)>();
        static readonly Dictionary<string,(byte[] image,byte[] pdb)> frameSources=
            new Dictionary<string,(byte[],byte[])>(StringComparer.Ordinal);

        // Player images use a temporary directory. Save the original image
        // next to its symbols, before Cecil gives the player a private name.
        // Entries expire with the normal player cache, never per-scene.
        static void CapturePlayerSymbols(Dictionary<string,byte[]> images,string directory)
        {
            frameSources.Clear();
            if(directory==null)return;
            foreach(var pair in images){
                var path=Path.Combine(directory,pair.Key+".pdb");
                if(File.Exists(path))frameSources[pair.Key]=(pair.Value,File.ReadAllBytes(path));
            }
        }

        string FrameCall(MethodBase method,string self,string arguments)
        {
            var owner=method.DeclaringType;
            var name=method.Name;
            if(owner==typeof(UnityEngine.Debug)&&name=="ExtractStackTraceNoAlloc"){
                needsUnityTrace=needsFrames=needsFrameFiles=true;
                EnableAddresses();
                return "R.frames.writeTrace(..."+arguments+")";
            }
            if(owner==typeof(Environment)&&name=="get_StackTrace"){
                needsFrames=true;
                return "R.frames.environment()";
            }
            if(owner==typeof(MethodBase)&&name=="GetCurrentMethod"){
                needsCurrent=needsFrames=needsFrameMethods=true;
                return "R.frames.current()";
            }
            if(typeof(Exception).IsAssignableFrom(owner)&&name is "get_StackTrace" or "get_TargetSite"){
                needsFrames=true;
                if(name=="get_TargetSite")needsFrameMethods=true;
                return null;
            }
            bool trace=owner==typeof(System.Diagnostics.StackTrace);
            if(!trace&&owner!=typeof(System.Diagnostics.StackFrame))return null;
            var pars=method.GetParameters();
            if(name==".ctor"&&pars.Length>0&&pars[0].ParameterType==typeof(System.Threading.Thread))
                UsesScheduling=true;
            needsFrames=true;
            if(name=="GetMethod")needsFrameMethods=true;
            if(name.StartsWith("GetFile",StringComparison.Ordinal)||
               name==".ctor"&&pars.Any(p=>p.ParameterType==typeof(bool)))needsFrameFiles=true;
            if(name=="GetFrames")UsesValueContracts=true;
            var signature=name==".ctor"?string.Concat(pars.Select(p=>
                p.ParameterType==typeof(int)?"i":p.ParameterType==typeof(bool)?"b":
                p.ParameterType==typeof(string)?"s":p.ParameterType==typeof(Exception)?"e":
                p.ParameterType==typeof(System.Diagnostics.StackFrame)?"f":
                p.ParameterType==typeof(System.Threading.Thread)?"t":
                throw new NotSupportedException("Unsupported managed stack parameter "+p.ParameterType))):"";
            return "R.frames."+(trace?"trace":"frame")+"("+Quote(name)+","+self+","+arguments+","+Quote(signature)+")";
        }

        // Register actual IL sites while lowering. Insert probes only after
        // linking, using the same relocation table as yield and catch edits.
        // Builds with no trace API pay no per-instruction or image cost.
        void NoteFrameSite(int offset,Instruction i)
        {
            var op=i.code;
            if(op is "call" or "callvirt" or "calli" or "newobj" or "throw" or "castclass" or "unbox" or
                "unbox.any" or "newarr" or "ldlen" or "ldfld" or "ldflda" or "stfld" or "ldsfld" or
                "stsfld" or "ldsflda" or "div" or "div.un" or "rem" or "rem.un" or "ldvirtftn" or
                "ldobj" or "stobj" or "ckfinite"||
                op.StartsWith("ldelem",StringComparison.Ordinal)||op.StartsWith("stelem",StringComparison.Ordinal)||
                op.StartsWith("ldind",StringComparison.Ordinal)||op.StartsWith("stind",StringComparison.Ordinal)||
                op.Contains(".ovf"))
                frameSites.Add((offset,i.offset));
        }

        static string FrameFilename(string path)
        {
            // Keep the basename only. Portable PDBs may refer to a host
            // home directory, an absolute CI path or a source server URL.
            if(string.IsNullOrEmpty(path))return null;
            var leaf=path.Replace('\\','/');
            int suffix=leaf.IndexOfAny(new[]{'?','#'});
            if(suffix>=0)leaf=leaf.Substring(0,suffix);
            leaf=leaf.Substring(leaf.LastIndexOf('/')+1);
            return leaf.Length!=0&&leaf.Length<=255&&leaf!="."&&leaf!=".."&&!leaf.Any(char.IsControl)?leaf:null;
        }

        void ReadFramePoints(Assembly assembly,IEnumerable<int> indices,JArray entries)
        {
            if(CecilImage==null)return;
            var name=ModuleName(assembly);
            if(!frameSources.TryGetValue(name,out var src))return;
            try{
                using var pe=new MemoryStream(src.image,false);
                using var pdb=new MemoryStream(src.pdb,false);
                var options=CecilImage.Assembly.GetType("Mono.Cecil.ReaderParameters",true);
                var reader=Activator.CreateInstance(options);
                var provider=CecilImage.Assembly.GetType("Mono.Cecil.Cil.PortablePdbReaderProvider",true);
                options.GetProperty("ReadSymbols").SetValue(reader,true);
                options.GetProperty("SymbolReaderProvider").SetValue(reader,Activator.CreateInstance(provider));
                options.GetProperty("SymbolStream").SetValue(reader,pdb);
                using var image=(IDisposable)CecilImage.GetMethod("ReadModule",new[]{typeof(Stream),options})
                    .Invoke(null,new object[]{pe,reader});
                if((Guid)EngineProperty(image,"Mvid")!=assembly.ManifestModule.ModuleVersionId)return;
                var resolve=CecilImage.GetMethod("LookupToken",new[]{typeof(int)});
                var files=new Dictionary<string,int>(StringComparer.Ordinal);
                var names=(JArray)(types["$frameFiles"]??=new JArray());
                foreach(var id in indices){
                    var method=methods[id];
                    var definition=resolve.Invoke(image,new object[]{method.MetadataToken});
                    if(definition==null||!Equals(EngineProperty(definition,"Name"),method.Name))continue;
                    var owner=EngineProperty(definition,"DeclaringType");
                    var declaring=method.DeclaringType;
                    if(declaring.IsGenericType)declaring=declaring.GetGenericTypeDefinition();
                    if(((string)EngineProperty(owner,"FullName")).Replace('/','+')!=declaring.FullName)continue;
                    var debug=EngineProperty(definition,"DebugInformation");
                    if(!(bool)EngineProperty(debug,"HasSequencePoints"))continue;
                    var points=new JArray();
                    foreach(var point in (IEnumerable)EngineProperty(debug,"SequencePoints")){
                        int offset=(int)EngineProperty(point,"Offset");
                        int line=(int)EngineProperty(point,"StartLine");
                        if(line==0xfeefee)continue;
                        var document=EngineProperty(point,"Document");
                        var file=FrameFilename((string)EngineProperty(document,"Url"));
                        if(file==null)continue;
                        if(!files.TryGetValue(file,out var index)){
                            index=names.Count;
                            names.Add(file);
                            files.Add(file,index);
                        }
                        points.Add(offset);points.Add(index);points.Add(line);points.Add((int)EngineProperty(point,"StartColumn"));
                    }
                    if(points.Count!=0)entries[id]["points"]=points;
                }
            }catch(Exception e) when(e is TargetInvocationException or BadImageFormatException or IOException or TypeLoadException){
                // Optional symbols can be stripped or use a platform format.
                // Keep IL offsets and method identities for such modules.
                report.Warn("PS522",name,"No matching portable symbols. Managed frames have IL offsets but no file locations.");
            }
        }

        readonly Dictionary<MethodBase,JObject> frameMethods=new Dictionary<MethodBase,JObject>();
        static MethodBase FrameDeclaration(MethodBase method)
        {
            if(method.DeclaringType.IsConstructedGenericType)
                return method.Module.ResolveMethod(method.MetadataToken);
            return method is MethodInfo m&&m.IsGenericMethod&&!m.IsGenericMethodDefinition?
                m.GetGenericMethodDefinition():method;
        }
        void LinkFrameMethods()
        {
            if(!needsFrameMethods)return;
            UsesValueContracts=true;
            typeRequests.Add("get_Module");
            types["$reflection"]??=new JObject();
            var pending=methods.ToArray();
            foreach(var method in needsCurrent?pending.Concat(pending.Select(FrameDeclaration)):pending){
                if(frameMethods.ContainsKey(method))continue;
                var owner=method.DeclaringType;
                var parameters=method.GetParameters();
                var row=new JObject{
                    {"owner",Descriptor(owner)},{"name",method.Name},{"token",method.MetadataToken},
                    {"flags",(method.IsPublic?16:32)|(method.IsStatic?8:4)},
                    {"convention",(int)method.CallingConvention},
                    {"args",new JArray(parameters.Select(p=>Descriptor(p.ParameterType)))}
                };
                if(method.IsConstructor||method is ConstructorInfo)row["ctor"]=true;
                if(method.ContainsGenericParameters)row["open"]=true;
                memberRoots.Add(owner);
                foreach(var p in parameters)memberRoots.Add(p.ParameterType);
                if(method is MethodInfo m){
                    row["returns"]=Descriptor(m.ReturnType);
                    memberRoots.Add(m.ReturnType);
                    if(m.IsGenericMethod){
                        var args=m.GetGenericArguments();
                        row["generic"]=new JArray(args.Select(Descriptor));
                        if(m.IsGenericMethodDefinition){
                            row["arity"]=args.Length;
                            row["definitions"]=new JArray();
                        }
                        foreach(var t in args)memberRoots.Add(t);
                    }
                }
                SignatureFacts(method,row);
                frameMethods.Add(method,row);
            }
        }

        // Unity's player trace uses C# numeric aliases. Resolve them once
        // per reached method. No JS stack or build machine paths are read.
        static string TraceType(Type type)
        {
            if(type.IsByRef)return TraceType(type.GetElementType())+"&";
            if(type.IsPointer)return TraceType(type.GetElementType())+"*";
            if(type.IsArray)return TraceType(type.GetElementType())+"["+new string(',',type.GetArrayRank()-1)+"]";
            if(type.IsGenericParameter)return type.Name;
            if(type.IsGenericType){
                var name=type.GetGenericTypeDefinition().FullName??type.Name;
                return name.Split('`')[0]+"<"+string.Join(",",type.GetGenericArguments().Select(TraceType))+">";
            }
            return type.FullName switch {
                "System.Boolean"=>"bool","System.Byte"=>"byte","System.SByte"=>"sbyte",
                "System.Int16"=>"short","System.UInt16"=>"ushort","System.Int32"=>"int",
                "System.UInt32"=>"uint","System.Int64"=>"long","System.UInt64"=>"ulong",
                "System.Char"=>"char","System.Single"=>"single","System.Double"=>"double",
                "System.String"=>"string","System.Object"=>"object",_=>type.FullName??type.Name
            };
        }
        static string UnityFrameLabel(MethodBase method)
        {
            var owner=method.DeclaringType;
            var parameters=method.GetParameters().Select(p=>TraceType(p.ParameterType));
            return TraceType(owner)+":"+method.Name+" ("+string.Join(",",parameters)+")";
        }

        void FinishFrames()
        {
            if(!needsFrames&&!needsLogFrames)return;
            if(needsLogFrames&&debugCalls.Count>0)
                types["$logLabels"]=new JArray(debugCalls.OrderBy(p=>p.Value).Select(p=>UnityFrameLabel(p.Key)));
            var data=new JArray();
            foreach(var method in methods){
                if(frameMethods.TryGetValue(method,out var row)){
                    data.Add(row);
                    // GetCurrentMethod resolves MethodDef, while frames
                    // preserve both constructed type and method arguments.
                    if(needsCurrent){
                        var open=FrameDeclaration(method);
                        if(open!=method)row["declaration"]=frameMethods[open];
                    }
                }
                else data.Add(new JObject{{"owner",Descriptor(method.DeclaringType)},{"name",method.Name}});
            }
            if(needsUnityTrace||needsLogFrames)
                for(int i=0;i<methods.Count;i++)data[i]["label"]=UnityFrameLabel(methods[i]);
            types["$frames"]=data;
            // A release player can inspect methods and IL offsets without
            // shipping the source map available on the build machine.
            if(!needsFrameFiles||!IncludeSourceLocations)return;
            foreach(var group in Enumerable.Range(0,methods.Count).GroupBy(i=>methods[i].Module.Assembly))
                ReadFramePoints(group.Key,group,data);
        }
    }
}
