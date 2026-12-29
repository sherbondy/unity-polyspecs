using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;
using UnityEditor;
using UnityEditor.Build.Player;

namespace PolySpecs.Editor
{
    // Game objects in a saved scene belong to the Editor domain. Their
    // standalone methods must come from a player compilation. Never edit a
    // source file or define UNITY_EDITOR in a translated player method.
    internal sealed partial class ScriptCompiler
    {
        // Values shared with EnvironmentProfile. Only immutable player facts
        // may control reachability. Time, focus, settings and input are dynamic.
        internal int? FixedPlatform {get;set;}
        internal bool DevelopmentPlayer {get;set;}

        int? FeatureValue(MethodBase call)
        {
            if(!call.IsStatic)return null;
            if(call.DeclaringType.Assembly==typeof(System.Diagnostics.Trace).Assembly&&
                call.DeclaringType.FullName=="System.Diagnostics.DiagnosticsConfiguration"&&
                call.Name=="get_SystemDiagnosticsSection")return 0;
            if(call.DeclaringType==typeof(System.Diagnostics.Debugger)&&call.Name=="IsLogging")return 0;
            if(PlatformFlag(call) is bool flag)return flag?1:0;
            if(FixedPlatform==null||call.GetParameters().Length!=0)return null;
            if(call.DeclaringType==typeof(UnityEngine.Application)){
                switch(call.Name){
                    case "get_isEditor":case "get_isBatchMode":return 0;
                    case "get_isPlaying":case "get_isMobilePlatform":return 1;
                    case "get_platform":return FixedPlatform;
                }
            }
            if(call.DeclaringType==typeof(UnityEngine.Debug)&&call.Name=="get_isDebugBuild"||
                call.DeclaringType==typeof(UnityEngine.Profiling.Profiler)&&call.Name=="get_supported")
                return DevelopmentPlayer?1:0;
            return null;
        }

        static int? SmallConstant(Instruction ins)
        {
            if(ins.code=="ldc.i4"&&ins.operand is int n)return n;
            if(ins.code=="ldc.i4.m1")return -1;
            if(ins.code.Length==8&&ins.code.StartsWith("ldc.i4.",StringComparison.Ordinal)&&
               ins.code[7]>='0'&&ins.code[7]<='8')return ins.code[7]-'0';
            return null;
        }

