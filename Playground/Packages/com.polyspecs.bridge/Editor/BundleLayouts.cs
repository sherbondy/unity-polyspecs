using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Serialization;
using UnityEngine.Events;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        readonly HashSet<Type> bundleLayouts=new HashSet<Type>();
        readonly HashSet<Type> bundleTypes=new HashSet<Type>();

        // Only a project's compiled types can supply behavior. The archive
        // describes the wire layout, never a method, callback or field slot.
        readonly Dictionary<Type,Type[]> bundleSubclasses=new Dictionary<Type,Type[]>();
        IEnumerable<Type> BundleCandidates(Type t)
        {
            t=PlayerType(t);
            if(!scripts.Contains(t.Assembly)||t.ContainsGenericParameters)return Type.EmptyTypes;
            if(!t.IsAbstract)return new[]{t};
            if(!typeof(ScriptableObject).IsAssignableFrom(t)&&!typeof(MonoBehaviour).IsAssignableFrom(t))
                return Type.EmptyTypes;
            if(!bundleSubclasses.TryGetValue(t,out var items))
                bundleSubclasses[t]=items=Implementations(t).ToArray();
            return items;
        }

        void LinkBundleLayouts()
        {
            if(!UsesBundles)return;
            DiscoverBundleTypes();
            var roots=bundleTypes.Concat(bundleRoots).Concat(typeLiterals).Concat(nativeLiterals).Concat(sceneTypes)
                .Distinct().SelectMany(BundleCandidates).Distinct().Where(CanLoadScriptAsset)
                .OrderBy(TypeKey,StringComparer.Ordinal).ToArray();
            // A component requested by game code can be present on a
            // downloaded prefab even when no open scene contains it.
            var components=queries.Concat(bundleRoots).Concat(typeLiterals).Concat(nativeLiterals)
                .Distinct().SelectMany(BundleCandidates).Where(CanLoadBundleComponent).Distinct().OrderBy(TypeKey,StringComparer.Ordinal).ToArray();
            foreach(var t in roots.Concat(components)){
                try{BundleLayout(t,true);}
                catch(NotSupportedException ex){report.Error("PS210",TypeKey(t),ex.Message);}
            }
            LinkBundleListeners();
        }

        bool CanLoadScriptAsset(Type t)=>t!=null&&scripts.Contains(t.Assembly)&&!t.IsAbstract&&!t.IsGenericType&&
            typeof(ScriptableObject).IsAssignableFrom(t);

        bool CanLoadBundleComponent(Type t)=>t!=null&&scripts.Contains(t.Assembly)&&!t.IsAbstract&&!t.IsGenericType&&
            typeof(MonoBehaviour).IsAssignableFrom(t);

        void BundleLayout(Type type,bool asset)
        {
            type=PlayerType(type);
            if(!bundleLayouts.Add(type))return;
            var key=TypeKey(type);
            var archive=(JObject)(types["$archives"]??=new JObject{{"scripts",new JObject()},{"fields",new JObject()}});
            if(asset){
                bool behaviour=CanLoadBundleComponent(type);
                FactoryType(type,!behaviour);
                var identity=ModuleName(type.Assembly)+":"+type.FullName;
                if(behaviour){
                    var components=archive["components"]??=new JObject();
                    components[identity]=key;
                }else archive["scripts"][identity]=key;
                CopyShape(type,(JObject)types[key]);
            }else{
                if(!Serialized(type))throw new NotSupportedException("Cannot read bundled data of type "+key);
                CopyShape(type,(JObject)types["$data"][key]);
            }
            var fields=new JArray();
            archive["fields"][key]=fields;
            for(var owner=type;owner!=null&&scripts.Contains(owner.Assembly);owner=owner.BaseType){
                foreach(var f in owner.GetFields(Instance|BindingFlags.DeclaredOnly).OrderBy(f=>f.MetadataToken)){
                    if(f.IsLiteral||f.IsInitOnly||f.IsNotSerialized)continue;
                    bool reference=f.IsDefined(typeof(SerializeReference),false);
                    if(!reference&&!f.IsPublic&&!f.IsDefined(typeof(SerializeField),false))continue;
                    var shape=reference?BundleReference(f.FieldType):BundleField(f.FieldType);
                    if(shape==null)continue;
                    var row=new JArray(f.Name,shape);
                    foreach(var alias in f.GetCustomAttributes<FormerlySerializedAsAttribute>())
                        if(!string.IsNullOrEmpty(alias.oldName))row.Add(alias.oldName);
                    fields.Add(row);
                }
            }
        }

        readonly HashSet<Type> bundleContracts=new HashSet<Type>();
        JToken BundleReference(Type contract)
        {
            if(contract.IsArray||ClosedFamily(contract,typeof(List<>))){
                var part=BundleReference(contract.IsArray?contract.GetElementType():contract.GetGenericArguments()[0]);
                if(!contract.IsArray)UsesCollections=true;
                return new JArray(contract.IsArray?"array":"list",part);
            }
            contract=PlayerType(contract);
            var key=TypeKey(contract);
            if(bundleContracts.Add(contract)){
                var archive=types["$archives"];
                var contracts=archive["contracts"]??=new JObject();
                var allowed=new JObject();
                contracts[key]=allowed;
                // Restrict object fields to data types already referenced by
                // the player. Narrower contracts retain their implementations.
                var choices=contract==typeof(object)
                    ?typeLiterals.Concat(bundleRoots).Concat(sceneTypes).Concat(receivers).Select(PlayerType)
                    :Implementations(contract);
                foreach(var t in choices.Where(t=>scripts.Contains(t.Assembly)&&!t.IsAbstract&&
                    t.IsClass&&t.IsSerializable&&!t.IsGenericType&&!typeof(UnityEngine.Object).IsAssignableFrom(t)&&
                    !typeof(Delegate).IsAssignableFrom(t)).Distinct().OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                    var known=archive["managed"]??=new JObject();
                    known[ModuleName(t.Assembly)+":"+t.FullName]=TypeKey(t);
                    allowed[TypeKey(t)]=true;
                    BundleLayout(t,false);
                }
            }
            return new JArray("ref",key);
        }

        // A persistent listener in a remote prefab supplies a receiver,
        // method name and argument mode, never a method id. Build an exact
        // overload table from the linked player types and event signatures.
        readonly HashSet<string> bundleEvents=new HashSet<string>(StringComparer.Ordinal);
        readonly Dictionary<Type,int> bundleListeners=new Dictionary<Type,int>();

        JToken BundleEvent(Type type)
        {
            var signal=type;
            while(signal!=null&&!signal.IsGenericType)signal=signal.BaseType;
            var args=signal?.GetGenericArguments()??Type.EmptyTypes;
            var signature=string.Join(",",args.Select(TypeKey));
            bundleEvents.Add(signature);
            return new JArray("event",TypeKey(type),signature);
        }

        bool SupportsArchiveListener(MethodInfo m)
        {
            // The receiver and method can come from external bundle data
            // after compilation. Keep that allowlist separate from the C#
            // calls linked for authored scenes at build time.
            var type=TypeKey(m.DeclaringType);
            if(m.IsStatic||m.ReturnType!=typeof(void)||m.IsGenericMethod||
                !bindings.TryGetValue(type,out var members)||!members.Split(' ').Contains(m.Name))return false;
            var p=m.GetParameters();
            if(p.Length>1||p.Any(a=>a.ParameterType.IsByRef))return false;
            if(type=="AudioSource"&&m.Name=="Play"&&p.Length!=0)return false;
            if(type=="Animator"&&m.Name=="Play"&&p.Length==0)return false;
            return type=="GameObject"&&m.Name=="SetActive"||
                (type=="Transform"||type=="RectTransform")||
                type=="Behaviour"&&m.Name=="set_enabled"||
                type=="Renderer"||type=="ParticleSystem"||type=="Collider"||type=="Collider2D"||type=="AudioSource"||
                type=="TextMesh"||type=="Animator"||type.StartsWith("UI.",StringComparison.Ordinal)||
                type=="XR.Interaction.Toolkit.Locomotion.Teleportation.TeleportationAnchor"&&m.Name=="RequestTeleport"||
                type.StartsWith("XR.Interaction.Toolkit.Interactors.",StringComparison.Ordinal);
        }
        void LinkBundleListeners()
        {
            if(bundleEvents.Count==0)return;
            var receivers=bundleLayouts.Where(t=>CanLoadBundleComponent(t)||CanLoadScriptAsset(t))
                .Concat(new[]{typeof(GameObject),typeof(Transform),typeof(MeshRenderer),typeof(SpriteRenderer),
                    typeof(BoxCollider),typeof(SphereCollider),typeof(CapsuleCollider),typeof(BoxCollider2D),
                    typeof(CircleCollider2D),typeof(PolygonCollider2D),typeof(EdgeCollider2D),typeof(CapsuleCollider2D)})
                .OrderBy(TypeKey,StringComparer.Ordinal).ToArray();
            var archive=types["$archives"];
            var map=archive["listeners"]??=new JObject();
            foreach(var type in receivers){
                if(bundleListeners.TryGetValue(type,out int count)&&count==bundleEvents.Count)continue;
                bundleListeners[type]=bundleEvents.Count;
                var entries=map[TypeKey(type)]??=new JObject();
                const BindingFlags flags=BindingFlags.Public|BindingFlags.Instance|BindingFlags.Static|BindingFlags.FlattenHierarchy;
                foreach(var method in type.GetMethods(flags).OrderBy(m=>m.MetadataToken)){
                    if(method.ReturnType!=typeof(void)||method.ContainsGenericParameters||
                        method.IsSpecialName&&!method.Name.StartsWith("set_",StringComparison.Ordinal))continue;
                    var game=IsGameMethod(method);
                    if(!game&&!SupportsArchiveListener(method))continue;
                    var p=method.GetParameters();
                    if(p.Length>4||p.Any(a=>a.ParameterType.IsByRef||a.ParameterType.IsPointer))continue;
                    var signature=string.Join(",",p.Select(a=>TypeKey(a.ParameterType)));
                    bool obj=p.Length==1&&typeof(UnityEngine.Object).IsAssignableFrom(p[0].ParameterType);
                    if(p.Length>0&&!obj&&signature!="System.Int32"&&signature!="System.Single"&&
                        signature!="System.Boolean"&&signature!="System.String"&&!bundleEvents.Contains(signature))continue;
                    var key=method.Name+"("+signature+")";
                    if(entries[key]!=null)continue;
                    var listener=new JObject{{"args",p.Length}};
                    if(method.IsStatic)listener["static"]=true;
                    if(game)listener["id"]=RegisterCallback(method);
                    else listener["builtin"]=new JArray(TypeKey(method.DeclaringType),method.Name);
                    entries[key]=listener;
                }
            }
        }

        JToken BundleField(Type t)
        {
            if(t.IsArray||ClosedFamily(t,typeof(List<>))){
                if(t.IsArray&&t.GetArrayRank()!=1)return null;
                var item=t.IsArray?t.GetElementType():t.GetGenericArguments()[0];
                if(item.IsArray||ClosedFamily(item,typeof(List<>)))return null;
                var part=BundleField(item);
                if(part==null)return null;
                if(!t.IsArray)UsesCollections=true;
                return new JArray(t.IsArray?"array":"list",part);
            }
            if(typeof(UnityEventBase).IsAssignableFrom(t))return BundleEvent(t);
            if(t==typeof(Hash128)){UsesHashes=UsesInt64=true;return TypeKey(t);}
            if(t.IsEnum)t=Enum.GetUnderlyingType(t);
            if(t.IsPrimitive||t==typeof(string))return t.Name;
            if(typeof(UnityEngine.Object).IsAssignableFrom(t)){
                foreach(var candidate in BundleCandidates(t))
                    if(CanLoadScriptAsset(candidate)||CanLoadBundleComponent(candidate))BundleLayout(candidate,true);
                return new JArray("object",TypeKey(t));
            }
            if(t.Assembly==typeof(Vector3).Assembly){
                if(t==typeof(AnimationCurve)||t==typeof(Gradient))UsesCurves=true;
                UsesValues=true;
                return TypeKey(t);
            }
            if(t.IsSerializable&&scripts.Contains(t.Assembly)&&!typeof(Delegate).IsAssignableFrom(t)){
                BundleLayout(t,false);
                return new JArray("data",TypeKey(t));
            }
            return null;
        }
    }
}
