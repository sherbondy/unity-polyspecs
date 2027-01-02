using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // A missing set means unknown, never "no assets". Follow the producers
        // of a stack slot back through every incoming edge. Never run a getter,
        // construct an attribute or read a field from the user's assembly.
        sealed class KeyChoices
        {
            const int MaxOptions=16, MaxChars=512;
            int remaining=3072;

            sealed class Frame
            {
                internal readonly MethodBase owner;
                internal readonly List<Instruction> code;
                internal readonly List<int>[] incoming;
                internal readonly object[][] args;
                internal readonly HashSet<int> aliased=new HashSet<int>();
                internal readonly Dictionary<(int,int),object[]> known=new Dictionary<(int,int),object[]>();

                internal Frame(MethodBase method,List<Instruction> il,object[][] parameters)
                {
                    owner=method;
                    code=il;
                    args=parameters;
                    incoming=new List<int>[il.Count];
                    var indices=new Dictionary<int,int>();
                    for(int i=0;i<il.Count;i++)indices.Add(il[i].offset,i);
                    for(int i=0;i<il.Count;i++){
                        var op=il[i];
                        if(op.height<0)continue;
                        if(op.code=="ldloca")aliased.Add(~Slot(op));
                        if(op.code=="ldarga"||op.code.StartsWith("starg",StringComparison.Ordinal))aliased.Add(Slot(op));
                        void Edge(int next)=>(incoming[next]??=new List<int>()).Add(i);
                        var control=op.opcode.FlowControl;
                        if(control==FlowControl.Branch||control==FlowControl.Cond_Branch){
                            if(op.operand is int[] offsets)foreach(int offset in offsets)Edge(indices[offset]);
                            else Edge(indices[(int)op.operand]);
                        }
                        if(control!=FlowControl.Branch&&control!=FlowControl.Return&&control!=FlowControl.Throw&&i+1<il.Count)
                            Edge(i+1);
                    }
                }
            }

            static bool Simple(MethodBody body,List<Instruction> code)=>
                body.ExceptionHandlingClauses.Count==0&&code.Count<=2048&&
                !code.Any(i=>i.code is "jmp" or "calli" or "arglist" or "localloc" or "cpblk" or "initblk");

            readonly Frame root;
            internal KeyChoices(MethodBase owner,MethodBody body,List<Instruction> code,object[][] args=null)
            {
                if(Simple(body,code))root=new Frame(owner,code,args);
            }

            internal T[] Choices<T>(int site,int below) where T:class
            {
                if(root==null||remaining<=0)return null;
                int index=root.code[site].height-1-below;
                if(index<0)return null;
                var values=ReadSlot(root,site,index,0);
                return values!=null&&values.All(x=>x is T)?values.Cast<T>().ToArray():null;
            }

            // Negative slots track local definitions. A by-ref alias anywhere
            // in the body, even in a different block, defeats that refinement.
            object[] ReadSlot(Frame frame,int site,int slot,int depth)
            {
                if(--remaining<0||depth>96||site==0||frame.incoming[site]==null)return null;
                var key=(site,slot);
                if(frame.known.TryGetValue(key,out var found))return found;
                frame.known.Add(key,null); // A loop-carried value loses its bound.
                var values=new HashSet<object>();
                foreach(int prior in frame.incoming[site]){
                    if(--remaining<0)return null;
                    var op=frame.code[prior];
                    object[] choices;
                    if(slot<0){
                        if(frame.aliased.Contains(slot))return null;
                        bool write=op.code.StartsWith("stloc",StringComparison.Ordinal)&&~Slot(op)==slot;
                        choices=ReadSlot(frame,prior,write?op.height-1:slot,depth+1);
                    }else{
                        int top=frame.code[site].height-1;
                        if(slot>top)return null;
                        // All allowed IL instructions have zero or one output
                        // except dup. Prefixes and branches leave lower slots alone.
                        if(op.code=="dup")choices=ReadSlot(frame,prior,Math.Min(slot,top-1),depth+1);
                        else if(slot<top||op.opcode.StackBehaviourPush==StackBehaviour.Push0||
                            op.code is "call" or "callvirt"&&op.operand is MethodBase method&&
                            (!(method is MethodInfo info)||info.ReturnType==typeof(void)))
                            choices=ReadSlot(frame,prior,slot,depth+1);
                        else choices=Produce(frame,prior,depth+1);
                    }
                    if(choices==null)return null;
                    values.UnionWith(choices);
                    if(values.Count>MaxOptions)return null;
                }
                return frame.known[key]=values.Count==0?null:values.ToArray();
            }

            object[] Produce(Frame frame,int site,int depth)
            {
                var op=frame.code[site];
                object[] Input(int below=0)=>ReadSlot(frame,site,op.height-1-below,depth);
                if(op.code=="ldstr"&&op.operand is string s&&s.Length<=MaxChars)return new object[]{s};
                if(op.code=="ldtoken"&&op.operand is Type token&&!token.ContainsGenericParameters)
                    return new object[]{token};
                if(op.code=="ldsfld"&&op.operand is FieldInfo field&&field.DeclaringType==typeof(string)&&field.Name=="Empty")
                    return new object[]{string.Empty};
                if(op.code.StartsWith("ldloc",StringComparison.Ordinal)&&op.code!="ldloca")
                    return ReadSlot(frame,site,~Slot(op),depth);
                if(op.code.StartsWith("ldarg",StringComparison.Ordinal)&&op.code!="ldarga"&&frame.args!=null){
                    int arg=Slot(op);
                    return frame.aliased.Contains(arg)?null:frame.args[arg];
                }
                if(op.code=="castclass")return Input();
                if(op.code is not ("call" or "callvirt")||!(op.operand is MethodInfo call))return null;
                if(call.DeclaringType==typeof(Type)&&call.Name=="GetTypeFromHandle")return Input();
                if((call.DeclaringType==typeof(MemberInfo)||call.DeclaringType==typeof(Type))&&call.Name=="get_Name"){
                    var types=Input();
                    if(types==null||!types.All(t=>t is Type type&&!type.HasElementType&&!type.IsGenericType&&
                        type.Name.Length<=MaxChars))return null;
                    return types.Cast<Type>().Select(t=>(object)t.Name).ToArray();
                }
                var parameters=call.GetParameters();
                if(parameters.Length>4||!call.IsStatic||call.ContainsGenericParameters||
                   parameters.Any(p=>p.ParameterType.IsByRef||p.ParameterType.IsPointer)||
                   (call.CallingConvention&CallingConventions.VarArgs)!=0)return null;
                if(call.DeclaringType==typeof(string)&&call.Name is "Concat" or "Format"&&
                   parameters.All(p=>p.ParameterType==typeof(string)||p.ParameterType==typeof(object))){
                    var pieces=new object[parameters.Length][];
                    for(int i=0;i<pieces.Length;i++){
                        var part=Input(pieces.Length-1-i);
                        if(part==null||!part.All(x=>x is string))return null;
                        pieces[i]=part;
                    }
                    return Combine(pieces,call.Name=="Format");
                }
                // Follow only closed, statically dispatched helpers in the
                // same player module. An unknown argument need not prevent
                // analysis if it only selects between known return values.
                if(call.Module!=frame.owner.Module||call.IsVirtual||depth>80||
                   call.ReturnType!=typeof(string)&&call.ReturnType!=typeof(Type))return null;
                var args=new object[parameters.Length][];
                for(int i=0;i<args.Length;i++)args[i]=Input(args.Length-1-i);
                var body=ManagedBody(call);
                if(body==null||body.GetILAsByteArray().Length>1024)return null;
                List<Instruction> code;
                try{
                    code=Read(call,body);
                    if(!Simple(body,code)||(remaining-=code.Count)<0)return null;
                    TraceTypes(code,call,body);
                }catch(Exception e) when(e is NotSupportedException or TypeLoadException or MissingMemberException or
                    ArgumentException or BadImageFormatException or System.IO.FileNotFoundException){
                    return null;
                }
                var nested=new Frame(call,code,args);
                var results=new HashSet<object>();
                for(int i=0;i<code.Count;i++){
                    if(code[i].height<0||code[i].code!="ret")continue;
                    var paths=ReadSlot(nested,i,0,depth+1);
                    if(paths==null)return null;
                    results.UnionWith(paths);
                    if(results.Count>MaxOptions)return null;
                }
                return results.Count>0?results.ToArray():null;
            }

            // Only literal text and plain indexed slots. Never invoke user
            // formatting or assume a culture, alignment or escaping policy.
            object[] Combine(object[][] options,bool format)
            {
                var parts=new string[options.Length];
                var values=new HashSet<string>(StringComparer.Ordinal);
                bool Visit(int next)
                {
                    if(--remaining<0)return false;
                    if(next<parts.Length){
                        foreach(string option in options[next]){
                            parts[next]=option;
                            if(!Visit(next+1))return false;
                        }
                        return true;
                    }
                    if(format){
                        var template=parts[0];
                        var text=new System.Text.StringBuilder();
                        for(int i=0;i<template.Length;i++){
                            if(template[i]=='}')return false;
                            if(template[i]=='{'){
                                if(i+2>=template.Length||template[i+2]!='}')return false;
                                int slot=template[i+1]-'0'+1;
                                if(slot<=0||slot>=parts.Length)return false;
                                text.Append(parts[slot]);
                                i+=2;
                            }else text.Append(template[i]);
                            if(text.Length>MaxChars)return false;
                        }
                        values.Add(text.ToString());
                    }else{
                        string path=string.Concat(parts);
                        if(path.Length>MaxChars)return false;
                        values.Add(path);
                    }
                    return values.Count<=MaxOptions;
                }
                return Visit(0)?values.Cast<object>().ToArray():null;
            }
        }
        // Keep the untyped main-asset choice for "Load(path) as T". A
        // castclass must still throw, and a stored value may escape.
        // A provider can be installed before or after a Resources call is
        // discovered. Replay only the reachable (path,type) inputs through its
        // original IL. This retains e.g. base.Load("Icons/"+key,type) without
        // embedding every Texture2D in the project or running user code.
        readonly Dictionary<(string,Type),HashSet<string>> providerInputs=new();
        readonly List<(string,Action<Type,string>)> providerLookups=new();
        static bool ResourceProviderMethod(MethodBase m)=>m is MethodInfo info&&info.IsVirtual&&
            typeof(UnityEngine.ResourcesAPI).IsAssignableFrom(info.DeclaringType)&&
            info.GetBaseDefinition().DeclaringType==typeof(UnityEngine.ResourcesAPI);

        void ProviderInputs(string name,Type type,string[] keys)
        {
            if(!providerInputs.TryGetValue((name,type),out var seen))
                providerInputs.Add((name,type),seen=new HashSet<string>(StringComparer.Ordinal));
            foreach(string path in keys??new string[]{null}){
                if(seen.Contains(null)||seen.Contains(path))continue;
                // Recursive aliases and large fan-outs widen to the ordinary
                // computed-path lookup for this type, never to an empty set.
                string key=seen.Count>=64?null:path;
                seen.Add(key);
                foreach(var (entry,visit) in providerLookups.ToArray())
                    if(name==entry)visit(type,key);
            }
        }

        void RetainResource(Type type,string[] keys,bool all,Type test)
        {
            CaptureResource(type,keys,all,test);
            ProviderInputs(all?"LoadAll":"Load",type,keys);
        }

        void ResourceCall(MethodBase owner,MethodBody body,List<Instruction> il,int index,HashSet<int> targets,MethodBase call)
        {
            if(call.Name=="LoadAsync")UsesFiles=true;
            if(ResourceProviderMethod(owner)&&owner.Name is ("Load" or "LoadAll" or "LoadAsync")){
                void Visit(Type type,string path)
                {
                    var args=new object[][]{null,path==null?null:new object[]{path},new object[]{type}};
                    SelectResources(owner,body,il,index,targets,call,args);
                }
                providerLookups.Add((owner.Name,Visit));
                foreach(var item in providerInputs.Where(p=>p.Key.Item1==owner.Name)
                    .OrderBy(p=>p.Key.Item2.FullName,StringComparer.Ordinal).ToArray())
                    foreach(var path in item.Value.OrderBy(s=>s,StringComparer.Ordinal).ToArray())
                        Visit(item.Key.Item2,path);
            }else SelectResources(owner,body,il,index,targets,call,null);
        }

        void SelectResources(MethodBase owner,MethodBody body,List<Instruction> il,int index,
            HashSet<int> targets,MethodBase call,object[][] args)
        {
            int below=call.GetParameters().Length-1;
            int path=index-1-2*below;
            bool straight=path>=0&&!il.Skip(path+1).Take(index-path).Any(step=>targets.Contains(step.offset));
            bool literalType=below==1&&straight&&il[path+1].code=="ldtoken"&&il[path+1].operand is Type&&
                il[path+2].operand is MethodInfo m&&m.DeclaringType==typeof(Type)&&m.Name=="GetTypeFromHandle";
            KeyChoices choices=null;
            KeyChoices Inputs()=>choices??=new KeyChoices(owner,body,il,args);
            Type[] types=below==0?new[]{call.IsGenericMethod?call.GetGenericArguments()[0]:typeof(UnityEngine.Object)}:
                literalType?new[]{LiteralType(il,index)}:Inputs().Choices<Type>(index,0);
            if(types==null)throw new NotSupportedException(
                "Use a generic type, typeof(T) or a closed set of typeof choices for Resources.");
            string[] keys=straight&&(below==0||literalType)&&il[path].code=="ldstr"?
                new[]{(string)il[path].operand}:Inputs().Choices<string>(index,below);
            Type test=null;
            if(below==0&&call.Name=="Load"&&!call.IsGenericMethod&&index+1<il.Count&&il[index+1].code=="isinst"&&
                il[index+1].operand is Type checkedType&&!checkedType.ContainsGenericParameters&&
                typeof(UnityEngine.Object).IsAssignableFrom(checkedType)&&checkedType!=typeof(UnityEngine.Object))
                test=EditorType(checkedType);
            foreach(Type type in types.Select(EditorType).Distinct().OrderBy(t=>t.FullName,StringComparer.Ordinal)){
                if(type.ContainsGenericParameters)
                    throw new NotSupportedException("Use a closed type for Resources.");
#if UNITY_6000_7_OR_NEWER
                if(keys==null&&test==null&&LocaleLookup(owner,type,call.Name=="LoadAll"))continue;
#endif
                // The native base consumes this lookup. Async requests
                // also re-enter public Load from ResourceRequest.GetResult.
                CaptureResource(type,keys,call.Name=="LoadAll",test);
                if(call.DeclaringType!=typeof(UnityEngine.ResourcesAPI))
                    ProviderInputs(call.Name,type,keys);
                if(call.Name=="LoadAsync")ProviderInputs("Load",type,keys);
            }
        }
    }
}