        // Preserve CLI offsets and exception boundaries. Never erase a
        // conditional that can also be entered with an unrelated stack.
        void SelectBackend(List<Instruction> il,MethodBody body)
        {
            var probes=new Dictionary<int,int>();
            for(int i=0;i<il.Count;i++){
                if(il[i].code=="call"&&il[i].operand is MethodBase m&&FeatureValue(m) is int v)
                    probes.Add(i,v);
                else if(i>0&&i+1<il.Count&&il[i-1].code=="ldarg.0"&&il[i].code=="call"&&
                    il[i].operand is MethodBase layout&&ManagedLayoutProbe(layout)&&
                    il[i+1].code is "brtrue" or "brfalse")probes.Add(i,0);
            }
            if(probes.Count==0)return;
            var targets=new HashSet<int>();
            foreach(var x in il){
                if(x.opcode.FlowControl is FlowControl.Branch or FlowControl.Cond_Branch){
                    if(x.operand is int loc)targets.Add(loc);
                    else if(x.operand is int[] offsets)targets.UnionWith(offsets);
                }
            }
            foreach(var c in body.ExceptionHandlingClauses){
                targets.Add(c.TryOffset);targets.Add(c.TryOffset+c.TryLength);
                targets.Add(c.HandlerOffset);targets.Add(c.HandlerOffset+c.HandlerLength);
                if(c.Flags==ExceptionHandlingClauseOptions.Filter)targets.Add(c.FilterOffset);
            }
            // A platform probe stored in a local remains constant until a
            // second write, an escaping address or a control-flow boundary.
            // Retain the assignment for other uses. Erase only the load and
            // branch when replacing the known decision below.
            var locals=new Dictionary<int,int>();
            var escaped=new HashSet<int>(il.Where(ins=>ins.code=="ldloca").Select(Slot));
            for(int i=0;i<il.Count;i++){
                var ins=il[i];
                if(targets.Contains(ins.offset))locals.Clear();
                if(ins.code.StartsWith("stloc",StringComparison.Ordinal)){
                    int index=Slot(ins);
                    if(!escaped.Contains(index)&&!targets.Contains(ins.offset)&&probes.TryGetValue(i-1,out int value)){
                        var element=body.LocalVariables[index].LocalType;
                        if(element==typeof(int)||element==typeof(bool)||element.IsEnum||!element.IsValueType){
                            locals[index]=value;
                            continue;
                        }
                    }
                    locals.Remove(index);
                }else if(ins.code!="ldloca"&&ins.code.StartsWith("ldloc",StringComparison.Ordinal)&&
                         locals.TryGetValue(Slot(ins),out int known))probes[i]=known;
                if(ins.opcode.FlowControl is FlowControl.Branch or FlowControl.Return or FlowControl.Throw)locals.Clear();
            }
            static void Erase(Instruction p){p.code="nop";p.opcode=OpCodes.Nop;p.operand=null;}
            foreach(var probe in probes){
                int begin=probe.Key,i=begin+1,v=probe.Value;
                if(i>=il.Count)continue;
                bool? take=null;
                if(il[i].code is "brtrue" or "brfalse")take=(v!=0)==(il[i].code=="brtrue");
                else{
                    int? other=SmallConstant(il[i]);
                    if(other!=null)i++;
                    else if(begin>0&&(other=SmallConstant(il[begin-1]))!=null)begin--;
                    if(other==null||i>=il.Count)continue;
                    bool equal=v==other;
                    if(il[i].code is "beq" or "bne.un")take=equal==(il[i].code=="beq");
                    else if(il[i].code=="ceq"&&++i<il.Count&&il[i].code is "brtrue" or "brfalse")
                        take=equal==(il[i].code=="brtrue");
                }
                if(!take.HasValue)continue;
                bool external=false;
                for(int k=begin+1;k<=i;k++)external|=targets.Contains(il[k].offset);
                if(external)continue;
                // An instance probe consumes the receiver. Leave its
                // evaluation in place, including at incoming branch targets.
                bool consume=il[begin].operand is MethodBase input&&!input.IsStatic;
                for(int k=begin;k<i;k++)Erase(il[k]);
                if(consume){il[begin].code="pop";il[begin].opcode=OpCodes.Pop;}
                if(take.Value){il[i].code="br";il[i].opcode=OpCodes.Br;}
                else Erase(il[i]);
            }
        }

        readonly Dictionary<Assembly,Assembly> playerCopies = new Dictionary<Assembly,Assembly>();
        readonly Dictionary<MethodBase,MethodBase> playerMethods = new Dictionary<MethodBase,MethodBase>();
        readonly HashSet<string> sourceNames = new HashSet<string>(StringComparer.Ordinal);
        readonly HashSet<string> playerModules = new HashSet<string>(StringComparer.Ordinal);
        readonly HashSet<string> editorModules = new HashSet<string>(StringComparer.Ordinal);
        static readonly Dictionary<string,byte[]> deferred = new Dictionary<string,byte[]>(StringComparer.Ordinal);
        bool playerReady;
        static readonly Dictionary<string,Assembly> images = new Dictionary<string,Assembly>(StringComparer.Ordinal);
        static readonly HashSet<Assembly> loadedImages = new HashSet<Assembly>();
        static string imageKey;

        // Use the same assembly context for discovery, player images, DLL
        // provenance and Cecil's resolver. With stream loading the CLR's
        // Location may be empty even for a file installed by Package Manager.
#if UNITY_6000_7_OR_NEWER
        internal static IEnumerable<Assembly> LoadedAssemblies() =>
            UnityEngine.Assemblies.CurrentAssemblies.GetLoadedAssemblies();
        internal static string SourcePath(Assembly assembly) =>
            UnityEngine.AssemblyExtension.GetLoadedAssemblyPath(assembly);
        static Assembly LoadImage(byte[] bytes) =>
            UnityEngine.Assemblies.CurrentAssemblies.LoadFromBytes(bytes);
#else
        internal static IEnumerable<Assembly> LoadedAssemblies() => AppDomain.CurrentDomain.GetAssemblies();
        internal static string SourcePath(Assembly assembly) => assembly.Location;
        static Assembly LoadImage(byte[] bytes) => Assembly.Load(bytes);
#endif

