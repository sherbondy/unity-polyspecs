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
            "UIElements.UIDocument","UIElements.PanelRenderer",
            "Grid","Rendering.Volume","Skybox","ReflectionProbe",UniversalPrefix+"UniversalAdditionalCameraData",UniversalPrefix+"PixelPerfectCamera",
            "AI.NavMeshAgent","AI.NavMeshObstacle","Rigidbody","Rigidbody2D","ArticulationBody","CharacterController","MeshCollider","Terrain","TerrainCollider","BoxCollider","SphereCollider","CapsuleCollider","WheelCollider",
            "BoxCollider2D","CircleCollider2D","CapsuleCollider2D","PolygonCollider2D","EdgeCollider2D","CustomCollider2D",
            "UI.HorizontalLayoutGroup","UI.VerticalLayoutGroup","UI.GridLayoutGroup","UI.ContentSizeFitter","UI.AspectRatioFitter",
            "UI.Text","UI.Toggle","UI.ToggleGroup","UI.Selectable","UI.Slider","UI.Scrollbar","UI.ScrollRect","UI.InputField","UI.Dropdown",
            "UI.LayoutElement","UI.CanvasScaler","CanvasGroup","UI.Image","UI.RawImage","UI.Button","UI.RectMask2D","UI.Mask","UI.GraphicRaycaster",
            "XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster",
            "XR.Interaction.Toolkit.Inputs.Haptics.HapticImpulsePlayer",
            "XR.Interaction.Toolkit.Interactables.XRInteractableSnapVolume",
            "EventSystems.EventSystem","EventSystems.BaseInput","EventSystems.PhysicsRaycaster","EventSystems.Physics2DRaycaster","RectTransform","Renderer","CanvasRenderer","Canvas","MeshFilter","MeshRenderer","SpriteRenderer","SkinnedMeshRenderer","TextMesh","Light","Camera","AudioSource","AudioListener","Video.VideoPlayer","LODGroup","Animator","Animation","InputSystem.PlayerInput","InputSystem.PlayerInputManager","InputSystem.UI.InputSystemUIInputModule","AreaEffector2D","PointEffector2D","SurfaceEffector2D","BuoyancyEffector2D",
            "AudioChorusFilter","AudioDistortionFilter","AudioEchoFilter","AudioHighPassFilter","AudioLowPassFilter","AudioReverbFilter","AudioReverbZone",
            "PlatformEffector2D","ConstantForce2D","ConstantForce","FixedJoint","HingeJoint","SpringJoint","CharacterJoint","ConfigurableJoint",
            "DistanceJoint2D","FixedJoint2D","FrictionJoint2D","HingeJoint2D","RelativeJoint2D","SliderJoint2D",
            "SpringJoint2D","TargetJoint2D","WheelJoint2D","ParticleSystem","ParticleSystemForceField","VFX.VisualEffect","LineRenderer","TrailRenderer",
            "XR.ARFoundation.ARAnchor","XR.ARFoundation.ARAnchorManager","XR.ARFoundation.ARPlaneManager",
            "XR.ARFoundation.ARRaycastManager","XR.ARFoundation.ARCameraManager","XR.ARFoundation.ARSession",
            "XR.ARFoundation.ARPointCloud","XR.ARFoundation.ARPointCloudManager",
            "XR.ARFoundation.ARTrackedImage","XR.ARFoundation.ARTrackedImageManager",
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
        internal bool CopiesHierarchy { get; private set; }

        // Object.Instantiate returns the same kind of object as its argument.
        // Cloning a Component also copies its GameObject and children. A
        // typed asset copy cannot add lights, colliders or other scene nodes.
        internal void RecordCopy(Type result)
        {
            copies=true;
            CopiesHierarchy|=result==null||result.ContainsGenericParameters||result.IsInterface||
                result.IsAssignableFrom(typeof(GameObject))||typeof(Component).IsAssignableFrom(result);
        }
        readonly HashSet<Type> registering=new HashSet<Type>();
        readonly HashSet<Type> copyTypes=new HashSet<Type>();
        readonly HashSet<string> sent=new HashSet<string>(StringComparer.Ordinal);
        readonly HashSet<string> namedRoutines=new HashSet<string>(StringComparer.Ordinal);
        bool dynamicRoutines;
        internal bool UsesAnimationEvents { get; private set; }
        readonly SortedSet<string> animationMessages=new SortedSet<string>(StringComparer.Ordinal);
        bool dynamicAnimationEvents;

        // Retain receivers using the same player assemblies and concrete
        // types as SendMessage. A computed name can also target a component
        // instantiated from Resources or attached after scene startup.
        void AnimationName(string name)
        {
            UsesAnimationEvents=true;
            if(dynamicAnimationEvents)return;
            if(name==null)dynamicAnimationEvents=true;
            else if(name.Length==0||!animationMessages.Add(name))return;
            foreach(var type in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray())
                if(name!=null)AnimationReceiver(type,name);
                else RegisterAnimationNames(type);
        }
        void RegisterAnimationNames(Type type)
        {
            if(!typeof(MonoBehaviour).IsAssignableFrom(type))return;
            if(!dynamicAnimationEvents){
                foreach(var name in animationMessages)AnimationReceiver(type,name);
                return;
            }
            var names=new SortedSet<string>(StringComparer.Ordinal);
            for(var t=type;t!=null&&t!=typeof(MonoBehaviour)&&scripts.Contains(t.Assembly);t=t.BaseType)
                foreach(var m in t.GetMethods(Instance|BindingFlags.DeclaredOnly))
                    if(AnimationCallback(m)&&!m.IsSpecialName&&!m.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false))
                        names.Add(m.Name);
            foreach(var key in names)AnimationReceiver(type,key);
        }

        static bool AnimationCallback(MethodInfo method)
        {
            if(CanReceive(method))return true;
            // The ref-like payload is valid for the duration of this
            // callback only. Do not broaden SendMessage argument handling.
            var args=method.GetParameters();
            return !method.IsGenericMethod&&!method.IsAbstract&&!method.IsStatic&&
                method.ReturnType==typeof(void)&&args.Length==1&&
                args[0].ParameterType.FullName=="UnityEngine.AnimationEventInfo"&&
                args[0].ParameterType.Assembly==typeof(AnimationEvent).Assembly;
        }

        internal bool AnimationReceiver(Type type,string name)
        {
            UsesAnimationEvents=true;
            if(string.IsNullOrEmpty(name)||!typeof(MonoBehaviour).IsAssignableFrom(type))return false;
            type=PlayerType(type);
            if(types[TypeKey(type)] is JObject prior&&prior["$events"]?[name]!=null)return true;
            for(var t=type;t!=null&&t!=typeof(MonoBehaviour);t=t.BaseType){
                var candidates=t.GetMethods(Instance|BindingFlags.DeclaredOnly)
                    .Where(m=>m.Name==name&&AnimationCallback(m)&&!m.IsSpecialName).ToArray();
                if(candidates.Length==0)continue;
                if(candidates.Length!=1)return false;
                var target=candidates[0];
                var args=target.GetParameters();
                var kind="";
                if(args.Length==1){
                    var p=args[0].ParameterType;
                    if(p==typeof(AnimationEvent))kind="event";
                    else if(p.FullName=="UnityEngine.AnimationEventInfo")kind="info";
                    else if(p==typeof(int)||p.IsEnum)kind="intParameter";
                    else if(p==typeof(float))kind="floatParameter";
                    else if(p==typeof(string))kind="stringParameter";
                    else if(typeof(UnityEngine.Object).IsAssignableFrom(p))kind="objectReferenceParameter";
                    else return false;
                }
                if(!scripts.Contains(t.Assembly)&&!scripts.Contains(type.Assembly))return false;
                Register(type);
                var hooks=(JObject)types[TypeKey(type)];
                if(hooks["$events"]==null)hooks["$events"]=new JObject();
                var receiver=new JArray(Id(target),kind);
                if(kind=="objectReferenceParameter"&&args[0].ParameterType!=typeof(UnityEngine.Object))
                    receiver.Add(RuntimeKey(args[0].ParameterType));
                hooks["$events"][name]=receiver;
                return true;
            }
            return false;
        }

        bool dynamicMessages;
        Dictionary<Type,int> orders;

        int ExecutionOrder(Type type)
        {
            if(orders==null){
                orders=new Dictionary<Type,int>();
                foreach(var source in MonoImporter.GetAllRuntimeMonoScripts()){
                    var t=source?source.GetClass():null;
                    // More player modules can join this build after the first
                    // AddComponent. Keep nonzero ranks for every imported script.
                    if(t==null||!typeof(MonoBehaviour).IsAssignableFrom(t))continue;
                    var order=MonoImporter.GetExecutionOrder(source);
                    if(order!=0)orders[t]=order;
                }
            }
            // MonoImporter keys belong to the Editor domain. A factory in a
            // linked player image has a different Type identity for the same
            // script. Only the import lookup crosses that boundary.
            return orders.TryGetValue(EditorType(type),out var rank)?rank:type.GetCustomAttribute<DefaultExecutionOrder>()?.order??0;
        }

        internal static readonly string[] GraphicOverrides={
            "OnPopulateMesh","get_mainTexture","OnRectTransformDimensionsChange","Rebuild","LayoutComplete","GraphicUpdateComplete",
            "Cull","SetClipRect","SetClipSoftness","RecalculateClipping","RecalculateMasking","OnCullingChanged","UpdateMaterial","UpdateGeometry","SetMaterialDirty","SetVerticesDirty","SetLayoutDirty","SetAllDirty"
        };
        internal void LinkFieldValidation()
        {
            if(types["$validateInput"]!=null)return;
            // The installed player owns the validation grammar, locale-aware
            // letter handling and caret rules. A custom delegate takes priority.
            var method=typeof(UnityEngine.UI.InputField).GetMethod("Validate",BindingFlags.NonPublic|BindingFlags.Instance,
                null,new[]{typeof(string),typeof(int),typeof(char)},null);
            if(ManagedBody(method)==null)
                throw new NotSupportedException("InputField.Validate is unavailable in this uGUI version.");
            var body=PlayerMethod(method);
            NoteCall(body,"managed");
            types["$validateInput"]=Id(body);
            MeasuresText=UsesTypography=UsesSoftInput=true;
        }

        // Retain engine-owned scriptable assets through all three Unity
        // construction paths (generic, reflected type and string name).
        bool NativeAssetFactory(Type t)=>t==typeof(GUISkin)||SameClosedType(t,typeof(UnityEngine.InputSystem.InputActionAsset))||
            SameClosedType(t,typeof(UnityEngine.InputSystem.InputActionReference))||
            t==typeof(UnityEngine.Tilemaps.Tile)||TypeKey(t) is "UIElements.VectorImage" or "TextCore.Text.TextSettings" or "TextCore.Text.TextStyleSheet";

        internal void FactoryType(Type t,bool asset=false)
        {
            if(asset&&PipelineAsset(t)){RequireVolumeStack();RequireVolumeProgram(t);return;}
            if(asset&&t==typeof(GUISkin)){UsesIMGUI=true;return;}
            if(asset&&(SameClosedType(t,typeof(UnityEngine.InputSystem.InputActionAsset))||
                       SameClosedType(t,typeof(UnityEngine.InputSystem.InputActionReference)))){
                UsesInput=UsesActionSetup=UsesBindingDetails=true;
                return;
            }
            var key=TypeKey(t);
            if(types["$factory"]==null)types["$factory"]=new JObject();
            var table=(JObject)types["$factory"];
            if(asset&&key=="Tilemaps.Tile"){
                UsesTiles=true;
                table[key]=new JObject{{"kind","asset"}};
                return;
            }
            if(asset&&key=="UIElements.VectorImage"){
                UsesPainter=UsesToolkit=true;
                table[key]=new JObject{{"kind","asset"}};
                return;
            }
            if(asset&&key is "TextCore.Text.TextSettings" or "TextCore.Text.TextStyleSheet"){
                RequireTextCore();
                table[key]=new JObject{{"kind","asset"}};
                return;
            }
            if(!asset&&CreatableComponents.Contains(key)&&
               !(key=="XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster"&&ScriptBody(t))){
                if(key=="Grid")UsesGrid=true;
                if(key is "UIElements.UIDocument" or "UIElements.PanelRenderer")UsesToolkit=UsesPanelViews=true;
                if(key=="MeshFilter"||key=="MeshRenderer"||key=="Renderer")UsesMeshes=true;
                if(key=="SpriteRenderer")UsesSpriteApi=true;
                if(key=="SkinnedMeshRenderer")skinValues=UsesMeshes=true;
                t=EditorType(t);
                if(key=="TextMesh")UsesWorldText=UsesTypography=true;
                if(key=="UI.Text")UsesTypography=UsesGraphicMeshes=UsesMeshes=true;
                if(key=="UI.InputField")LinkFieldValidation();
                if(key is "UI.RectMask2D" or "UI.Mask")UsesCanvasClipping=UsesGraphicMeshes=UsesMeshes=true;
                if(typeof(UnityEngine.UI.ILayoutController).IsAssignableFrom(t)||typeof(UnityEngine.UI.ILayoutElement).IsAssignableFrom(t)){
                    LayoutQueries();
                    UsesGraphicMeshes=UsesMeshes=true;
                    SceneType(t);
                }
                if(typeof(UnityEngine.UI.Selectable).IsAssignableFrom(t)||key is "UI.ScrollRect" or "UI.ToggleGroup" or
                    "UI.LayoutElement" or "UI.CanvasScaler" or "RectTransform" or "CanvasRenderer" or "Canvas" or "CanvasGroup" or "UI.Image" or "UI.RawImage" or "UI.Button")
                    UsesGraphicMeshes=UsesMeshes=true;
                if(typeof(UnityEngine.EventSystems.BaseRaycaster).IsAssignableFrom(t)){
                    UsesRaycasters=true;
                    if(key=="UI.GraphicRaycaster"||key=="XR.Interaction.Toolkit.UI.TrackedDeviceGraphicRaycaster"){
                        UsesGraphicMeshes=UsesMeshes=true;
                        if(!Creates("Canvas"))FactoryType(typeof(Canvas));
                    }
                    else UsesTargets=true;
                }
                sceneTypes.Add(t);
                if(key=="MeshCollider")UsesMeshCooking=UsesMeshes=true;
                if(key=="Terrain"||key=="TerrainCollider")UsesTerrain=UsesMeshCooking=UsesMeshes=true;
                if(key=="CharacterController")UsesCharacters=true;
                if(key=="LineRenderer")UsesLines=true;
                if(key=="TrailRenderer")UsesTrails=UsesLines=true;
                if(AudioFilters.Contains(key))UseFilter();
                if(key is "AudioSource" or "AudioListener")UsesVoices=true;
                if(key=="Video.VideoPlayer")UsesVideo=true;
                if(key=="ReflectionProbe")RequireCubes(true);
                if(key=="Skybox")ReadsSkybox=UsesAmbient=UsesTargets=true;
                if(key=="Rendering.Volume")RequireVolumeStack();
                if(key==UniversalPrefix+"UniversalAdditionalCameraData"||key==UniversalPrefix+"PixelPerfectCamera"){
                    UsesCameraData=UsesTargets=true;
                    if(!Creates("Camera"))FactoryType(typeof(Camera));
                }
                if(key=="Camera")UsesTargets=true;
                if(key=="LODGroup")UsesHost=UsesQuality=UsesLOD=true;
                if(key=="Animator")UsesAnimator=true;
                if(key=="Animation")RequireLegacyAnimation();
                if(key=="InputSystem.PlayerInputManager")RequirePlayerManager();
                if(key=="InputSystem.PlayerInput")UsesInput=UsesInputUsers=UsesBindingDetails=UsesCollections=true;
                if(key=="AI.NavMeshAgent"||key=="AI.NavMeshObstacle")RequireNavMesh();
                if(key=="CustomCollider2D")UsesShapes2D=true;
                if(key.StartsWith("XR.",StringComparison.Ordinal))UsesHands=true;
                table[key]="native";
                return;
            }
            var boundary=asset?typeof(ScriptableObject):typeof(MonoBehaviour);
            if(!boundary.IsAssignableFrom(t)||!ScriptBody(t)||t.IsAbstract||t.IsGenericType)
                throw new NotSupportedException("Cannot construct "+key+". Use a concrete project "+boundary.Name+
                    (asset?".":" or a supported built-in component."));
            if(table[key]!=null)return;
            if(!registering.Add(t))throw new NotSupportedException("Circular RequireComponent dependency at "+key+".");
            try{
                Register(t);
                EnsureInitializer(t);
                var entry=new JObject{{"kind",asset?"asset":"script"}};
                // Managed field reads carry a typed default in their IL
                // translation. Animation jobs and other native property
                // handles can read a new object before any script writes
                // those fields. Materialize the serialized scalar and
                // reference slots before its constructor runs.
                var defaults=new JObject();
                for(var owner=t;owner!=null&&owner!=typeof(object)&&Compiles(owner);owner=owner.BaseType){
                    foreach(var field in owner.GetFields(Instance|BindingFlags.DeclaredOnly).OrderBy(f=>f.MetadataToken)){
                        if(!SerializedMember(field)||defaults.Property(field.Name)!=null)continue;
                        var fieldType=field.FieldType;
                        if(fieldType.IsPrimitive||fieldType.IsEnum)defaults[field.Name]=0;
                        else if(!fieldType.IsValueType&&!fieldType.IsPointer)defaults[field.Name]=JValue.CreateNull();
                    }
                }
                if(defaults.Count>0)entry["defaults"]=defaults;
                if(!asset){
                    if(ResolveContract(t,typeof(UnityEngine.UI.Graphic))!=null){
                        // AddComponent must register the same native-to-managed
                        // callbacks as a Graphic serialized in the scene.
                        var graphic=ResolveContract(t,typeof(UnityEngine.UI.MaskableGraphic))!=null
                            ?typeof(UnityEngine.UI.MaskableGraphic):typeof(UnityEngine.UI.Graphic);
                        RegisterOverrides(t,graphic,GraphicOverrides);
                        entry["graphic"]=TypeKey(graphic);
                        UsesMeshes=UsesGraphicMeshes=true;
                    }
                    if(ResolveContract(t,typeof(UnityEngine.UI.Selectable))!=null){
                        // Preserve compiled subclasses and give the native base
                        // its usual events, selection state and graphic target.
                        var parent=t;
                        while(parent!=null&&scripts.Contains(parent.Assembly))parent=parent.BaseType;
                        if(parent==null||!CreatableComponents.Contains(TypeKey(parent)))
                            throw new NotSupportedException("Unsupported selectable base on "+key+".");
                        FactoryType(parent);
                        entry["control"]=TypeKey(parent);
                    }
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

        // Component.GetType() carries a stronger bound than System.Type. Track
        // it back through calls, fields, arguments, arrays and local copies.
        // Never pick one side of a branch. Unknown values keep the open set
        // of scene and player component types. No game code is evaluated here.
        static Type ComponentBound(List<Instruction> il,int site,MethodBase owner,MethodBody body,HashSet<int> targets)
        {
            int budget=2048;
            var visiting=new HashSet<(int,bool)>();
            int Source(int end,int below=0)
            {
                int slot=il[end].height-1-below;
                if(slot<0)return -1;
                for(int j=end-1;j>=0&&--budget>0;j--){
                    var i=il[j];
                    if(i.height<0||targets.Contains(il[j+1].offset)||i.opcode.FlowControl==System.Reflection.Emit.FlowControl.Branch)
                        return -1;
                    if(il[j+1].height!=slot+1)continue;
                    if(i.code=="dup")return Source(j);
                    if(i.operand is MethodBase call&&(i.code=="call"||i.code=="callvirt")){
                        if(call is MethodInfo m&&m.ReturnType!=typeof(void))return j;
                    }else if(i.opcode.StackBehaviourPush!=System.Reflection.Emit.StackBehaviour.Push0)return j;
                }
                return -1;
            }
            // A local can have multiple definitions. A single unknown store
            // (including through a managed pointer) loses the refinement.
            Type Value(int at,bool token)
            {
                if(at<0||--budget<0||visiting.Count>=48||!visiting.Add((at,token)))return null;
                try{
                    var ins=il[at];string op=ins.code;
                    if(op.StartsWith("ldloc",StringComparison.Ordinal)&&op!="ldloca"){
                        int slot=Slot(ins);
                        Type declared=token?null:body.LocalVariables[slot].LocalType;
                        Type bound=null;
                        for(int j=0;j<il.Count;j++){
                            var item=il[j];
                            if(item.height<0)continue;
                            if(item.code=="ldloca"&&Slot(item)==slot)return declared;
                            if(!item.code.StartsWith("stloc",StringComparison.Ordinal)||Slot(item)!=slot)continue;
                            var candidate=Value(Source(j),token);
                            if(candidate==null||bound!=null&&candidate!=bound)return declared;
                            bound=candidate;
                        }
                        return bound??declared;
                    }
                    if(ins.operand is MethodInfo method&&(op=="call"||op=="callvirt")){
                        if(!token)return method.ReturnType;
                        if(method.DeclaringType==typeof(object)&&method.Name=="GetType")return Value(Source(at),false);
                        if(method.DeclaringType==typeof(Type)&&method.Name=="GetTypeFromHandle"){
                            int def=Source(at);
                            if(def>=0&&il[def].code=="ldtoken")return il[def].operand as Type;
                        }
                    }
                    if(token)return null;
                    if(op.StartsWith("ldarg",StringComparison.Ordinal)&&op!="ldarga"){
                        int arg=Slot(ins)-(owner.IsStatic?0:1);
                        return arg<0?owner.DeclaringType:owner.GetParameters()[arg].ParameterType;
                    }
                    if(op=="ldfld"||op=="ldsfld")return ((FieldInfo)ins.operand).FieldType;
                    if(op=="castclass"||op=="isinst"||op=="ldelem"||op=="ldobj")return ins.operand as Type;
                    if(op=="ldelem.ref"){
                        var array=Value(Source(at,1),false);
                        return array!=null&&array.IsArray?array.GetElementType():null;
                    }
                    return null;
                }finally{visiting.Remove((at,token));}
            }
            var type=Value(Source(site),true);
            return type!=null&&typeof(Component).IsAssignableFrom(type)&&!type.ContainsGenericParameters?type:typeof(Component);
        }

        readonly HashSet<Type> factoryBounds=new HashSet<Type>();
        readonly HashSet<Type> componentFactories=new HashSet<Type>();
        bool dynamicAssetFactory;
        readonly HashSet<Type> assetFactories=new HashSet<Type>();
        // AddComponent(source.GetType()) has no ldtoken at the call site.
        // Preserve concrete reachable component types through the linker
        // work list, just as for a direct AddComponent<T>. Do not scan
        // unrelated plugins or run project code in the exporter.
        void LinkComponentFactories()
        {
            LinkBundleLayouts();
            if(dynamicAssetFactory){
                foreach(var t in sceneTypes.Concat(typeLiterals).Concat(receivers).Concat(reflectedTypes)
                    .Select(PlayerType).Where(t=>typeof(ScriptableObject).IsAssignableFrom(t)&&!t.IsAbstract&&!t.IsGenericType&&
                        (scripts.Contains(t.Assembly)||NativeAssetFactory(t))).Distinct().OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                    if(!assetFactories.Add(t)||Creates(TypeKey(t)))continue;
                    try{FactoryType(t,true);}
                    catch(NotSupportedException ex){report.Error("PS210",TypeKey(t),ex.Message);}
                }
            }
            if(factoryBounds.Count==0)return;
            foreach(var t in sceneTypes.Concat(typeLiterals).Concat(receivers).Concat(discoveredTypes).Concat(namedTypes)
                .Where(t=>typeof(Component).IsAssignableFrom(t)&&!t.IsAbstract&&!t.ContainsGenericParameters&&
                    factoryBounds.Any(b=>b.IsAssignableFrom(t)||EditorType(b).IsAssignableFrom(EditorType(t))))
                .Distinct().OrderBy(TypeKey,StringComparer.Ordinal).ToArray()){
                if(!componentFactories.Add(t)||Creates(TypeKey(t)))continue;
                if(CreatableComponents.Contains(TypeKey(t))||scripts.Contains(t.Assembly)&&typeof(MonoBehaviour).IsAssignableFrom(t)){
                    try{FactoryType(PlayerType(t));}
                    catch(NotSupportedException ex){report.Error("PS210",TypeKey(t),ex.Message);}
                }
            }
        }

        void FactoryCall(List<Instruction> il,int index,MethodBase call,MethodBase ownerMethod,MethodBody body,HashSet<int> targets)
        {
            var owner=call.DeclaringType;
            if(owner==typeof(AnimationEvent)&&call.Name=="set_functionName"){
                AnimationName(index>0&&!targets.Contains(il[index].offset)&&il[index-1].code=="ldstr"?il[index-1].operand as string:null);
                return;
            }
            if(owner!=typeof(GameObject)&&owner!=typeof(Component)&&owner!=typeof(ScriptableObject))return;
            bool asset=owner==typeof(ScriptableObject);
            if((asset&&call.Name=="CreateInstance")||(owner==typeof(GameObject)&&call.Name=="AddComponent")){
                if(call.IsGenericMethod)return; // TranslateCall also handles forwarded generic calls.
                else if(call.GetParameters()[0].ParameterType==typeof(Type)){
                    if(index<2||targets.Contains(il[index].offset)||targets.Contains(il[index-1].offset)||il[index-2].code!="ldtoken"||il[index-2].operand is not Type||
                       il[index-1].operand is not MethodInfo token||token.DeclaringType!=typeof(Type)||token.Name!="GetTypeFromHandle"){
                        if(asset){
                            if(!dynamicAssetFactory)report.Warn("PS343","ScriptableObject.CreateInstance(Type)",
                                "Dynamic creation retains concrete player assets in scenes, type literals and preserved CLR metadata. Retain additional types before using names from external data.");
                            dynamicAssetFactory=true;
                            dynamicTypeLookup=true;
                            return;
                        }
                        if(factoryBounds.Count==0)report.Warn("PS335","AddComponent(Type)",
                            "Runtime component creation retains supported native and player components reachable through scenes, stored assembly-qualified names and type expressions. External type names cannot load new code.");
                        factoryBounds.Add(ComponentBound(il,index,ownerMethod,body,targets));
                    }else FactoryType(LiteralType(il,index),asset);
                }
                else if(asset&&index>0&&il[index-1].code=="ldstr"&&il[index-1].operand is string text){
                    var hits=TypeCache.GetTypesDerivedFrom<ScriptableObject>().Where(t=>(t.Name==text||t.FullName==text)&&
                        (scripts.Contains(t.Assembly)||NativeAssetFactory(t))).Take(2).ToArray();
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
                while(pos>=5&&il[pos].code=="stelem.ref"&&il[pos-4].code=="dup"&&
                    il[pos-2].code=="ldtoken"&&il[pos-2].operand is Type&&
                    il[pos-1].operand is MethodInfo token&&token.DeclaringType==typeof(Type)&&token.Name=="GetTypeFromHandle"){
                    FactoryType(LiteralType(il,pos));
                    pos-=5;
                }
                if(pos<0||il[pos].code!="newarr"||il[pos].operand as Type!=typeof(Type))
                {
                    // params Type[] can be forwarded through helpers, fields,
                    // branches and managed interface calls. Keep only reachable
                    // component factories, with the same runtime checks as
                    // AddComponent(Type) for values arriving from external data.
                    if(factoryBounds.Count==0)report.Warn("PS335","GameObject(string, Type[])",
                        "Component lists use the supported types retained by scene references and reachable player code.");
                    factoryBounds.Add(typeof(Component));
                }
            }
            if(call.Name=="SendMessage"||call.Name=="SendMessageUpwards"||call.Name=="BroadcastMessage"){
                var count=call.GetParameters().Length;
                var literal=il.Take(index).LastOrDefault(prior=>prior.height==il[index].height-count);
                if(literal?.code=="ldstr"&&literal.operand is string name&&!string.IsNullOrEmpty(name)){
                    if(sent.Add(name))foreach(var t in receivers.ToArray())RegisterReceiver(t,name);
                }
                else if(!dynamicMessages){
                    // Names can come from a serialized event, localization
                    // table or a runtime expression. Keep a closed table for
                    // every reachable behaviour, including late Resources.
                    dynamicMessages=true;
                    foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray())RegisterDynamicReceivers(t);
                }
            }
        }

        static bool CanReceive(MethodInfo method)
        {
            if(method.IsGenericMethod||method.IsAbstract||method.IsStatic||method.ReturnType.IsByRef||
                method.ReturnType.IsByRefLike||method.ReturnType.IsPointer)return false;
            var args=method.GetParameters();
            return args.Length==0||args.Length==1&&!args[0].ParameterType.IsByRef&&
                !args[0].ParameterType.IsPointer&&!args[0].ParameterType.IsByRefLike;
        }
        // Use the same closed method table as SendMessage but keep only
        // iterator factories for a computed StartCoroutine name.
        void RoutineTarget(string name)
        {
            if(!string.IsNullOrEmpty(name)){
                if(namedRoutines.Add(name))foreach(var t in receivers.ToArray())RegisterReceiver(t,name,true);
            }else if(!dynamicRoutines){
                dynamicRoutines=true;
                foreach(var t in receivers.OrderBy(TypeKey,StringComparer.Ordinal).ToArray())RegisterDynamicReceivers(t,true);
            }
        }

        void RegisterDynamicReceivers(Type type,bool routine=false)
        {
            if(!typeof(MonoBehaviour).IsAssignableFrom(type)||types[TypeKey(type)] is not JObject)return;
            var names=new SortedSet<string>(StringComparer.Ordinal);
            for(var t=type;t!=null&&t!=typeof(MonoBehaviour)&&scripts.Contains(t.Assembly);t=t.BaseType)
                foreach(var method in t.GetMethods(Instance|BindingFlags.DeclaredOnly))
                    if(CanReceive(method)&&(!routine||typeof(System.Collections.IEnumerator).IsAssignableFrom(method.ReturnType))&&
                        !method.IsSpecialName&&!method.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute),false))
                        names.Add(method.Name);
            foreach(var key in names)RegisterReceiver(type,key,routine);
        }

        void RegisterReceiver(Type type,string name,bool routine=false)
        {
            string channel=routine?"$routines":"$send";
            if(!typeof(MonoBehaviour).IsAssignableFrom(type)||types[TypeKey(type)] is not JObject entry)return;
            for(var t=type;t!=null&&scripts.Contains(t.Assembly);t=t.BaseType){
                var candidates=t.GetMethods(Instance|BindingFlags.DeclaredOnly).Where(m=>m.Name==name&&CanReceive(m)&&
                    (!routine||typeof(System.Collections.IEnumerator).IsAssignableFrom(m.ReturnType)))
                    .OrderBy(m=>m.MetadataToken).ToArray();
                if(candidates.Length==0)continue;
                if(entry[channel]==null)entry[channel]=new JObject();
                if(candidates.Length==1){
                    var target=candidates[0];
                    var parameters=target.GetParameters();
                    entry[channel][name]=new JArray(Id(target),parameters.Length,parameters.Length==0?"":RuntimeKey(parameters[0].ParameterType));
                }else{
                    var choices=new JArray();
                    foreach(var target in candidates){
                        var args=target.GetParameters();
                        choices.Add(new JArray(Id(target),args.Length,args.Length==0?"":RuntimeKey(args[0].ParameterType)));
                    }
                    entry[channel][name]=choices;
                }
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
        // Dictionary fields opt into Unity serialization even when public.
        // The managed comparer belongs to the initializer and is never data.
        internal static bool DictionaryField(FieldInfo field)
        {
            if(!ClosedFamily(field.FieldType,typeof(Dictionary<,>)))return true;
#if UNITY_6000_7_OR_NEWER
            return field.IsDefined(typeof(SerializeField),false)&&!field.IsDefined(typeof(SerializeReference),false);
#else
            return false;
#endif
        }

        // The exporter and Instantiate must agree on which live fields to
        // persist. This includes inline records compiled from engine modules
        // and managed types within a package that also exposes native APIs.
        internal static bool SerializedMember(FieldInfo field)
        {
            var type=field.FieldType;
            if(field.IsLiteral||field.IsInitOnly||field.IsNotSerialized||DelegateField(type)||!DictionaryField(field))return false;
            if(!field.IsPublic&&!field.IsDefined(typeof(SerializeField),false)&&!field.IsDefined(typeof(SerializeReference),false))return false;
            // Arrays and lists may claim IsSerializable even for runtime-only
            // types. Leave their initializer state intact on the destination.
            while(type.IsArray||type.IsGenericType&&type.GetGenericTypeDefinition()==typeof(List<>))
                type=type.IsArray?type.GetElementType():type.GetGenericArguments()[0];
            return type!=typeof(Ray)&&type!=typeof(Ray2D);
        }

        internal string SerializedKey(Type key)
        {
            key=PlayerType(key);
            ComparisonSlots(key,false,false);
            return RuntimeKey(key);
        }

        void CopyDictionaryTypes(Type t)
        {
            if(ClosedFamily(t,typeof(Dictionary<,>))){
                var parts=t.GetGenericArguments();
                SerializedKey(parts[0]);
                foreach(var part in parts)CopyDictionaryTypes(part);
            }else if(t.IsArray)CopyDictionaryTypes(t.GetElementType());
            else if(ClosedFamily(t,typeof(List<>)))CopyDictionaryTypes(t.GetGenericArguments()[0]);
            else if(t.IsSerializable&&!typeof(UnityEngine.Object).IsAssignableFrom(t)&&Compiles(t)&&Serialized(t))
                CopyShape(t,(JObject)types["$data"][TypeKey(t)]);
        }

        void CopyShape(Type type,JObject entry)
        {
            if(!copyTypes.Add(type))return;
            if(typeof(ISerializationCallbackReceiver).IsAssignableFrom(type)){
                var callbacks=type.GetInterfaceMap(typeof(ISerializationCallbackReceiver));
                for(int i=0;i<callbacks.InterfaceMethods.Length;i++){
                    var target=callbacks.TargetMethods[i];
                    if(callbacks.InterfaceMethods[i].Name=="OnBeforeSerialize"&&Compiles(target.DeclaringType))
                        entry["$before"]=Id(target);
                }
            }
            var fields=new JArray();
            entry["$fields"]=fields;
            for(var owner=type;owner!=null&&owner!=typeof(object)&&owner!=typeof(ValueType)&&
                (Compiles(owner)||PipelineType(owner,"VolumeParameter")||owner.FullName=="UnityEngine.Rendering.VolumeComponent");owner=owner.BaseType){
                foreach(var f in owner.GetFields(Instance|BindingFlags.DeclaredOnly).OrderBy(f=>f.MetadataToken)){
                    if(!SerializedMember(f))continue;
                    bool reference=f.IsDefined(typeof(SerializeReference),false);
                    var t=f.FieldType;
                    if(ClosedFamily(t,typeof(Dictionary<,>))){
                        CopyDictionaryTypes(t);
                        fields.Add(f.Name);
                        continue;
                    }
                    if(t.IsArray){
                        if(t.GetArrayRank()!=1)continue;
                        t=t.GetElementType();
                    }else if(t.IsGenericType&&t.GetGenericTypeDefinition()==typeof(List<>))t=t.GetGenericArguments()[0];
                    if(t.IsArray||typeof(Delegate).IsAssignableFrom(t)||t.IsPointer)continue;
                    if(!reference&&!typeof(UnityEngine.Object).IsAssignableFrom(t)&&
                       !t.IsPrimitive&&!t.IsEnum&&t!=typeof(string)){
                        if(PipelineType(t,"VolumeParameter")){
                            if(VolumeCandidate(t))RegisterParameter(t);
                            fields.Add(f.Name);
                            continue;
                        }
                        if(t.IsGenericType&&!typeof(UnityEngine.Events.UnityEventBase).IsAssignableFrom(t))continue;
                        if(Compiles(t)){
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
