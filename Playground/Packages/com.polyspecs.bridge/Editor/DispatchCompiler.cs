using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Both the methods and receiver types form a work list. A Resources
        // prefab discovered late in compilation can implement an interface
        // referenced earlier. Never scan and emit an entire assembly.
        readonly HashSet<Type> receivers=new HashSet<Type>();
        readonly Dictionary<MethodInfo,int> slots=new Dictionary<MethodInfo,int>();
        readonly HashSet<MethodInfo> forwarded=new HashSet<MethodInfo>();
        readonly HashSet<string> messages=new HashSet<string>();
        const BindingFlags Instance=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;

        // Engine, XRI and package behaviours aren't game scripts. Retain just
        // the assignability edges reached by a type test or component query.
        // Derive these in the editor so version-specific interfaces stay exact.
        readonly HashSet<Type> sceneTypes=new HashSet<Type>{typeof(GameObject),typeof(Transform)};
        readonly HashSet<Type> contracts=new HashSet<Type>();
        readonly HashSet<Type> queries=new HashSet<Type>();
        readonly List<(JObject node,Type[] components)> componentOrder=new List<(JObject,Type[])>();
        internal void SceneType(Type type)=>sceneTypes.Add(type);
        internal void SceneComponents(JObject node,Component[] components)
        {
            var list=components.Where(c=>c).Select(c=>c.GetType()).ToArray();
            sceneTypes.UnionWith(list);
            if(list.Length>1)componentOrder.Add((node,list));
        }
        void RequestQuery(Type type)
        {
            RequestContract(type);
            if(type.IsInterface||typeof(Component).IsAssignableFrom(type))queries.Add(type);
        }
        void RequestContract(Type type)
        {
            if(!type.ContainsGenericParameters&&(type.IsInterface||typeof(UnityEngine.Object).IsAssignableFrom(type)))
                contracts.Add(type);
        }
        void CompileContracts()
        {
            var links=new JObject();
            foreach(var query in contracts.OrderBy(TypeKey,StringComparer.Ordinal)){
                var names=sceneTypes.Where(type=>type!=query&&!receivers.Contains(type)&&query.IsAssignableFrom(type))
                    .Select(TypeKey).Distinct().OrderBy(key=>key,StringComparer.Ordinal).ToArray();
                if(names.Length!=0)links[TypeKey(query)]=new JArray(names);
            }
            if(links.Count!=0)types["$contracts"]=links;
            // Keep source component order when a base query can return
            // multiple kinds from one object. Never infer ordering by name.
            var multi=queries.Where(t=>links[TypeKey(t)]!=null).ToArray();
            if(multi.Length==0)return;
            types["$queries"]=new JObject(multi.Select(TypeKey).Distinct().OrderBy(t=>t,StringComparer.Ordinal)
                .Select(t=>new JProperty(t,true)));
            var targets=new HashSet<Type>(sceneTypes.Where(t=>multi.Any(q=>q.IsAssignableFrom(t))));
            foreach(var (node,components) in componentOrder){
                var order=components.Where(targets.Contains).ToArray();
                if(order.Length>1)node["componentOrder"]=new JArray(order.Select(TypeKey));
            }
        }

        internal bool Observe(Type t)
        {
            if(!scripts.Contains(t.Assembly)||t.IsInterface||t.IsAbstract||t.IsEnum||t.IsPrimitive||
                typeof(Delegate).IsAssignableFrom(t)||t.ContainsGenericParameters)return false;
            if(!receivers.Add(t))return true;
            var key=TypeKey(t);
            var bases=new List<string>();
            for(var type=t.BaseType;type!=null&&type!=typeof(object)&&type!=typeof(ValueType);type=type.BaseType)
                bases.Add(TypeKey(type));
            bases.AddRange(t.GetInterfaces().Select(TypeKey));
            if(bases.Count>0){
                if(types["$bases"]==null)types["$bases"]=new JObject();
                types["$bases"][key]=new JArray(bases.Distinct().OrderBy(x=>x,StringComparer.Ordinal));
            }
            if(t.IsValueType){
                if(types["$structs"]==null)types["$structs"]=new JObject();
                types["$structs"][key]=true;
            }
            // XRI calls the property on user-defined providers through
            // ITunnelingVignetteProvider, including explicit implementations.
            foreach(var contract in t.GetInterfaces()){
                if(TypeKey(contract)!="XR.Interaction.Toolkit.Locomotion.Comfort.ITunnelingVignetteProvider")continue;
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    if(map.InterfaceMethods[i].Name!="get_vignetteParameters"||
                        !scripts.Contains(map.TargetMethods[i].DeclaringType.Assembly))continue;
                    if(types["$vignette"]==null)types["$vignette"]=new JObject();
                    types["$vignette"][key]=Id(map.TargetMethods[i]);
                }
            }
            if(types["$dispose"]!=null)RegisterDisposer(t);
            foreach(var slot in slots)Bind(t,slot.Key,(JObject)types["$dispatch"][slot.Value]);
            return true;
        }

        void RegisterDisposer(Type t)
        {
            if(!typeof(IDisposable).IsAssignableFrom(t))return;
            var dispose=t.GetInterfaceMap(typeof(IDisposable)).TargetMethods[0];
            if(scripts.Contains(dispose.DeclaringType.Assembly))types["$dispose"][TypeKey(t)]=Id(dispose);
        }

        void Bind(Type t,MethodInfo method,JObject table)
        {
            var contract=method.DeclaringType;
            if(!contract.IsAssignableFrom(t))return;
            MethodInfo target=null;
            if(contract.IsInterface){
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    var m=map.InterfaceMethods[i];
                    if(m.Module!=method.Module||m.MetadataToken!=method.MetadataToken)continue;
                    target=map.TargetMethods[i];break;
                }
            }else{
                var root=method.GetBaseDefinition();
                for(var current=t;current!=null&&target==null&&contract.IsAssignableFrom(current);current=current.BaseType)
                    foreach(var m in current.GetMethods(Instance|BindingFlags.DeclaredOnly)){
                        if(!m.IsVirtual)continue;
                        var candidate=m.GetBaseDefinition();
                        if(candidate.Module==root.Module&&candidate.MetadataToken==root.MetadataToken){target=m;break;}
                    }
            }
            if(target==null||target.IsAbstract)return;
            if(target.IsGenericMethodDefinition&&method.IsGenericMethod)target=target.MakeGenericMethod(method.GetGenericArguments());
            if(!scripts.Contains(target.DeclaringType.Assembly))
                throw new NotSupportedException("External implementation of "+contract.Name+"."+method.Name+" requires a binding.");
            var id=Id(target);
            var key=TypeKey(t);
            if(table[key]!=null&&(int)table[key]!=id)
                throw new NotSupportedException("Ambiguous closed generic receiver for "+contract.Name+"."+method.Name+".");
            table[key]=id;
        }

        string Target(MethodInfo method,string receiver,bool dispatch)
        {
            if(!scripts.Contains(method.DeclaringType.Assembly)){
                // A method group can refer to a public, allow-listed Unity
                // binding. Emit a normal checked call stub for its delegate.
                if(!bindings.TryGetValue(TypeKey(method.DeclaringType),out var members)||!members.Split(' ').Contains(method.Name)||
                   method.GetParameters().Any(p=>p.ParameterType.IsByRef))
                    throw new NotSupportedException("No standalone method group for "+TypeKey(method.DeclaringType)+"."+method.Name);
                forwarded.Add(method);
                return Id(method).ToString();
            }
            if(!dispatch||!method.IsVirtual||method.IsFinal||method.DeclaringType.IsSealed)return Id(method).ToString();
            if(!slots.TryGetValue(method,out int slot)){
                if(types["$dispatch"]==null)types["$dispatch"]=new JArray();
                var table=new JObject();
                ((JArray)types["$dispatch"]).Add(table);
                slot=slots.Count;slots.Add(method,slot);
                foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal))Bind(t,method,table);
            }
            return "R.method("+slot+","+receiver+")";
        }

        string Forward(MethodInfo method)
        {
            if(method.DeclaringType==typeof(GameObject)&&method.Name=="CreatePrimitive")PrimitiveCall(null,true);
            var self=method.IsStatic?"null":"a[0]";
            var args=method.GetParameters().Select((p,i)=>"a["+(method.IsStatic?i:i+1)+"]").ToArray();
            return "function(R,a){R.step();return "+TranslateCall(method,false,self,args)+";}";
        }

        void Message(string name)
        {
            if(!messages.Add(name))return;
            foreach(var type in receivers.ToArray())RegisterMessage(type,name);
        }
        void RegisterMessage(Type type,string name)
        {
            if(!typeof(MonoBehaviour).IsAssignableFrom(type)||types[TypeKey(type)] is not JObject hooks)return;
            for(var t=type;t!=null&&t!=typeof(MonoBehaviour);t=t.BaseType){
                var m=t.GetMethod(name,Instance|BindingFlags.DeclaredOnly,null,Type.EmptyTypes,null);
                if(m==null||m.IsAbstract||m.IsGenericMethod)continue;
                if(m.ReturnType==typeof(void)||typeof(IEnumerator).IsAssignableFrom(m.ReturnType))
                    hooks[name]=Id(m);
                return;
            }
        }
        // An isolated level can use a shared game script that only sees a
        // concrete implementation in another level. Resolve empty slots from
        // the player type cache, and root just the required overrides. Never
        // walk toolkit, editor or unrelated project assemblies here.
        readonly HashSet<MethodInfo> linked=new HashSet<MethodInfo>();
        internal void LinkMissingOverrides()
        {
            foreach(var pair in slots.ToArray()){
                var table=(JObject)types["$dispatch"][pair.Value];
                var method=pair.Key;
                var contract=method.DeclaringType;
                if(table.Count>0||!linked.Add(method)||contract.ContainsGenericParameters||
                   !scripts.Contains(contract.Assembly)||!typeof(UnityEngine.Object).IsAssignableFrom(contract))continue;
                try{
                    if(!contract.IsAbstract)Observe(contract);
                    if(table.Count>0)continue;
                    foreach(var candidate in UnityEditor.TypeCache.GetTypesDerivedFrom(contract)
                        .Where(t=>!t.IsAbstract&&!t.ContainsGenericParameters&&scripts.Contains(t.Assembly))
                        .OrderBy(TypeKey,StringComparer.Ordinal)){
                        Observe(candidate);
                    }
                }catch(NotSupportedException ex){report.Error("PS229",TypeKey(contract)+"."+method.Name,ex.Message);}
            }
        }

        void ValidateDispatch()
        {
            foreach(var pair in slots){
                var table=(JObject)types["$dispatch"][pair.Value];
                if(table.Count==0){
                    var m=pair.Key;
                    report.Error("PS229",TypeKey(m.DeclaringType)+"."+m.Name,"No reachable implementation of the requested virtual or interface method.");
                }
            }
            foreach(var name in messages)
                if(!receivers.Any(t=>types[TypeKey(t)] is JObject table&&table[name]!=null))
                    report.Error("PS229",name,"No exported behaviour declares this parameterless method.");
        }
    }
}