        // Saved components are Editor types, including Unity's engine types.
        // Some engine methods have completely different standalone bodies
        // (for example, property tracking or safety checks). Resolve those
        // implementations against the installed playback module. Never load
        // another copy of UnityEngine into the Editor domain.
        string engineDirectory;
        readonly Dictionary<Assembly,object> engineImages=new Dictionary<Assembly,object>();
        readonly Dictionary<Type,ILookup<string,object>> engineTypes=new Dictionary<Type,ILookup<string,object>>();
        static readonly Type CecilImage=Type.GetType("Mono.Cecil.ModuleDefinition, Unity.Cecil");

        void SelectEngineDirectory(BuildTarget target,ScriptingImplementation backend)
        {
            if(CecilImage==null)return;
            var root=BuildPipeline.GetPlaybackEngineDirectory(target,UnityEditor.BuildOptions.None,false);
            if(string.IsNullOrEmpty(root))return;
            var variant=backend==ScriptingImplementation.IL2CPP?"il2cpp":"mono";
            var folder=Path.Combine(root,"Variations",variant,"Managed");
            if(File.Exists(Path.Combine(folder,"UnityEngine.CoreModule.dll")))engineDirectory=folder;
        }

        static object EngineProperty(object item,string name)=>item.GetType().GetProperty(name).GetValue(item);
        static System.Collections.IList EngineList(object item,string name)=>(System.Collections.IList)EngineProperty(item,name);
        static string EngineName(object type)=>((string)EngineProperty(type,"FullName")).Replace('/','+');

        ILookup<string,object> EngineDeclarations(Type owner)
        {
            if(engineTypes.TryGetValue(owner,out var names))return names;
            engineTypes.Add(owner,null);
            var assembly=owner.Assembly;
            if(!engineImages.TryGetValue(assembly,out var image)){
                var id=assembly.GetName().Name;
                if(!id.StartsWith("UnityEngine.",StringComparison.Ordinal)||!id.EndsWith("Module",StringComparison.Ordinal)||
                    id.IndexOfAny(new[]{'/','\\',':'})>=0||!PlayerSource(assembly))return null;
                var path=Path.Combine(engineDirectory,id+".dll");
                if(!File.Exists(path))return null;
                // Keep the in-memory metadata local to this compiler. The
                // file closes before Cecil visits any method bodies.
                var bytes=new MemoryStream(File.ReadAllBytes(path),false);
                image=CecilImage.GetMethod("ReadModule",new[]{typeof(Stream)}).Invoke(null,new object[]{bytes});
                engineImages.Add(assembly,image);
            }
            var type=CecilImage.GetMethod("GetType",new[]{typeof(string)}).Invoke(image,new object[]{owner.FullName.Replace('+','/')});
            if(type==null)return null;
            return engineTypes[owner]=EngineList(type,"Methods").Cast<object>()
                .ToLookup(x=>(string)EngineProperty(x,"Name"),StringComparer.Ordinal);
        }

        static readonly MethodBody EmptyFrame=typeof(ScriptCompiler)
            .GetMethod(nameof(NoEngineLocals),BindingFlags.NonPublic|BindingFlags.Static).GetMethodBody();
        static void NoEngineLocals(){}

