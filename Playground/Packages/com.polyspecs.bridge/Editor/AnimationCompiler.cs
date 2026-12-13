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
        void AnimationState(JObject node,GameObject go,string path)
        {
            if(live)return; // Unity evaluates clips and sends the current bone transforms.
            if(go.TryGetComponent<Animator>(out var animator)&&animator.runtimeAnimatorController)
            {
                data["animation"]=true;
                node["animator"]=new ControllerCapture(this,go,path).AnimatorData(animator);
            }
            else if(go.TryGetComponent<Animation>(out var legacy))
            {
                data["animation"]=true;
                node["animator"]=new ControllerCapture(this,go,path).LegacyData(legacy);
            }
        }

        sealed class ControllerCapture
        {
            readonly SceneCompiler scene;
            readonly GameObject target;
            readonly string path;
            readonly JArray clips=new JArray();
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
                if(animator.avatar&&animator.avatar.isHuman)
                    Warn("PS134","Humanoid muscle retargeting is unavailable. Bake to generic bone tracks for standalone.");
                if(animator.applyRootMotion)Warn("PS135","Root motion extraction is omitted. Animate the root transform explicitly.");
                var parameters=new JArray();
                foreach(var p in controller.parameters)
                {
                    float value=p.type==AnimatorControllerParameterType.Float?p.defaultFloat:
                        p.type==AnimatorControllerParameterType.Int?p.defaultInt:p.defaultBool?1:0;
                    parameters.Add(new JObject{{"name",p.name},{"hash",p.nameHash},{"type",p.type.ToString()},{"value",value}});
                }
                var layers=new JArray();
                foreach(var layer in controller.layers)
                {
                    if(layer.syncedLayerIndex>=0)Warn("PS136","Synchronized layers use the source state machine with independent timing.");
                    if(layer.iKPass)Warn("PS136","IK passes are not evaluated.");
                    var sourceLayer=layer.syncedLayerIndex>=0?controller.layers[layer.syncedLayerIndex]:layer;
                    layers.Add(Layer(layer,sourceLayer.stateMachine,layers.Count));
                }
                return new JObject{{"name",controller.name},{"parameters",parameters},{"layers",layers},{"clips",clips},
                    {"enabled",animator.enabled},{"speed",animator.speed},{"mode",animator.updateMode.ToString()}};
            }

            JObject Layer(AnimatorControllerLayer layer,AnimatorStateMachine machine,int index)
            {
                var nodes=new List<(AnimatorState state,string prefix)>();
                var any=new List<AnimatorStateTransition>();
                var ids=new Dictionary<AnimatorState,int>();
                var map=new Dictionary<AnimatorStateMachine,int>();
                void Visit(AnimatorStateMachine m,string prefix)
                {
                    if(!m||map.ContainsKey(m))return;
                    map[m]=nodes.Count;
                    foreach(var child in m.states)if(child.state&&!ids.ContainsKey(child.state)){
                        ids.Add(child.state,nodes.Count);nodes.Add((child.state,prefix));
                    }
                    any.AddRange(m.anyStateTransitions);
                    if(m.entryTransitions.Length>0||m.behaviours.Length>0)
                        Warn("PS136","State machine entry logic and StateMachineBehaviours require scripting.");
                    foreach(var child in m.stateMachines)Visit(child.stateMachine,prefix+child.stateMachine.name+".");
                    if(m.defaultState&&ids.TryGetValue(m.defaultState,out var def))map[m]=def;
                }
                Visit(machine,layer.name+".");
                JArray Transitions(AnimatorStateTransition[] input)
                {
                    var result=new JArray();
                    bool solo=input.Any(t=>t&&t.solo&&!t.mute);
                    foreach(var t in input)
                    {
                        if(!t||t.mute||solo&&!t.solo)continue;
                        int to=-1;
                        if(t.destinationState&&ids.TryGetValue(t.destinationState,out var id))to=id;
                        else if(t.destinationStateMachine&&map.TryGetValue(t.destinationStateMachine,out var m))to=m;
                        if(to<0||to>=nodes.Count||t.isExit)
                        {Warn("PS136","An exit or unresolved transition is skipped. Use a direct destination state.");continue;}
                        if(t.interruptionSource!=TransitionInterruptionSource.None)
                            Warn("PS136","Transition interruption priority is simplified. An active blend runs to completion.");
                        var conditions=new JArray();
                        foreach(var guard in t.conditions)
                            conditions.Add(new JArray(guard.parameter,guard.mode.ToString(),guard.threshold));
                        result.Add(new JObject{{"to",to},{"self",t.canTransitionToSelf},{"conditions",conditions},
                            {"exit",t.hasExitTime?t.exitTime:-1f},{"fixed",t.hasFixedDuration},{"duration",t.duration},{"offset",t.offset}});
                    }
                    return result;
                }
                var states=new JArray();
                foreach(var item in nodes){
                    var state=item.state;
                    if(state.behaviours.Length>0)Warn("PS136","StateMachineBehaviours are not compiled. Use animation events.");
                    if(state.mirror||state.iKOnFeet)Warn("PS136","Humanoid mirror and foot IK flags are ignored.");
                    var stateData=new JObject{
                        {"name",state.name},{"full",item.prefix+state.name},{"tag",state.tag},
                        {"speed",state.speed},{"cycle",state.cycleOffset},{"write",state.writeDefaultValues},
                        {"motion",MotionData(state.motion,0)},{"transitions",Transitions(state.transitions)}
                    };
                    if(state.speedParameterActive)stateData["speedParam"]=state.speedParameter;
                    if(state.timeParameterActive)stateData["timeParam"]=state.timeParameter;
                    if(state.cycleOffsetParameterActive)stateData["cycleParam"]=state.cycleOffsetParameter;
                    states.Add(stateData);
                }
                var result=new JObject{{"name",layer.name},{"states",states},{"initial",machine&&map.ContainsKey(machine)?map[machine]:0},
                    {"weight",index==0?1:layer.defaultWeight},{"additive",layer.blendingMode==AnimatorLayerBlendingMode.Additive},
                    {"any",Transitions(any.ToArray())}};
                if(layer.avatarMask){
                    var excluded=new JArray();
                    var mask=layer.avatarMask;
                    for(int i=0;i<mask.transformCount;i++)if(!mask.GetTransformActive(i))
                    {
                        string p=mask.GetTransformPath(i);
                        var t=string.IsNullOrEmpty(p)?target.transform:target.transform.Find(p);
                        if(t&&scene.Id(t)!=0)excluded.Add(scene.Id(t));
                    }
                    result["excluded"]=excluded;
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
                    children.Add(new JObject{{"motion",MotionData(child.motion,depth+1)},{"speed",child.timeScale},
                        {"offset",child.cycleOffset},{"threshold",child.threshold},{"point",V(child.position)},{"direct",child.directBlendParameter}});
                }
                if(tree.blendType!=BlendTreeType.Simple1D&&tree.blendType!=BlendTreeType.Direct)
                    Warn("PS137","2D blend trees use normalized distance weights. Compare diagonal poses in preview.");
                return new JObject{{"type",tree.blendType.ToString()},{"x",tree.blendParameter},{"y",tree.blendParameterY},{"children",children}};
            }

            internal JObject LegacyData(Animation legacy)
            {
                var states=new JArray();
                int first=0;
                foreach(AnimationState item in legacy)
                {
                    if(!item.clip)continue;
                    if(legacy.clip==item.clip)first=states.Count;
                    states.Add(new JObject{{"name",item.name},{"full",item.name},{"speed",item.speed},
                        {"motion",Clip(item.clip)},{"transitions",new JArray()},{"write",true},
                        {"loop",item.wrapMode==WrapMode.Loop||item.clip.isLooping},
                        {"wrap",(int)(item.wrapMode!=WrapMode.Default?item.wrapMode:item.clip.wrapMode)}});
                }
                var layer=new JObject{{"name","Legacy"},{"states",states},{"initial",first},{"weight",1},{"any",new JArray()}};
                return new JObject{{"legacy",true},{"name",legacy.name},{"parameters",new JArray()},{"layers",new JArray(layer)},{"clips",clips},
                    {"enabled",legacy.enabled},{"wrap",(int)legacy.wrapMode},{"speed",1},{"mode","Normal"},{"play",legacy.playAutomatically&&legacy.clip}};
            }

            int Clip(AnimationClip source)
            {
                var clip=overrides.TryGetValue(source,out var substitute)?substitute:source;
                if(indices.TryGetValue(clip,out int previous))return previous;
                int index=clips.Count;
                indices.Add(clip,index);
                var tracks=new JArray();
                var events=new JArray();
                int steps=Mathf.Clamp(Mathf.CeilToInt(clip.length*Mathf.Clamp(clip.frameRate,30,60)),1,7200);
                int omitted=0;
                string example="";
                Transform Node(EditorCurveBinding channel)=>string.IsNullOrEmpty(channel.path)?target.transform:target.transform.Find(channel.path);
                foreach(var channel in AnimationUtility.GetCurveBindings(clip))
                {
                    var t=Node(channel);
                    string p=channel.propertyName,key=null;
                    if(channel.type==typeof(Transform))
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
                        if(p.StartsWith("blendShape.",StringComparison.Ordinal)&&t&&
                            t.TryGetComponent<SkinnedMeshRenderer>(out var skinned)&&skinned.sharedMesh){
                            var blend=skinned.sharedMesh.GetBlendShapeIndex(p.Substring(11));
                            if(blend>=0)key="blend:"+blend;
                        }
                        if(p=="m_FlipX"||p=="m_FlipY")key=p=="m_FlipX"?"flipX":"flipY";
                        if(p.StartsWith("m_Color.")||p.StartsWith("material._Color.")||p.StartsWith("material._BaseColor."))key="color."+p.Last();
                    }
                    if(channel.type==typeof(UnityEngine.UI.Image)&&p=="m_FillAmount")key="imageFill";
                    if(typeof(Renderer).IsAssignableFrom(channel.type)&&p.StartsWith("material._",StringComparison.Ordinal)){
                        var property=p.Substring(9);
                        if(property.StartsWith("_EmissionColor.",StringComparison.Ordinal))key="tint:_EmissionColor."+property.Last();
                        if(property=="_Metallic"||property=="_Smoothness"||property=="_Glossiness"||
                            property=="_GlossMapScale"||property=="_Cutoff"||property=="_BumpScale"||
                            property=="_OcclusionStrength")key="scalar:"+property;
                    }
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
                    if(channel.type.FullName=="Unity.Cinemachine.CinemachineCamera"){
                        if(p=="Lens.OrthographicSize")key="cineSize";
                        if(p=="Lens.FieldOfView")key="cineFov";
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
                    if(key==null||!t||scene.Id(t)==0){omitted++;example=p;continue;}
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
                    else if(key=="order"||key=="groupOrder"||key=="groupRoot"||key=="groupEnabled"||key=="ikFlip"||key=="planarEnabled"||key=="lampEnabled"||key=="visible"||key=="flipX"||key=="flipY"||key=="active"||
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
                    var item=new JObject{{"id",scene.Id(t)},{"key",key},{"values",values}};
                    if(times.Count>0)item["times"]=times;
                    if(tangents.Count>0)item["tangents"]=tangents;
                    tracks.Add(item);
                }
                foreach(var binding in AnimationUtility.GetObjectReferenceCurveBindings(clip))
                {
                    var t=Node(binding);
                    bool image=binding.type==typeof(UnityEngine.UI.Image);
                    if((binding.type!=typeof(SpriteRenderer)&&!image)||binding.propertyName!="m_Sprite"||!t||scene.Id(t)==0)
                    {omitted++;example=binding.propertyName;continue;}
                    var times=new JArray();var values=new JArray();
                    foreach(var key in AnimationUtility.GetObjectReferenceCurve(clip,binding))
                    {times.Add(key.time);values.Add(scene.assets.SpriteId(key.value as Sprite));}
                    if(times.Count>0)tracks.Add(new JObject{{"id",scene.Id(t)},{"key",image?"imageSprite":"sprite"},{"times",times},{"values",values}});
                }
                if(omitted>0)Warn("PS118",clip.name+": skipped "+omitted+" unbound or unsupported channels, including "+example+".");
                if(scene.Standalone)foreach(var signal in AnimationUtility.GetAnimationEvents(clip))
                {
                    bool handled=false;
                    foreach(var script in target.GetComponents<MonoBehaviour>())
                    {
                        if(!script)continue;
                        var type=script.GetType();
                        var flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
                        var methods=type.GetMethods(flags).Where(m=>m.Name==signal.functionName&&!m.IsGenericMethod&&m.GetParameters().Length<=1&&
                            m.DeclaringType!=typeof(MonoBehaviour)&&m.DeclaringType!=typeof(UnityEngine.Object)).ToArray();
                        if(methods.Length!=1)continue;
                        var callback=methods[0];
                        var args=new JArray();
                        if(callback.GetParameters().Length==1)
                        {
                            Type arg=callback.GetParameters()[0].ParameterType;
                            if(arg==typeof(float))args.Add(signal.floatParameter);
                            else if(arg==typeof(string))args.Add(signal.stringParameter);
                            else if(arg==typeof(int)||arg.IsEnum)args.Add(signal.intParameter);
                            else continue;
                        }
                        events.Add(new JObject{{"time",signal.time},{"method",scene.scripts.RegisterCallback(callback)},
                            {"type",TypeKey(type)},{"args",args}});
                        handled=true;
                    }
                    if(!handled&&signal.messageOptions==SendMessageOptions.RequireReceiver)
                        Warn("PS138","No portable receiver for "+clip.name+"."+signal.functionName+". Use zero arguments or one float, int or string.");
                }
                if(tracks.Count==0&&events.Count==0)
                    Warn("PS139",clip.name+" has no exported tracks or events. This state keeps time without applying a pose.");
                clips.Add(new JObject{{"name",clip.name},{"time",clip.length},{"loop",clip.isLooping},{"tracks",tracks},{"events",events}});
                return index;
            }
        }
    }
}
