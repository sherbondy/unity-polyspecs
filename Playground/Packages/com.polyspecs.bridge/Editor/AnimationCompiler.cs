using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly List<(AnimationClip clip,JObject reference)> clipReferences=new List<(AnimationClip,JObject)>();
        readonly Dictionary<AnimationClip,int> clipIds=new Dictionary<AnimationClip,int>();
        // A shared controller needs one immutable clip library. Each Animator
        // still owns its playback state and resolves child paths against
        // its own hierarchy, including inactive and instantiated children.
        readonly HashSet<RuntimeAnimatorController> uniqueControllers=new HashSet<RuntimeAnimatorController>();
        readonly List<GameObject> animationRoots=new List<GameObject>();
        // A clip can be bound to different scene hierarchies and also
        // appear in a serialized field. Its events belong to the asset.
        readonly Dictionary<AnimationClip,int> eventSources=new Dictionary<AnimationClip,int>();
        int EventSource(AnimationClip clip)
        {
            if(!eventSources.TryGetValue(clip,out int id)){
                id=eventSources.Count;
                eventSources.Add(clip,id);
            }
            return id;
        }
        MonoBehaviour[] eventReceivers;
        int receiverCount=-1;
        MonoBehaviour[] EventReceivers()
        {
            if(receiverCount!=animationRoots.Count){
                eventReceivers=animationRoots.SelectMany(obj=>obj.GetComponents<MonoBehaviour>()).Where(obj=>obj)
                    .GroupBy(obj=>obj.GetType()).Select(group=>group.First()).ToArray();
                receiverCount=animationRoots.Count;
            }
            return eventReceivers;
        }
        int capturedClips;
        readonly Dictionary<RuntimeAnimatorController,int> controllerIds=new Dictionary<RuntimeAnimatorController,int>();
        readonly List<(RuntimeAnimatorController asset,JObject config,string path)> controllerBindings=
            new List<(RuntimeAnimatorController,JObject,string)>();
        int capturedControllers;

        // Controllers shared by several animators or referenced by game code
        // need portable child paths. Keep a single state machine and clip table.
        JObject ControllerReference(RuntimeAnimatorController controller,string path)
        {
            scripts.RequireControllers();
            if(!controllerIds.TryGetValue(controller,out int id)){
                if(data["controllerLibrary"]==null)data["controllerLibrary"]=new JArray();
                var library=(JArray)data["controllerLibrary"];
                id=library.Count;
                controllerIds.Add(controller,id);
                var record=new JObject{{"name",controller.name}};
                library.Add(record);
                if(controller is AnimatorOverrideController overlay){
                    if(!overlay.runtimeAnimatorController||overlay.runtimeAnimatorController is AnimatorOverrideController)
                        throw new NotSupportedException("An Animator Override Controller needs a base Animator Controller.");
                    record["base"]=ControllerReference(overlay.runtimeAnimatorController,path);
                    var changes=new JArray();
                    var pairs=new List<KeyValuePair<AnimationClip,AnimationClip>>();
                    overlay.GetOverrides(pairs);
                    foreach(var pair in pairs)if(pair.Key&&pair.Value){
                        changes.Add(new JObject{{"clip",PlayableClipReference(pair.Key)},{"value",PlayableClipReference(pair.Value)}});
                    }
                    record["changes"]=changes;
                }else if(controller is AnimatorController machine){
                    record["config"]=new ControllerCapture(this,null,path).Machine(machine);
                }else throw new NotSupportedException("Expected an Animator Controller asset.");
            }
            return new JObject{{"$controller",id}};
        }

        readonly Dictionary<AvatarMask,int> maskIds=new Dictionary<AvatarMask,int>();
        static JArray BodyMask(AvatarMask mask)
        {
            var disabled=new JArray();
            for(int i=0;i<(int)AvatarMaskBodyPart.LastBodyPart;i++)
                if(!mask.GetHumanoidBodyPartActive((AvatarMaskBodyPart)i))disabled.Add(i);
            return disabled;
        }

        JObject AvatarReference(AvatarMask mask)
        {
            if(!maskIds.TryGetValue(mask,out var id)){
                if(data["avatarMasks"]==null)data["avatarMasks"]=new JArray();
                var catalog=(JArray)data["avatarMasks"];
                id=catalog.Count;maskIds[mask]=id;
                var paths=new JArray();
                for(int i=0;i<mask.transformCount;i++)paths.Add(new JArray(mask.GetTransformPath(i),mask.GetTransformActive(i)));
                catalog.Add(new JObject{{"name",mask.name},{"paths",paths},{"body",BodyMask(mask)}});
            }
            return new JObject{{"$avatarMask",id}};
        }

        JObject PlayableClipReference(AnimationClip clip)
        {
            var value=new JObject{{"$type","AnimationClip"},{"name",clip.name},{"length",clip.length},{"isLooping",clip.isLooping}};
            if(!live){
                if(clip.humanMotion)value["humanMotion"]=true;
                if(clip.hasMotionCurves)value["hasMotionCurves"]=true;
                if(clip.hasRootCurves)value["hasRootCurves"]=true;
                if(clip.hasGenericRootTransform)value["hasGenericRootTransform"]=true;
                if(clip.hasMotionFloatCurves)value["hasMotionFloatCurves"]=true;
                var local=clip.localBounds;
                if(local.center!=Vector3.zero)value["localCenter"]=V(local.center);
                if(local.size!=Vector3.zero)value["localSize"]=V(local.size);
                if(clip.averageDuration!=clip.length)value["averageDuration"]=clip.averageDuration;
                if(clip.averageSpeed!=Vector3.zero)value["averageSpeed"]=V(clip.averageSpeed);
                if(clip.apparentSpeed!=0)value["apparentSpeed"]=clip.apparentSpeed;
                if(clip.averageAngularSpeed!=0)value["averageAngularSpeed"]=clip.averageAngularSpeed;
                value["frameRate"]=clip.frameRate;value["legacy"]=clip.legacy;
                value["wrapMode"]=(int)clip.wrapMode;value["empty"]=clip.empty;
                clipReferences.Add((clip,value));
            }
            return value;
        }

        // Script fields are visited before reachability analysis. Delay the
        // curve payload until a translated script actually plays a clip.
        void ExportPlayableClips()
        {
            if(scripts.UsesOverrides)while(capturedControllers<controllerBindings.Count){
                var (source,config,path)=controllerBindings[capturedControllers++];
                var reference=ControllerReference(source,path);
                config.Remove("clips");config.Remove("parameters");config.Remove("layers");
                config["controller"]=reference;
            }
            while(capturedClips<clipReferences.Count){
                var (clip,reference)=clipReferences[capturedClips++];
                if(!clipIds.TryGetValue(clip,out int id)){
                    if(data["clipLibrary"]==null)data["clipLibrary"]=new JArray();
                    var library=(JArray)data["clipLibrary"];
                    id=library.Count;
                    clipIds.Add(clip,id);
                    library.Add(new ControllerCapture(this,null,clip.name).RelativeClip(clip));
                }
                reference["$clip"]=id;
            }
        }

        void AnimationState(JObject node,GameObject go,string path)
        {
            if(live)return; // Unity evaluates clips and sends the current bone transforms.
            if(go.TryGetComponent<Animator>(out var animator))animationRoots.Add(go);
            var human=new JObject();
            if(animator)BindAvatar(animator,human,path);
            if(animator&&animator.runtimeAnimatorController)
            {
                data["animation"]=true;
                var config=new ControllerCapture(this,go,path).AnimatorData(animator);
                foreach(var key in human)config[key.Key]=key.Value;
                node["animator"]=config;
                controllerBindings.Add((animator.runtimeAnimatorController,config,path));
            }
            else if(go.TryGetComponent<Animation>(out var legacy))
            {
                animationRoots.Add(go);
                data["animation"]=true;
                scripts.RequireLegacyAnimation();
                node["animator"]=new ControllerCapture(this,go,path).LegacyData(legacy);
            }
            else if(animator){
                data["animation"]=true;
                node["animator"]=new JObject{{"unbound",true},{"enabled",animator.enabled},{"speed",animator.speed},
                    {"mode",animator.updateMode.ToString()},{"physics",animator.animatePhysics},{"parameters",new JArray()},{"layers",new JArray()},{"clips",new JArray()}};
                foreach(var key in human)node["animator"][key.Key]=key.Value;
            }
            if(animator&&animator.keepAnimatorStateOnDisable)node["animator"]["keepOnHide"]=true;
            if(animator&&animator.writeDefaultValuesOnDisable)node["animator"]["writeOnHide"]=true;
            if(animator&&animator.cullingMode!=AnimatorCullingMode.AlwaysAnimate){
                node["animator"]["culling"]=(int)animator.cullingMode;
                data["animationCull"]=true;
            }
        }

        sealed class ControllerCapture
        {
            readonly SceneCompiler scene;
            readonly GameObject target;
            readonly string path;
            readonly JArray clips=new JArray();
            int humanFlags;
            readonly Dictionary<AnimationClip,int> indices=new Dictionary<AnimationClip,int>();
            readonly Dictionary<AnimationClip,AnimationClip> overrides=new Dictionary<AnimationClip,AnimationClip>();
            internal ControllerCapture(SceneCompiler s,GameObject target,string path){scene=s;this.target=target;this.path=path;}
            void Warn(string code,string message)=>scene.report.Warn(code,path,message);

            internal JObject AnimatorData(Animator animator)
            {
                var source=animator.runtimeAnimatorController;
                if(source is AnimatorOverrideController map)
                {
                    var pairs=new List<KeyValuePair<AnimationClip,AnimationClip>>();
                    map.GetOverrides(pairs);
                    foreach(var pair in pairs)if(pair.Key&&pair.Value)overrides[pair.Key]=pair.Value;
                    source=map.runtimeAnimatorController;
                }
                if(!(source is AnimatorController controller))
                    throw new NotSupportedException("Animator needs an Animator Controller or one level of clip overrides.");
                // ExportPlayableClips will fill the reference after all roots
                // are known. Avoid sampling every curve per instance first.
                var config=scene.scripts.UsesOverrides?new JObject():Machine(controller);
                config["enabled"]=animator.enabled;config["speed"]=animator.speed;config["mode"]=animator.updateMode.ToString();
                config["physics"]=animator.animatePhysics;
                return config;
            }

            internal JObject Machine(AnimatorController controller)
            {
                var parameters=new JArray();
                foreach(var p in controller.parameters)
                {
                    JToken value=p.type==AnimatorControllerParameterType.Float?(JToken)p.defaultFloat:
                        p.type==AnimatorControllerParameterType.Int?p.defaultInt:p.defaultBool?1:0;
                    parameters.Add(new JObject{{"name",p.name},{"hash",p.nameHash},{"type",p.type.ToString()},{"value",value}});
                }
                var layers=new JArray();
                foreach(var layer in controller.layers)
                {
                    if(layer.syncedLayerIndex>=0)Warn("PS136","Synchronized layers use the source state machine with independent timing.");
                    var sourceLayer=layer.syncedLayerIndex>=0?controller.layers[layer.syncedLayerIndex]:layer;
                    layers.Add(Layer(layer,sourceLayer.stateMachine,layers.Count));
                }
                return new JObject{{"name",controller.name},{"parameters",parameters},{"layers",layers},{"clips",clips}};
            }

            JObject Layer(AnimatorControllerLayer layer,AnimatorStateMachine machine,int index)
            {
                var nodes=new List<(AnimatorState state,string prefix,int branch)>();
                var any=new List<AnimatorStateTransition>();
                var ids=new Dictionary<AnimatorState,int>();
                var map=new Dictionary<AnimatorStateMachine,int>();
                var branches=new JArray();
                var machines=new List<AnimatorStateMachine>();
                bool hierarchy=false;
                void Visit(AnimatorStateMachine m,string name,int parent)
                {
                    if(!m||map.ContainsKey(m))return;
                    int branch=machines.Count;
                    machines.Add(m);
                    map[m]=branch;
                    var record=new JObject{{"name",name},{"parent",parent},{"initial",nodes.Count}};
                    branches.Add(record);
                    scene.StateHandlers(record,m.behaviours,path+" / "+name);
                    if(record["handlers"]!=null)hierarchy=true;
                    foreach(var child in m.states)if(child.state&&!ids.ContainsKey(child.state)){
                        ids.Add(child.state,nodes.Count);nodes.Add((child.state,name+".",branch));
                    }
                    any.AddRange(m.anyStateTransitions);
                    foreach(var child in m.stateMachines)if(child.stateMachine)
                        Visit(child.stateMachine,name+"."+child.stateMachine.name,branch);
                    if(m.defaultState&&ids.TryGetValue(m.defaultState,out var def))record["initial"]=def;
                }
                Visit(machine,layer.name,-1);
                JArray Transitions(AnimatorTransitionBase[] input,int branch)
                {
                    var result=new JArray();
                    bool solo=input.Any(t=>t&&t.solo&&!t.mute);
                    foreach(var t in input)
                    {
                        if(!t||t.mute||solo&&!t.solo)continue;
                        var conditions=new JArray();
                        foreach(var guard in t.conditions)
                            conditions.Add(new JArray(guard.parameter,guard.mode.ToString(),guard.threshold));
                        var edge=new JObject{{"conditions",conditions}};
                        if(t.isExit){
                            edge["leave"]=branch;
                            hierarchy=true;
                        }else if(t.destinationState&&ids.TryGetValue(t.destinationState,out var id))edge["to"]=id;
                        else if(t.destinationStateMachine&&map.TryGetValue(t.destinationStateMachine,out var enter)){
                            edge["enter"]=enter;
                            hierarchy=true;
                        }else{
                            Warn("PS136","Animator transition has no destination in "+layer.name+".");
                            continue;
                        }
                        if(t is AnimatorStateTransition blend){
                            edge["name"]=blend.name;edge["self"]=blend.canTransitionToSelf;
                            edge["exit"]=blend.hasExitTime?blend.exitTime:-1f;
                            edge["fixed"]=blend.hasFixedDuration;edge["duration"]=blend.duration;edge["offset"]=blend.offset;
                            if(blend.interruptionSource!=TransitionInterruptionSource.None)
                                edge["interrupt"]=blend.interruptionSource.ToString();
                            if(!blend.orderedInterruption)edge["ordered"]=false;
                        }
                        result.Add(edge);
                    }
                    return result;
                }
                for(int i=0;i<machines.Count;i++){
                    var root=machines[i];
                    var entry=Transitions(root.entryTransitions,i);
                    if(entry.Count!=0){branches[i]["entry"]=entry;hierarchy=true;}
                    int parent=(int)branches[i]["parent"];
                    if(parent<0)continue;
                    var exits=Transitions(machines[parent].GetStateMachineTransitions(root),parent);
                    if(exits.Count!=0){branches[i]["exits"]=exits;hierarchy=true;}
                }
                var states=new JArray();
                foreach(var item in nodes){
                    var state=item.state;
                    humanFlags=(state.iKOnFeet?1:0)|(state.mirror?2:0);
                    if(state.mirrorParameterActive)humanFlags=(humanFlags&1)|4;
                    var stateData=new JObject{
                        {"name",state.name},{"full",item.prefix+state.name},{"tag",state.tag},
                        {"speed",state.speed},{"cycle",state.cycleOffset},{"write",state.writeDefaultValues},
                        {"motion",MotionData(state.motion,0)},{"transitions",Transitions(state.transitions,item.branch)}
                    };
                    scene.StateHandlers(stateData,state.behaviours,path+" / "+item.prefix+state.name);
                    if((humanFlags&3)!=0)stateData["poseFlags"]=humanFlags&3;
                    if(state.mirrorParameterActive)stateData["mirrorParam"]=state.mirrorParameter;
                    if(state.speedParameterActive)stateData["speedParam"]=state.speedParameter;
                    if(state.timeParameterActive)stateData["timeParam"]=state.timeParameter;
                    if(state.cycleOffsetParameterActive)stateData["cycleParam"]=state.cycleOffsetParameter;
                    states.Add(stateData);
                }
                var result=new JObject{{"name",layer.name},{"states",states},{"initial",branches.Count>0?(int)branches[0]["initial"]:0},
                    {"weight",index==0?1:layer.defaultWeight},{"additive",layer.blendingMode==AnimatorLayerBlendingMode.Additive},
                    {"any",Transitions(any.ToArray(),0)}};
                if(hierarchy){
                    result["branches"]=branches;
                    for(int i=0;i<states.Count;i++)states[i]["branch"]=nodes[i].branch;
                }
                if(layer.iKPass)result["ikPass"]=true;
                if(layer.avatarMask){
                    var excluded=new JArray();
                    var mask=layer.avatarMask;
                    for(int i=0;i<mask.transformCount;i++)if(!mask.GetTransformActive(i))
                    {
                        string p=mask.GetTransformPath(i);
                        if(!target){excluded.Add(p);continue;}
                        var t=string.IsNullOrEmpty(p)?target.transform:target.transform.Find(p);
                        if(t&&scene.Id(t)!=0)excluded.Add(scene.Id(t));
                    }
                    result["excluded"]=excluded;
                    var body=BodyMask(mask);
                    if(body.Count>0)result["bodyMask"]=body;
                }
                return result;
            }

            JToken MotionData(Motion motion,int depth)
            {
                if(!motion)return new JValue(-1);
                if(motion is AnimationClip clip)return new JValue(Clip(clip));
                if(!(motion is BlendTree tree)||depth>=8)throw new NotSupportedException("Blend tree is unsupported or deeper than eight levels.");
                var children=new JArray();
                foreach(var child in tree.children){
                    if(!child.motion)continue;
                    int stateFlags=humanFlags;
                    if(child.mirror)humanFlags^=2;
                    var record=new JObject{{"motion",MotionData(child.motion,depth+1)},{"speed",child.timeScale},
                        {"offset",child.cycleOffset},{"threshold",child.threshold},{"point",V(child.position)},{"direct",child.directBlendParameter}};
                    humanFlags=stateFlags;
                    if(child.mirror)record["mirror"]=true;
                    children.Add(record);
                }
                var result=new JObject{{"type",tree.blendType.ToString()},{"x",tree.blendParameter},{"y",tree.blendParameterY},{"children",children}};
                if(tree.blendType==BlendTreeType.Direct){
                    // This checkbox is serialized by the controller inspector
                    // and has no public runtime property in 6000.7.
                    using var serialized=new SerializedObject(tree);
                    if(serialized.FindProperty("m_NormalizedBlendValues")?.boolValue==true)result["normalize"]=true;
                }else if(tree.blendType!=BlendTreeType.Simple1D){
                    scene.data["blendSpaces"]=true;
                    var positions=tree.children.Where(c=>c.motion).Select(c=>c.position).ToArray();
                    bool directional=tree.blendType==BlendTreeType.FreeformDirectional2D;
                    bool gradient=directional||tree.blendType==BlendTreeType.FreeformCartesian2D;
                    if(gradient){
                        var rows=BlendNeighborhood.Build(positions,directional);
                        if(rows!=null)result["neighbors"]=JArray.FromObject(rows);
                        else if(positions.Length>BlendNeighborhood.Limit)
                            Warn("PS137","Large freeform tree "+tree.name+" evaluates all motion pairs. Check cost and out-of-range parameters.");
                    }
                    bool overlap=false;
                    var lo=positions.Length==0?Vector2.zero:positions[0];var hi=lo;
                    foreach(var point in positions){lo=Vector2.Min(lo,point);hi=Vector2.Max(hi,point);}
                    for(int i=1;i<positions.Length&&!overlap;i++)
                        for(int j=0;j<i;j++){
                            var a=positions[i];var b=positions[j];
                            if(a==b||tree.blendType==BlendTreeType.SimpleDirectional2D&&a.sqrMagnitude>0&&b.sqrMagnitude>0&&a.normalized==b.normalized||
                               gradient&&Vector2.Distance(a,b)<.025f*Mathf.Max(hi.x-lo.x,hi.y-lo.y)){
                                overlap=true;
                                break;
                            }
                        }
                    if(overlap)Warn("PS137","Blend tree "+tree.name+" has overlapping or tightly spaced motions. Compare clip weights near those positions.");
                }
                return result;
            }

            internal JObject LegacyData(Animation legacy)
            {
                var states=new JArray();
                var references=new JArray();
                int first=-1;
                foreach(AnimationState item in legacy)
                {
                    if(!item.clip)continue;
                    if(legacy.clip==item.clip)first=states.Count;
                    references.Add(scene.PlayableClipReference(item.clip));
                    states.Add(new JObject{{"name",item.name},{"speed",item.speed},{"layer",item.layer},
                        {"blendMode",(int)item.blendMode},{"weight",item.weight},{"motion",states.Count},
                        {"wrap",(int)item.wrapMode}});
                }
                var layer=new JObject{{"name","Legacy"},{"states",states},{"initial",first}};
                var result=new JObject{{"legacy",true},{"name",legacy.name},{"parameters",new JArray()},
                    {"layers",new JArray(layer)},{"clipRefs",references},{"clips",new JArray()},
                    {"enabled",legacy.enabled},{"wrap",(int)legacy.wrapMode},{"speed",1},{"mode",legacy.updateMode.ToString()},
                    {"physics",legacy.animatePhysics},{"auto",legacy.playAutomatically},{"play",legacy.playAutomatically&&first>=0}};
                if(first<0&&legacy.clip)result["defaultClip"]=scene.PlayableClipReference(legacy.clip);
                if(legacy.cullingType!=AnimationCullingType.AlwaysAnimate){
                    result["legacyCull"]=(int)legacy.cullingType;
                    scene.data["animationCull"]=true;
                }
                if(legacy.localBounds.size!=Vector3.zero)result["localSize"]=V(legacy.localBounds.size);
                if(legacy.localBounds.center!=Vector3.zero)result["localCenter"]=V(legacy.localBounds.center);
                return result;
            }

            bool relative;
            internal JObject RelativeClip(AnimationClip source)
            {
                relative=true;
                // Transfer the token itself to the shared clip library.
                // A token still owned by the local array gets cloned on
                // insertion, leaving deferred asset IDs on the old copy.
                var record=(JObject)clips[Clip(source)];
                record.Remove();
                return record;
            }

            static readonly Dictionary<string,string> ParticleScalars=new Dictionary<string,string>{
                {"InitialModule.startDelay","delay"},{"InitialModule.startLifetime","life"},
                {"InitialModule.startSpeed","speed"},{"InitialModule.startSize","size"},
                {"InitialModule.startSizeY","height"},{"InitialModule.startSizeZ","depth"},
                {"InitialModule.startRotation","spin"},{"InitialModule.startRotationX","spinX"},
                {"InitialModule.startRotationY","spinY"},{"InitialModule.gravityModifier","gravity"},
                {"EmissionModule.rateOverTime","rate"},{"EmissionModule.rateOverDistance","distance"}
            };
            // AnimationClip bindings address a component by its concrete
            // type and a serialized channel. Resolve the matching component
            // on each animated instance, never on a shared controller.
            static string ColliderKey(Type type,string path)
            {
                bool two=typeof(Collider2D).IsAssignableFrom(type);
                if(!two&&!typeof(Collider).IsAssignableFrom(type))return null;
                string Scalar(string name)=>"collider:f:"+type.Name+":"+name;
                string Discrete(string name)=>"collider:d:"+type.Name+":"+name;
                string Vector(string token,string name){
                    if(!path.StartsWith(token+".",StringComparison.Ordinal)||path.Length!=token.Length+2)return null;
                    char axis=path.Last();
                    return (two?"xy":"xyz").IndexOf(axis)>=0?Scalar(name+"."+axis):null;
                }
                if(path=="m_Enabled")return Discrete("enabled");
                if(path=="m_IsTrigger")return Discrete("isTrigger");
                if(two){
                    if(path=="m_Density")return Scalar("density");
                    if(path=="m_UsedByEffector")return Discrete("usedByEffector");
                    if(path=="m_EdgeRadius"&&(type==typeof(EdgeCollider2D)||type==typeof(BoxCollider2D)||type==typeof(CompositeCollider2D)))return Scalar("edgeRadius");
                    if(path=="m_Direction"&&type==typeof(CapsuleCollider2D))return Discrete("direction");
                    if(path=="m_Radius"&&type==typeof(CircleCollider2D))return Scalar("radius");
                    if(path.StartsWith("m_Offset.",StringComparison.Ordinal))return Vector("m_Offset","offset");
                    if(type==typeof(CapsuleCollider2D)||type==typeof(BoxCollider2D))return Vector("m_Size","size");
                }else{
                    bool capsule=type==typeof(CapsuleCollider)||type==typeof(CharacterController);
                    if(path=="m_ContactOffset")return Scalar("contactOffset");
                    if(path=="m_Direction"&&type==typeof(CapsuleCollider))return Discrete("direction");
                    if(path=="m_Height"&&capsule)return Scalar("height");
                    if(path=="m_Radius"&&(capsule||type==typeof(SphereCollider)))return Scalar("radius");
                    if(type==typeof(BoxCollider)&&path.StartsWith("m_Size.",StringComparison.Ordinal))return Vector("m_Size","size");
                    if(capsule||type==typeof(SphereCollider)||type==typeof(BoxCollider))return Vector("m_Center","center");
                }
                return null;
            }

            static string ParticleKey(string path)
            {
                int stop=path.LastIndexOf('.');
                if(stop<0)return null;
                string field=path.Substring(0,stop),part=path.Substring(stop+1);
                if((field=="InitialModule.startColor.maxColor"||field=="InitialModule.startColor.minColor")&&
                    part.Length==1&&"rgba".Contains(part))
                    return "ps:tint:"+(field.EndsWith("minColor",StringComparison.Ordinal)?"min":"max")+":"+part;
                if(!ParticleScalars.TryGetValue(field,out var key)||(part!="scalar"&&part!="minScalar"))return null;
                return "ps:"+key+":"+(part=="scalar"?"max":"min");
            }

            // Resolve the path against the compiled type. Unity resolves nested
            // structs but excludes script arrays and lists from animation. Never
            // interpret an arbitrary clip label as a JavaScript property.
            string ScriptKey(Type type,string path)
            {
                if(!typeof(MonoBehaviour).IsAssignableFrom(type)||!scene.scripts.Compiles(type))return null;
                var kind=ScriptCompiler.AnimationFieldKind(type,path);
                return kind==null?null:"field:"+kind+":"+TypeKey(type)+":"+path;
            }

            static string BlockKey(string property)
            {
                if(property.Length==0)return null;
                int dot=property.LastIndexOf('.');
                if(dot<0)return "block:f:"+property;
                if(dot==0||dot!=property.Length-2)return null;
                string part=property.Substring(dot+1);
                string kind="xyzw".Contains(part)?"v":"rgba".Contains(part)?"c":null;
                return kind==null?null:"block:"+kind+":"+property.Substring(0,dot)+":"+part;
            }

            string RectKey(string property)
            {
                if(property.Length<3||property[property.Length-2]!='.'||!"xy".Contains(property.Last()))return null;
                string name;
                switch(property.Substring(0,property.Length-2)){
                    case "m_AnchorMin":name="anchorMin";break;
                    case "m_AnchorMax":name="anchorMax";break;
                    case "m_AnchoredPosition":name="anchoredPosition";break;
                    case "m_SizeDelta":name="sizeDelta";break;
                    case "m_Pivot":name="pivot";break;
                    default:return null;
                }
                scene.data["layout"]=true;
                return "rect:"+name+":"+property.Last();
            }

            internal string PropertyRoute(EditorCurveBinding channel,Transform t,string key=null)
            {
                string p=channel.propertyName;
                if(channel.type.FullName=="UnityEngine.UIElements.PanelRenderer")key=scene.PanelKey(p);
                if(channel.type==typeof(RectTransform))key=RectKey(p);
                if(typeof(Transform).IsAssignableFrom(channel.type))
                {
                    if(p.StartsWith("m_LocalPosition."))key="p."+p.Last();
                    if(p.StartsWith("m_LocalScale."))key="s."+p.Last();
                    if(p.StartsWith("m_LocalRotation."))key="q."+p.Last();
                    if(p.StartsWith("localEulerAngles"))key="e."+p.Last();
                }
                if(typeof(Renderer).IsAssignableFrom(channel.type)||typeof(UnityEngine.UI.Graphic).IsAssignableFrom(channel.type))
                {
                    if(p=="m_Enabled")key="visible";
                    if(p=="m_SortingOrder")key="order";
                    if(p.StartsWith("blendShape.",StringComparison.Ordinal)&&(!target||channel.type==typeof(SpriteRenderer)))
                        key="blendName:"+p.Substring(11);
                    if(p.StartsWith("blendShape.",StringComparison.Ordinal)&&t&&
                        t.TryGetComponent<SkinnedMeshRenderer>(out var skinned)&&skinned.sharedMesh){
                        var blend=skinned.sharedMesh.GetBlendShapeIndex(p.Substring(11));
                        if(blend>=0)key="blend:"+blend;
                    }
                    if(p=="m_FlipX"||p=="m_FlipY")key=p=="m_FlipX"?"flipX":"flipY";
                    if(p.StartsWith("m_Color.")||p.StartsWith("material._Color.")||p.StartsWith("material._BaseColor."))key="color."+p.Last();
                }
                if(channel.type==typeof(UnityEngine.UI.Image)&&p=="m_FillAmount")key="imageFill";
                if(typeof(Renderer).IsAssignableFrom(channel.type)&&p.StartsWith("material.",StringComparison.Ordinal))
                    key=BlockKey(p.Substring(9));
                if(channel.type==typeof(CanvasGroup)&&p=="m_Alpha")key="canvas:alpha";
                if(channel.type==typeof(ParticleSystem))key=ParticleKey(p);
                if(key==null)key=ColliderKey(channel.type,p);
                if(channel.type==typeof(Light)){
                    if(p.StartsWith("m_Color.",StringComparison.Ordinal))key="lampColor."+p.Last();
                    if(p=="m_Intensity")key="lampPower";
                    if(p=="m_Range")key="lampRange";
                    if(p=="m_SpotAngle")key="lampAngle";
                    if(p=="m_InnerSpotAngle")key="lampInner";
                    if(p=="m_ColorTemperature")key="lampKelvin";
                    if(p=="m_Enabled")key="lampEnabled";
                }
                if(channel.type==typeof(UnityEngine.Rendering.SortingGroup)){
                    if(p=="m_SortingOrder")key="groupOrder";
                    if(p=="m_Enabled")key="groupEnabled";
                    if(p=="m_SortAtRoot")key="groupRoot";
                }
                if(channel.type.FullName=="Unity.Cinemachine.CinemachineCamera"&&!scene.scripts.Compiles(channel.type)){
                    if(p=="Lens.OrthographicSize")key="cineSize";
                    if(p=="Lens.FieldOfView")key="cineFov";
                    if(p=="Lens.Dutch")key="cineDutch";
                }
                if(channel.type.FullName=="UnityEngine.Rendering.Universal.Light2D"){
                    if(p.StartsWith("m_Color.",StringComparison.Ordinal))key="planarColor."+p.Last();
                    if(p=="m_Intensity")key="planarIntensity";
                    if(p=="m_PointLightInnerRadius")key="planarInner";
                    if(p=="m_PointLightOuterRadius")key="planarOuter";
                    if(p=="m_FalloffIntensity")key="planarFalloff";
                    if(p=="m_ShadowIntensity")key="planarShadow";
                    if(p=="m_ShadowSoftness")key="planarSoftness";
                    if(p=="m_Enabled")key="planarEnabled";
                }
                if(channel.type.FullName==ResolverType&&(p=="m_SpriteHash"||p=="m_SpriteKey"))key="spriteHash";
                if(typeof(UnityEngine.Animations.IConstraint).IsAssignableFrom(channel.type)&&p=="m_Weight")
                    key="cw:"+channel.type.Name;
                if(channel.type.Namespace==IKNamespace&&p=="m_Flip")key="ikFlip";
                if(channel.type.Namespace==IKNamespace&&p=="m_Weight")
                    key=channel.type.Name=="IKManager2D"?"ikManagerWeight":"ikSolverWeight";
                if(channel.type==typeof(GameObject)&&p=="m_IsActive")key="active";
                if(key==null&&typeof(MonoBehaviour).IsAssignableFrom(channel.type)&&(!target||t&&t.GetComponent(channel.type)))key=ScriptKey(channel.type,p);
                return key;
            }

            int Clip(AnimationClip source)
            {
                var clip=overrides.TryGetValue(source,out var substitute)?substitute:source;
                var human=clip.humanMotion?scene.RequestHumanClip(clip,target,humanFlags):-1;
                if(indices.TryGetValue(clip,out int previous))return previous;
                int index=clips.Count;
                indices.Add(clip,index);
                if(!target&&!relative){
                    clips.Add(scene.PlayableClipReference(clip));
                    return index;
                }
                var tracks=new JArray();
                var events=new JArray();
                // Imported durations are binary floats. Rounding an almost
                // integral frame count upward moves every interior sample
                // off its source frame and filters fast rotations twice.
                double frames=(double)clip.length*Mathf.Clamp(clip.frameRate,30,60);
                double nearest=Math.Round(frames);
                int steps=Mathf.Clamp((int)(Math.Abs(frames-nearest)<=Math.Max(1,frames)*2e-7?nearest:Math.Ceiling(frames)),1,7200);
                var parameters=new JArray();
                int omitted=0;
                string example="";
                Transform Node(EditorCurveBinding channel)=>!target?null:string.IsNullOrEmpty(channel.path)?target.transform:target.transform.Find(channel.path);
                var settings=AnimationUtility.GetAnimationClipSettings(clip);
                var reference=settings.hasAdditiveReferencePose?settings.additiveReferencePoseClip:null;
                var curves=AnimationUtility.GetCurveBindings(clip);
                bool generic=human<0&&!clip.legacy&&curves.Any(GenericRoot);
                foreach(var channel in curves)
                {
                    if(human>=0&&channel.type==typeof(Animator)&&MuscleChannel(channel.propertyName))continue;
                    if(generic&&GenericRoot(channel))continue;
                    var t=Node(channel);
                    string p=channel.propertyName,key=null;
                    // SetAnimatedProperties supplies property names relative to
                    // the playable behaviour. Keep the original weighted keys,
                    // separately from the resampled transform animation.
                    if(relative&&scene.scripts.UsesAnimatedProperties&&string.IsNullOrEmpty(channel.path)&&
                       (typeof(ScriptableObject).IsAssignableFrom(channel.type)||
                        typeof(MonoBehaviour).IsAssignableFrom(channel.type))){
                        var parameter=AnimationUtility.GetEditorCurve(clip,channel);
                        if(parameter!=null&&parameter.length!=0){
                            scene.scripts.RegisterAnimatedProperty(p);
                            parameters.Add(new JArray(p,CurveData.Curve(parameter)));
                            if(typeof(ScriptableObject).IsAssignableFrom(channel.type)||channel.type==typeof(MonoBehaviour))continue;
                        }
                    }
                    // Imported custom curves live on the root Animator. A clip may
                    // be shared by controllers with different parameter tables.
                    // Match the entire property name (including dots) at binding.
                    if(channel.type==typeof(Animator)&&!clip.legacy&&string.IsNullOrEmpty(channel.path)&&
                        !string.IsNullOrEmpty(p)&&!MuscleChannel(p)&&!GenericRoot(channel))
                        key="param:"+p;
                    key=PropertyRoute(channel,t,key);
                    if(key==null||target&&(!t||scene.Id(t)==0)){omitted++;example=p;continue;}
                    var curve=AnimationUtility.GetEditorCurve(clip,channel);
                    if(curve==null||curve.length==0)continue;
                    var times=new JArray();var values=new JArray();var tangents=new JArray();
                    if(key=="spriteHash"){
                        foreach(var frame in curve.keys){
                            times.Add(frame.time);
                            values.Add(BitConverter.SingleToInt32Bits(frame.value)&0x3fffffff);
                        }
                    }
                    else if(curve.keys.All(k=>k.value==curve[0].value&&k.inTangent==0f&&k.outTangent==0f))
                        values.Add(curve[0].value);
                    else if(key.StartsWith("collider:d:",StringComparison.Ordinal)||key.StartsWith("field:b:",StringComparison.Ordinal)||key.StartsWith("field:i:",StringComparison.Ordinal)||key=="order"||key=="groupOrder"||key=="groupRoot"||key=="groupEnabled"||key=="ikFlip"||key=="planarEnabled"||key=="lampEnabled"||key=="visible"||key=="flipX"||key=="flipY"||key=="active"||
                        curve.keys.All(k=>float.IsInfinity(k.inTangent)||float.IsInfinity(k.outTangent)))
                    {
                        foreach(var frame in curve.keys){times.Add(frame.time);values.Add(frame.value);}
                    }
                    else if(curve.length*4<=steps+1&&curve.keys.All(k=>k.weightedMode==WeightedMode.None&&
                        float.IsFinite(k.inTangent)&&float.IsFinite(k.outTangent)))
                    {
                        // Preserve editable cubic channels compactly when their
                        // authored keys need fewer numbers than a sampled track.
                        foreach(var frame in curve.keys)
                        {
                            times.Add(frame.time);values.Add(frame.value);
                            tangents.Add(frame.inTangent);tangents.Add(frame.outTangent);
                        }
                    }
                    else
                    {
                        for(int j=0;j<=steps;j++)values.Add((float)Math.Round(curve.Evaluate(j*clip.length/steps),6));
                    }
                    var item=new JObject{{"key",key},{"values",values}};
                    if(reference&&key!="spriteHash")
                    {
                        var baseline=reference==clip?curve:AnimationUtility.GetEditorCurve(reference,channel);
                        if(baseline!=null&&baseline.length>0)
                            item["reference"]=baseline.Evaluate(settings.additiveReferencePoseTime);
                    }
                    if(target)item["id"]=scene.Id(t);else item["path"]=channel.path;
                    if(times.Count>0)item["times"]=times;
                    if(tangents.Count>0)item["tangents"]=tangents;
                    tracks.Add(item);
                }
                foreach(var binding in AnimationUtility.GetObjectReferenceCurveBindings(clip))
                {
                    var t=Node(binding);
                    bool image=binding.type==typeof(UnityEngine.UI.Image);
                    if((binding.type!=typeof(SpriteRenderer)&&!image)||binding.propertyName!="m_Sprite"||target&&(!t||scene.Id(t)==0))
                    {omitted++;example=binding.propertyName;continue;}
                    var times=new JArray();var values=new JArray();
                    foreach(var key in AnimationUtility.GetObjectReferenceCurve(clip,binding))
                    {times.Add(key.time);values.Add(scene.assets.SpriteId(key.value as Sprite));}
                    if(times.Count>0){
                        var item=new JObject{{"key",image?"imageSprite":"sprite"},{"times",times},{"values",values}};
                        if(target)item["id"]=scene.Id(t);else item["path"]=binding.path;
                        tracks.Add(item);
                    }
                }
                if(omitted>0)Warn("PS118",clip.name+": skipped "+omitted+" unbound or unsupported channels, including "+example+".");
                if(scene.Standalone)foreach(var signal in AnimationUtility.GetAnimationEvents(clip))
                {
                    // Preserve the clip's event list, including optional calls
                    // without a current listener. Receivers belong to components
                    // on the playing object and can change after instantiation.
                    var name=signal.functionName??"";
                    var item=new JObject{{"time",signal.time},{"functionName",name}};
                    if(signal.messageOptions!=SendMessageOptions.RequireReceiver)item["messageOptions"]=(int)signal.messageOptions;
                    if(signal.floatParameter!=0)item["floatParameter"]=signal.floatParameter;
                    if(signal.intParameter!=0)item["intParameter"]=signal.intParameter;
                    if(!string.IsNullOrEmpty(signal.stringParameter))item["stringParameter"]=signal.stringParameter;
                    if(signal.objectReferenceParameter)item["objectReferenceParameter"]=scene.Reference(signal.objectReferenceParameter,path);
                    events.Add(item);
                    scene.data["animationEvents"]=true;
                    bool handled=false;
                    foreach(var script in target?target.GetComponents<MonoBehaviour>():scene.EventReceivers())
                        if(script)handled|=scene.scripts.AnimationReceiver(script.GetType(),name);
                    if(!handled&&signal.messageOptions==SendMessageOptions.RequireReceiver)
                        Warn("PS138","Missing or ambiguous receiver for "+clip.name+"."+name+". Use a unique method on the animated object with no parameter or one float, int, enum, string, UnityEngine.Object, AnimationEvent or AnimationEventInfo.");
                }
                if(human<0&&!generic&&tracks.Count==0&&events.Count==0)
                    Warn("PS139",clip.name+" has no exported tracks or events. This state keeps time without applying a pose.");
                var record=new JObject{{"name",clip.name},{"time",clip.length},{"legacy",clip.legacy},{"wrapMode",(int)clip.wrapMode},{"frameRate",clip.frameRate},{"loop",clip.isLooping},{"tracks",tracks},{"events",events}};
                if(parameters.Count>0)record["parameters"]=parameters;
                record["eventSource"]=scene.EventSource(clip);
                if(human<0&&!clip.legacy&&settings.loopBlend)record["loopPose"]=true;
                if(human>=0)record["human"]=human;
                else if(generic)record["motionRoot"]=scene.GenericMotion(clip);
                scene.propertyClips.Add((clip,record));
                clips.Add(record);
                return index;
            }
        }
    }
}