        List<Instruction> EngineProgram(MethodBase method,ref MethodBody frame)
        {
            if(engineDirectory==null||method.DeclaringType==null||method.IsGenericMethod||
                method.DeclaringType.IsGenericType)return null;
            var methods=EngineDeclarations(method.DeclaringType);
            if(methods==null)return null;
            if(method is ConstructorInfo){
                // Some Editor static constructors only subscribe to domain
                // cleanup. If the player has no initializer, never run them.
                if(!method.IsStatic||methods.Contains(method.Name))return null;
                frame=EmptyFrame;
                return new List<Instruction>{new Instruction{code="ret",opcode=OpCodes.Ret}};
            }
            if(method is not MethodInfo declaration)return null;
            object found=null;
            foreach(var candidate in methods[method.Name]){
                if((bool)EngineProperty(candidate,"IsStatic")!=method.IsStatic||
                    (bool)EngineProperty(candidate,"HasGenericParameters")||
                    !(bool)EngineProperty(candidate,"HasBody")||
                    EngineName(EngineProperty(candidate,"ReturnType"))!=SignatureType(declaration.ReturnType))continue;
                var parameters=EngineList(candidate,"Parameters");
                if(!parameters.Cast<object>().Select(p=>EngineName(EngineProperty(p,"ParameterType")))
                    .SequenceEqual(method.GetParameters().Select(p=>SignatureType(p.ParameterType))))continue;
                if(found!=null)return null; // ambiguous across type forwarding or modifiers
                found=candidate;
            }
            if(found==null)return null;
            var body=EngineProperty(found,"Body");
            // Reuse the regular instruction compiler for closed programs.
            // Metadata tokens, local slots and handlers must never address
            // a different module. Leave those on the managed binding path.
            if((bool)EngineProperty(body,"HasVariables")||(bool)EngineProperty(body,"HasExceptionHandlers"))return null;
            var code=new List<Instruction>();
            foreach(object entry in EngineList(body,"Instructions")){
                var raw=EngineProperty(entry,"OpCode");
                if(!Ops.TryGetValue((short)EngineProperty(raw,"Value"),out var op))return null;
                object value=EngineProperty(entry,"Operand");
                switch(op.OperandType){
                    case OperandType.InlineNone:break;
                    case OperandType.ShortInlineI:value=Convert.ToInt32(value);break;
                    case OperandType.InlineI:case OperandType.InlineI8:
                    case OperandType.InlineR:case OperandType.ShortInlineR:
                    case OperandType.InlineString:break;
                    default:return null;
                }
                code.Add(new Instruction{code=op.Name.EndsWith(".s",StringComparison.Ordinal)?
                    op.Name.Substring(0,op.Name.Length-2):op.Name,opcode=op,offset=(int)EngineProperty(entry,"Offset"),operand=value});
            }
            if(code.Count==0)return null;
            frame=EmptyFrame;
            return code;
        }

        internal static BuildTarget ManagedTarget(ScriptTarget choice,BuildTarget active)=>choice switch {
            ScriptTarget.Active=>active,
            ScriptTarget.Linux64=>BuildTarget.StandaloneLinux64,
            _=>throw new ArgumentOutOfRangeException(nameof(choice))
        };

        // Keep callback and export builds aligned. Leave Editor assemblies
        // and the project's PlayerSettings untouched.
        internal static string[] PlayerDefines(bool profileFrames)=>profileFrames
            ?new[]{"POLYSPECS","POLYSPECS_STANDALONE","ENABLE_PROFILER"}
            :new[]{"POLYSPECS","POLYSPECS_STANDALONE"};

