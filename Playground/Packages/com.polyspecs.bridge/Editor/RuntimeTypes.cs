using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Root only the concrete types and named callbacks the program can create.
    // The Lens receives type identifiers and method indices, never reflection or
    // a facility for executing arbitrary method names.
    internal sealed partial class ScriptCompiler
    {
        static readonly HashSet<string> CreatableComponents=new HashSet<string>(StringComparer.Ordinal){
            "AI.NavMeshAgent","AI.NavMeshObstacle","Rigidbody","Rigidbody2D","CharacterController","MeshCollider","Terrain","TerrainCollider","BoxCollider","SphereCollider","CapsuleCollider",
            "BoxCollider2D","CircleCollider2D","CapsuleCollider2D","PolygonCollider2D","EdgeCollider2D","CustomCollider2D",
            "MeshFilter","MeshRenderer","Camera","AudioSource","LODGroup","Animator","AreaEffector2D","PointEffector2D","SurfaceEffector2D","BuoyancyEffector2D",
            "PlatformEffector2D","ConstantForce2D","FixedJoint","HingeJoint","SpringJoint","CharacterJoint","ConfigurableJoint",
            "DistanceJoint2D","FixedJoint2D","FrictionJoint2D","HingeJoint2D","RelativeJoint2D","SliderJoint2D",
            "SpringJoint2D","TargetJoint2D","WheelJoint2D","ParticleSystem","LineRenderer",
            "XR.Hands.XRHandSkeletonDriver","XR.Hands.XRHandMeshController","XR.Hands.XRHandTrackingEvents",
            "XR.Interaction.Toolkit.Locomotion.Comfort.TunnelingVignetteController"
        };
        // A required component might never appear as a token in the C# body.
        // Include its feature dependencies in the build just like AddComponent.
        internal bool Creates(string name)=>types["$factory"]?[name]!=null;
        internal bool CreatesEnding(string suffix)=>types["$factory"] is JObject entries&&
            entries.Properties().Any(p=>p.Value.Type==JTokenType.String&&p.Name.EndsWith(suffix,StringComparison.Ordinal));

        readonly HashSet<PrimitiveType> requestedPrimitives=new HashSet<PrimitiveType>();
        bool variablePrimitive;
        internal bool NeedsPrimitive(PrimitiveType type)=>variablePrimitive||requestedPrimitives.Count==0||requestedPrimitives.Contains(type);

        // A literal immediately before the call is sufficient only when no
        // control-flow edge can enter the call with a different stack value.
        void PrimitiveCall(Instruction value,bool join)
        {
            if(!join&&value!=null&&value.code.StartsWith("ldc.i4",StringComparison.Ordinal)){
                int raw=value.operand!=null?Convert.ToInt32(value.operand):
                    value.code=="ldc.i4.m1"?-1:value.code[value.code.Length-1]-'0';
                if(!Enum.IsDefined(typeof(PrimitiveType),raw))throw new NotSupportedException("Invalid PrimitiveType "+raw);
                requestedPrimitives.Add((PrimitiveType)raw);
            }
            else variablePrimitive=true;
        }

        // Prove small, fixed color surfaces directly from the IL. A branch
        // into the argument list, a descriptor or any dynamic dimension needs
        // the general target warning. The runtime budget still applies.
        internal bool ReviewTargets {get;private set;}
        static bool FixedSurface(List<Instruction> il,int index,MethodBase callee,HashSet<int> targets)
        {
            var parameters=callee.GetParameters();
            int n=parameters.Length;
            if(n<3||n>5||index<n||parameters[2].ParameterType!=typeof(int)||
               n>3&&parameters[3].ParameterType!=typeof(RenderTextureFormat)||
               n>4&&parameters[4].ParameterType!=typeof(RenderTextureReadWrite))return false;
            var raw=new int[n];
            for(int j=0;j<n;j++){
                var value=il[index-n+j];
                if(targets.Contains(il[index-n+j+1].offset)||!value.code.StartsWith("ldc.i4",StringComparison.Ordinal))return false;
                raw[j]=value.operand!=null?Convert.ToInt32(value.operand):
                    value.code=="ldc.i4.m1"?-1:value.code[value.code.Length-1]-'0';
            }
            return raw[0]>0&&raw[0]<=1024&&raw[1]>0&&raw[1]<=1024&&
                (raw[2]==0||raw[2]==16||raw[2]==24||raw[2]==32)&&
                (n==3||raw[3]==(int)RenderTextureFormat.ARGB32||raw[3]==(int)RenderTextureFormat.Default)&&
                (n<5||raw[4]>=0&&raw[4]<=2);
        }

        bool copies;
        readonly HashSet<Type> registering=new HashSet<Type>();
        readonly HashSet<Type> copyTypes=new HashSet<Type>();
        readonly HashSet<string> sent=new HashSet<string>(StringComparer.Ordinal);
        Dictionary<Type,int> orders;

        int ExecutionOrder(Type type)
        {
            if(orders==null){
                orders=new Dictionary<Type,int>();
                foreach(var source in MonoImporter.GetAllRuntimeMonoScripts()){
                    var t=source?source.GetClass():null;
                    if(t==null||!scripts.Contains(t.Assembly)||!typeof(MonoBehaviour).IsAssignableFrom(t))continue;
                    var order=MonoImporter.GetExecutionOrder(source);
                    if(order!=0)orders[t]=order;
                }
            }
            return orders.TryGetValue(type,out var rank)?rank:type.GetCustomAttribute<DefaultExecutionOrder>()?.order??0;
        }

        void FactoryType(Type t,bool asset=false)
        {
            if(asset&&t==typeof(UnityEngine.InputSystem.InputActionAsset)){
                UsesInput=UsesActionSetup=UsesBindingDetails=true;
                return;
            }
            var key=TypeKey(t);
            if(types["$factory"]==null)types["$factory"]=new JObject();
            var table=(JObject)types["$factory"];
            if(!asset&&CreatableComponents.Contains(key)){
                if(key=="MeshFilter"||key=="MeshRenderer")UsesMeshes=true;
                if(key=="MeshCollider")UsesMeshCooking=UsesMeshes=true;
                if(key=="Terrain"||key=="TerrainCollider")UsesTerrain=UsesMeshCooking=UsesMeshes=true;
                if(key=="CharacterController")UsesCharacters=true;
                if(key=="LineRenderer")UsesLines=true;
                if(key=="AudioSource")UsesVoices=true;
                if(key=="Camera")UsesTargets=true;
                if(key=="LODGroup")UsesHost=UsesQuality=UsesLOD=true;
                if(key=="Animator")UsesAnimator=true;
                if(key=="AI.NavMeshAgent"||key=="AI.NavMeshObstacle")RequireNavMesh();
                if(key=="CustomCollider2D")UsesShapes2D=true;
                if(key.StartsWith("XR.",StringComparison.Ordinal))UsesHands=true;
                table[key]="native";
                return;
            }
            var boundary=asset?typeof(ScriptableObject):typeof(MonoBehaviour);
            if(!boundary.IsAssignableFrom(t)||!scripts.Contains(t.Assembly)||t.IsAbstract||t.IsGenericType)
                throw new NotSupportedException("Cannot construct "+key+". Use a concrete project "+boundary.Name+
                    (asset?".":" or a supported built-in component."));
            if(table[key]!=null)return;
            if(!registering.Add(t))throw new NotSupportedException("Circular RequireComponent dependency at "+key+".");
            try{
                Register(t);
                EnsureInitializer(t);
                var entry=new JObject{{"kind",asset?"asset":"script"}};
                if(!asset){
                    int rank=ExecutionOrder(t);
                    if(rank!=0)entry["order"]=rank;
                    for(var root=t;root!=null&&root!=boundary;root=root.BaseType)
                        if(root.IsDefined(typeof(DisallowMultipleComponent),false))entry["one"]=TypeKey(root);
                    var required=t.GetCustomAttributes<RequireComponent>(true)
                        .SelectMany(attr=>new[]{attr.m_Type0,attr.m_Type1,attr.m_Type2})
                        .Where(dep=>dep!=null&&dep!=typeof(Transform)).Distinct().ToArray();
                    foreach(var dep in required)FactoryType(dep);
                    if(required.Length!=0)entry["needs"]=new JArray(required.Select(TypeKey));
                }
                table[key]=entry;
            }
            finally{registering.Remove(t);}
        }

        static Type LiteralType(List<Instruction> il,int end)
        {
            if(end>=2&&il[end-2].code=="ldtoken"&&il[end-2].operand is Type t&&
               il[end-1].operand is MethodInfo m&&m.DeclaringType==typeof(Type)&&m.Name=="GetTypeFromHandle")return t;
            throw new NotSupportedException("Use a generic type or an inline typeof(T) for runtime creation.");
        }

        void FactoryCall(List<Instruction> il,int index,MethodBase call)
        {
            var owner=call.DeclaringType;
            if(owner!=typeof(GameObject)&&owner!=typeof(Component)&&owner!=typeof(ScriptableObject))return;
            bool asset=owner==typeof(ScriptableObject);
            if((asset&&call.Name=="CreateInstance")||(owner==typeof(GameObject)&&call.Name=="AddComponent")){
                if(call.IsGenericMethod)return; // TranslateCall also handles forwarded generic calls.
                else if(call.GetParameters()[0].ParameterType==typeof(Type))FactoryType(LiteralType(il,index),asset);
                else if(asset&&index>0&&il[index-1].code=="ldstr"&&il[index-1].operand is string text){
                    var hits=TypeCache.GetTypesDerivedFrom<ScriptableObject>().Where(t=>scripts.Contains(t.Assembly)&&
                        (t.Name==text||t.FullName==text)).Take(2).ToArray();
                    if(hits.Length!=1)throw new NotSupportedException("Ambiguous or missing ScriptableObject type "+text+".");
                    FactoryType(hits[0],true);
                    if(types["$assetNames"]==null)types["$assetNames"]=new JObject();
                    types["$assetNames"][text]=TypeKey(hits[0]);
                }else throw new NotSupportedException("Use a concrete generic type or typeof(T) for "+call.Name+".");
            }
            if(owner==typeof(GameObject)&&call.Name==".ctor"&&call.GetParameters().Length==2){
                // C# emits a Type[] initializer as newarr, then one
                // dup/index/typeof/stelem.ref sequence per component.
                int pos=index-1;
                while(pos>=5&&il[pos].code=="stelem.ref"&&il[pos-4].code=="dup"){
                    FactoryType(LiteralType(il,pos));
                    pos-=5;
                }
                if(pos<0||il[pos].code!="newarr"||il[pos].operand as Type!=typeof(Type))
                    throw new NotSupportedException("Use inline typeof(T) entries in the GameObject constructor.");
            }
            if(call.Name=="SendMessage"||call.Name=="SendMessageUpwards"||call.Name=="BroadcastMessage"){
                var count=call.GetParameters().Length;
                var literal=il.Take(index).LastOrDefault(prior=>prior.height==il[index].height-count);
                if(literal?.code!="ldstr"||literal.operand is not string name||string.IsNullOrEmpty(name))
                    throw new NotSupportedException("Use a literal message name or nameof with "+call.Name+".");
                if(sent.Add(name))foreach(var t in receivers.ToArray())RegisterReceiver(t,name);
            }
        }

        void RegisterReceiver(Type type,string name)
        {
            if(!typeof(MonoBehaviour).IsAssignableFrom(type)||types[TypeKey(type)] is not JObject entry)return;
            for(var t=type;t!=null&&scripts.Contains(t.Assembly);t=t.BaseType){
                var candidates=t.GetMethods(Instance|BindingFlags.DeclaredOnly).Where(m=>m.Name==name&&
                    !m.IsGenericMethod&&!m.IsAbstract&&m.GetParameters().Length<=1).ToArray();
                if(candidates.Length==0)continue;
                if(candidates.Length!=1||candidates[0].GetParameters().Any(p=>p.ParameterType.IsByRef))
                    throw new NotSupportedException("Use a single zero or one argument receiver for "+type.FullName+"."+name+".");
                var target=candidates[0];
                if(entry["$send"]==null)entry["$send"]=new JObject();
                entry["$send"][name]=new JArray(Id(target),target.GetParameters().Length);
                return;
            }
        }

        // Instantiate copies Unity-serialized state from the live object, never
        // scratch fields. Constructors and deserialization callbacks are separate.
        void FinishCopies()
        {
            if(!copies)return;
            foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(types[TypeKey(t)] is JObject entry)CopyShape(t,entry);
                else if(types["$data"]?[TypeKey(t)] is JObject data)CopyShape(t,data);
            }
        }
        void CopyShape(Type type,JObject entry)
        {
            if(!copyTypes.Add(type))return;
            if(typeof(ISerializationCallbackReceiver).IsAssignableFrom(type)){
                var callbacks=type.GetInterfaceMap(typeof(ISerializationCallbackReceiver));
                for(int i=0;i<callbacks.InterfaceMethods.Length;i++){
                    var target=callbacks.TargetMethods[i];
                    if(callbacks.InterfaceMethods[i].Name=="OnBeforeSerialize"&&scripts.Contains(target.DeclaringType.Assembly))
                        entry["$before"]=Id(target);
                }
            }
            var fields=new JArray();
            entry["$fields"]=fields;
            for(var owner=type;owner!=null&&scripts.Contains(owner.Assembly);owner=owner.BaseType){
                foreach(var f in owner.GetFields(Instance|BindingFlags.DeclaredOnly).OrderBy(f=>f.MetadataToken)){
                    if(f.IsLiteral||f.IsInitOnly||f.IsNotSerialized)continue;
                    bool reference=f.IsDefined(typeof(SerializeReference),false);
                    if(!reference&&!f.IsPublic&&!f.IsDefined(typeof(SerializeField),false))continue;
                    var t=f.FieldType;
                    if(t.IsArray){
                        if(t.GetArrayRank()!=1)continue;
                        t=t.GetElementType();
                    }else if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(List<>))t=t.GetGenericArguments()[0];
                    if(t.IsArray||typeof(Delegate).IsAssignableFrom(t)||t.IsPointer)continue;
                    if(!reference&&!typeof(UnityEngine.Object).IsAssignableFrom(t)&&
                       !t.IsPrimitive&&!t.IsEnum&&t!=typeof(string)){
                        if(t.IsGenericType&&!typeof(UnityEngine.Events.UnityEventBase).IsAssignableFrom(t))continue;
                        if(scripts.Contains(t.Assembly)){
                            if(!t.IsSerializable)continue;
                            if(Serialized(t))CopyShape(t,(JObject)types["$data"][TypeKey(t)]);
                        }
                    }
                    fields.Add(f.Name);
                }
            }
        }
    }
}