        // A player compile can fail even in a clean Editor project. Unity
        // reports some C# errors only to the console. Collect bounded source
        // locations during this compile and never persist the full log.
        internal sealed class PlayerDiagnostics
        {
            static readonly System.Text.RegularExpressions.Regex Location=new System.Text.RegularExpressions.Regex(
                @"(?:^|[/\\\s])((?:Assets|Packages|Library[/\\]PackageCache)[/\\][^\n\r<>:*?""|]{1,384}?\.cs)\((\d{1,9}),(\d{1,9})\)\s*:\s*error (CS\d{4,6})\b",
                System.Text.RegularExpressions.RegexOptions.CultureInvariant);
            static readonly System.Text.RegularExpressions.Regex MissingModule=new System.Text.RegularExpressions.Regex(
                @"\AFailed to compile player scripts because the player build support for '([A-Za-z0-9_.-]{1,96})' is not installed\.[\r\n]*\z",
                System.Text.RegularExpressions.RegexOptions.CultureInvariant);
            string module;
            internal string MissingBuildSupport(BuildTarget target,ScriptingImplementation backend)
            {
                lock(errors){
                    if(module==null)return null;
                    // The core player can be present without the optional
                    // backend module. Do not edit PlayerSettings or quietly
                    // change ENABLE_IL2CPP in a game that depends on it.
                    return "Unity cannot compile for "+target+" with "+backend+
                        ". Install matching build support ("+module+") for this Editor in Unity Hub or choose an installed "+
                        "scripting backend in Player Settings. Changing the backend can change player defines.";
                }
            }
            readonly List<string> errors=new List<string>();
            internal void Receive(string message,string stack,UnityEngine.LogType level)
            {
                if(string.IsNullOrEmpty(message)||level!=UnityEngine.LogType.Error&&level!=UnityEngine.LogType.Exception)return;
                lock(errors){
                    if(message.Length<=256){
                        var missing=MissingModule.Match(message);
                        if(missing.Success){module=missing.Groups[1].Value;return;}
                    }
                    if(errors.Count>=5)return;
                    var value=message.Length>32768?message.Substring(0,32768):message;
                    foreach(System.Text.RegularExpressions.Match m in Location.Matches(value)){
                        var g=m.Groups;
                        var path=g[1].Value.Replace('\\','/');
                        if(path.Contains("/../")||path.Contains("\t"))continue;
                        var entry=g[4].Value+" "+path+"("+g[2].Value+","+g[3].Value+")";
                        if(!errors.Contains(entry))errors.Add(entry);
                        if(errors.Count>=5)break;
                    }
                }
            }
            internal string Summary()
            {
                lock(errors)return string.Join(", ",errors);
            }
        }

        static void CompilePlayer(BuildTarget target,BuildTargetGroup group,ScriptingImplementation backend,string[] defines,string dir)
        {
            var diagnostics=new PlayerDiagnostics();
            UnityEngine.Application.logMessageReceivedThreaded+=diagnostics.Receive;
            try{
                var result=PlayerBuildInterface.CompilePlayerScripts(new ScriptCompilationSettings {
                    target=target,group=group,options=ScriptCompilationOptions.None,extraScriptingDefines=defines
                },dir);
                if(result.assemblies!=null&&result.assemblies.Count!=0)return;
                throw new InvalidOperationException("Unity did not produce player assemblies for "+target+". Inspect the player compiler errors.");
            }
            catch(Exception error){
                var missing=diagnostics.MissingBuildSupport(target,backend);
                if(missing!=null)throw new InvalidOperationException(missing,error);
                var summary=diagnostics.Summary();
                if(summary.Length==0)throw;
                throw new InvalidOperationException("Unity failed to compile for "+target+". "+summary+
                    ". Check the Unity Console for details and keep Editor-only APIs out of player assemblies.",error);
            }
            finally{
                UnityEngine.Application.logMessageReceivedThreaded-=diagnostics.Receive;
            }
        }

        // Unity unloads this static cache on script reload. Switching build
        // targets, changing defines or replacing script assemblies invalidates
        // the key. Unity owns the incremental compiler cache under Library.
        internal void PreparePlayerCode(ScriptTarget choice,bool profileFrames)
        {
            var sources = scripts.Where(a=>sourceNames.Contains(a.GetName().Name)).OrderBy(a=>a.FullName,StringComparer.Ordinal).ToArray();
            var target=ManagedTarget(choice,EditorUserBuildSettings.activeBuildTarget);
            report.playerTarget=target.ToString();
            if(playerModules.Count==0)return;
            var group = BuildPipeline.GetBuildTargetGroup(target);
            var named = UnityEditor.Build.NamedBuildTarget.FromBuildTargetGroup(group);
            var defines=PlayerDefines(profileFrames);
            var backend=PlayerSettings.GetScriptingBackend(named);
            SelectEngineDirectory(target,backend);
            var profile=PlayerSettings.GetApiCompatibilityLevel(named);
            var key=target+":"+backend+":"+profile+":"+string.Join(";",defines)+":"+PlayerSettings.GetScriptingDefineSymbols(named)+":"+
                string.Join(";",playerModules.OrderBy(n=>n,StringComparer.Ordinal)) + ":" +
                string.Join(";",sources.Select(a=>a.GetName().Name+"="+a.ManifestModule.ModuleVersionId.ToString("N")));
            if (key!=imageKey)
            {
                var dir = Path.GetFullPath("Library/PolySpecs/Player-"+Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(dir);
                try
                {
                    CompilePlayer(target,group,backend,defines,dir);
                    // Some package assemblies first become reachable while
                    // capturing a scene, nested prefab or ScriptableObject.
                    // Retain the current player bytes in memory for those
                    // late roots, without loading or rooting entire packages.
                    var candidates=new Dictionary<string,byte[]>(StringComparer.Ordinal);
                    foreach(var name in playerModules){
                        var file=Path.Combine(dir,name+".dll");
                        if(File.Exists(file))candidates.Add(name,File.ReadAllBytes(file));
                    }
                    imageKey=null;
                    imageScope=null;
                    images.Clear();
                    identityImages.Clear();
                    BindImages(sources,candidates,dir);
                    deferred.Clear();
                    foreach(var pair in candidates)deferred.Add(pair.Key,pair.Value);
                    imageKey=key;
                }
                finally
                {
                    if(Directory.Exists(dir))Directory.Delete(dir,true);
                }
            }
            playerReady=true;
            foreach(var source in sources)IncludeModule(source);
            // uGUI is built from package source. Its ordinary managed helpers
            // must follow player defines too, without reclassifying component
            // types that already have an engine implementation.
            IncludeModule(typeof(UnityEngine.UI.Graphic).Assembly,false);
            foreach(var assembly in LoadedAssemblies())
                if(assembly.GetName().Name=="Unity.RenderPipelines.Core.Runtime"&&PlayerSource(assembly))
                    IncludeModule(assembly,false);
        }

        void IncludeModule(Assembly source,bool gameCode=true)
        {
            if(!playerReady||!PlayerSource(source)||playerCopies.ContainsKey(source))return;
            var name=source.GetName().Name;
            if(editorModules.Contains(name))
                throw new NotSupportedException(name+" is Editor-only. Move the runtime component into a player assembly.");
            if(!playerModules.Contains(name))return; // Precompiled player plug-in.
            if(!images.TryGetValue(name,out var copy)){
                if(!deferred.ContainsKey(name))
                    throw new NotSupportedException("Unity did not emit a player image for "+name+". Check platform filters and define constraints.");
                // Do not load every installed package just to compile a
                // late reference. Its player image needs a private name too.
                BindImages(new[]{source},deferred,null);
                copy=images[name];
            }
            playerCopies.Add(source,copy);
            if(!gameCode)return;
            scripts.Add(source);
            scripts.Add(copy);
        }

        internal static Stream MetadataStream(Module module)
        {
            var asm=module.Assembly;
            var name=ModuleName(asm);
            if(images.TryGetValue(name,out var image)&&image==asm&&deferred.TryGetValue(name,out var bytes))
                return new MemoryStream(bytes,false);
            var path=module==asm.ManifestModule ? SourcePath(asm) : null;
            return File.OpenRead(string.IsNullOrEmpty(path)?module.FullyQualifiedName:path);
        }

        static bool PlayerSource(Assembly asm) => !loadedImages.Contains(asm);
        Assembly Player(Assembly source) => playerCopies.TryGetValue(source,out var image)?image:source;
        Assembly ImageIdentity(Assembly source) => playerCopies.TryGetValue(source,out var player)?player:
            playerReady&&identityImages.TryGetValue(source,out var peer)?peer:source;
        // The Editor's asset database only recognizes types from the loaded
        // project domain. Convert back at that boundary, never for codegen.
        internal Type EditorType(Type type)
        {
            if(type==null||type.IsGenericParameter)return type;
            if(type.IsByRef)return EditorType(type.GetElementType()).MakeByRefType();
            if(type.IsPointer)return EditorType(type.GetElementType()).MakePointerType();
            if(type.IsArray)return type.GetArrayRank()==1?EditorType(type.GetElementType()).MakeArrayType():
                EditorType(type.GetElementType()).MakeArrayType(type.GetArrayRank());
            if(type.IsGenericType && !type.IsGenericTypeDefinition)
                return EditorType(type.GetGenericTypeDefinition()).MakeGenericType(type.GetGenericArguments().Select(EditorType).ToArray());
            if(!loadedImages.Contains(type.Assembly))return type;
            var source=playerCopies.FirstOrDefault(p=>p.Value==type.Assembly).Key??
                identityImages.FirstOrDefault(p=>p.Value==type.Assembly).Key;
            return source?.GetType(type.FullName,false)??type;
        }
        // Managed package components can bring in a player image after
        // another game assembly has already been bound. An interface on
        // that assembly may still belong to the original project domain.
        // Retain the real contract for reflection on the implementation.
        Type ResolveContract(Type type,Type contract)
        {
            if(contract.IsAssignableFrom(type))return contract;
            // The actual base or interface can still belong to the host
            // domain if its consumer was linked in an earlier batch. Resolve
            // the contract on the receiver, preserving closed type arguments.
            if(contract.IsInterface)return type.GetInterfaces().FirstOrDefault(t=>SameClosedType(t,contract));
            for(var p=type;p!=null;p=p.BaseType)if(SameClosedType(p,contract))return p;
            return null;
        }
        // Scene components are Editor objects. Method arguments and casts
        // may use the corresponding private player type. Build assignment
        // edges from the exact CLR contracts in both domains. Project the
        // target (once), never change the type of the object being tested.
        IEnumerable<Type> ContractForms(IEnumerable<Type> requested)
        {
            var result=new HashSet<Type>();
            foreach(var type in requested){
                if(!result.Add(type)||!playerReady||identityImages.Count==0||
                   type.IsGenericParameter||type.IsPointer||type.IsByRef)continue;
                if(!type.IsGenericType&&!type.HasElementType&&
                   !loadedImages.Contains(type.Assembly)&&!identityImages.ContainsKey(type.Assembly))continue;
                Type host=null,player=null;
                // A sibling can legitimately be absent under player defines.
                // Generic constraints can likewise differ across domains.
                try{host=EditorType(type);}catch(ArgumentException){}
                try{player=PlayerType(type,true);}catch(ArgumentException){}catch(NotSupportedException){}
                if(host!=null)result.Add(host);
                if(player!=null)result.Add(player);
            }
            return result;
        }
        Type PlayerType(Type type)=>PlayerType(type,false);
        Type PlayerType(Type type,bool identity)
        {
            if(type==null||type.IsGenericParameter)return type;
            Type Map(Type t)=>PlayerType(t,identity);
            if(type.IsPointer)return Map(type.GetElementType()).MakePointerType();
            if(type.IsByRef)return Map(type.GetElementType()).MakeByRefType();
            if(type.IsArray)return type.GetArrayRank()==1?Map(type.GetElementType()).MakeArrayType():
                Map(type.GetElementType()).MakeArrayType(type.GetArrayRank());
            if(type.IsConstructedGenericType)
                return Map(type.GetGenericTypeDefinition()).MakeGenericType(type.GetGenericArguments().Select(Map).ToArray());
            var copy=identity?ImageIdentity(type.Assembly):Player(type.Assembly);
            if(copy==type.Assembly)return type;
            return copy.GetType(type.FullName,false) ??
                throw new NotSupportedException("Type is absent from the Unity player build: "+type.FullName);
        }

        // ldtoken can start in a host binding even when reflection is
        // backed by a separately compiled player image. Tokens belong to
        // one module. Resolve the declared field on the actual owner so
        // conditional declarations cannot redirect a handle by row number.
        internal FieldInfo DeclaredField(FieldInfo source,Type owner)
        {
            if(source.DeclaringType==owner)return source;
            const BindingFlags flags=BindingFlags.DeclaredOnly|BindingFlags.Public|BindingFlags.NonPublic|
                BindingFlags.Instance|BindingFlags.Static;
            FieldInfo match=null;
            foreach(var field in owner.GetFields(flags)){
                if(field.Name!=source.Name||field.IsStatic!=source.IsStatic||
                   !SameClosedType(field.FieldType,source.FieldType))continue;
                if(match!=null)throw new NotSupportedException("Ambiguous player field: "+owner.FullName+"."+source.Name);
                match=field;
            }
            return match??throw new NotSupportedException("No matching player field: "+owner.FullName+"."+source.Name);
        }

        readonly Dictionary<FieldInfo,bool> playerFields = new Dictionary<FieldInfo,bool>();
        // Serialized values come from Editor objects. Only overlay a value if
        // its declaration is also serialized by the compiled player. This
        // applies to private base fields and records inside lists as well.
        internal bool HasPlayerField(FieldInfo field)
        {
            if(!playerReady||!playerCopies.ContainsKey(field.DeclaringType.Assembly))return true;
            if(playerFields.TryGetValue(field,out var found))return found;
            var owner=PlayerType(field.DeclaringType);
            const BindingFlags flags=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.DeclaredOnly;
            var other=owner.GetField(field.Name,flags);
            found=other!=null&&!other.IsInitOnly&&!other.IsNotSerialized&&!DelegateField(other.FieldType)&&DictionaryField(other)&&
                (other.IsPublic||other.IsDefined(typeof(UnityEngine.SerializeField),false)||
                    other.IsDefined(typeof(UnityEngine.SerializeReference),false));
            if(found&&SignatureType(field.FieldType)!=SignatureType(other.FieldType)){
                report.Error("PS203",owner.FullName+"."+field.Name,
                    "Editor and player declare different field types. Use the same serialized type in both builds.");
                found=false;
            }
            playerFields.Add(field,found);
            return found;
        }

        MethodBase PlayerMethod(MethodBase method,bool slotIdentity=false)
        {
            if(method.DeclaringType==null)return method;
            var owner=method.DeclaringType.Assembly;
            if((slotIdentity?ImageIdentity(owner):Player(owner))==owner)return method;
            // An engine binding is keyed by its original CLR type. Resolve
            // a native-facing base slot across images for identity checks only.
            // The engine call itself must retain its original binding.
            if(!slotIdentity&&!Compiles(method.DeclaringType)&&!EngineBody(method))
                return method;
            if(!slotIdentity&&playerMethods.TryGetValue(method,out var retained))return retained;
            var type=PlayerType(method.DeclaringType,slotIdentity);
            const BindingFlags flags=BindingFlags.DeclaredOnly|BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Instance|BindingFlags.Static;
            var original=method is MethodInfo generic && generic.IsGenericMethod ? generic.GetGenericMethodDefinition():method;
            var parameters=original.GetParameters().Select(p=>SignatureType(p.ParameterType)).ToArray();
            var arity=original.IsGenericMethod?original.GetGenericArguments().Length:0;
            IEnumerable<MethodBase> candidates=method.IsConstructor?type.GetConstructors(flags).Cast<MethodBase>():type.GetMethods(flags);
            var result=candidates.FirstOrDefault(item=>item.Name==method.Name&&item.IsStatic==method.IsStatic&&
                (item.IsGenericMethod?item.GetGenericArguments().Length:0)==arity&&
                item.GetParameters().Select(p=>SignatureType(p.ParameterType)).SequenceEqual(parameters));
            if(result==null)throw new NotSupportedException("Method is absent from the Unity player build: "+type.FullName+"."+method.Name);
            if(arity>0&&!method.IsGenericMethodDefinition)result=((MethodInfo)result).MakeGenericMethod(method.GetGenericArguments().Select(t=>PlayerType(t,slotIdentity)).ToArray());
            if(!slotIdentity)playerMethods.Add(method,result);
            return result;
        }
    }
}
