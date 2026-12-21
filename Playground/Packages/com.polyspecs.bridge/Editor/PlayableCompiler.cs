using System;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine.Playables;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesPlayables { get; private set; }
        internal bool UsesAudioPlayables { get; private set; }
        internal void RequireAudioPlayables()
        {
            UsesAudioPlayables=UsesPlayables=UsesVoices=true;
        }
        internal bool UsesDirectors { get; private set; }

        internal void RequireDirector(bool motion=false)
        {
            UsesPlayables=UsesDirectors=true;
            if(motion)UsesPlayableFootIK=true;
            if(motion)UsesClipPlayables=UsesAnimator=true;
        }
        internal bool UsesClipPlayables { get; private set; }
        internal bool UsesClipEdits { get; private set; }
        internal bool UsesLegacyAnimation { get; private set; }
        internal void RequireLegacyAnimation()
        {
            UsesLegacyAnimation=true;
            RequireClipEdits();
        }
        internal void RequireClipEdits()
        {
            UsesClipEdits=UsesCurves=UsesAnimationEvents=true;
            RequireControllers();
        }
        internal bool UsesPlayableFootIK { get; private set; }
        internal Action CapturePlayableClips;
        internal bool UsesOverrides { get; private set; }
        internal void RequireControllers()
        {
            UsesOverrides=UsesClipPlayables=UsesAnimator=true;
        }

        internal static bool IsGraphValue(Type type)
        {
            if(!type.IsValueType) return false;
            return type == typeof(PlayableGraph) || type == typeof(PlayableHandle) ||
                type == typeof(PlayableOutputHandle) || type == typeof(FrameData) ||
                typeof(IPlayable).IsAssignableFrom(type) || typeof(IPlayableOutput).IsAssignableFrom(type);
        }

        // A graph can instantiate a behaviour without a direct call to new T().
        // Make its constructor and virtual callbacks roots only for that T.
        string BehaviourType(Type type)
        {
            var key=TypeKey(type);
            if(type==typeof(PlayableBehaviour))return key;
            if(!typeof(PlayableBehaviour).IsAssignableFrom(type)||type.IsAbstract||type.ContainsGenericParameters)
                throw new NotSupportedException("Use a concrete PlayableBehaviour with a default constructor.");
            if(types["$playables"]==null)types["$playables"]=new JObject();
            if(types["$playables"][key]!=null)return key;
            if(!scripts.Contains(type.Assembly)&&type.Assembly.GetName().Name.StartsWith("UnityEngine.",StringComparison.Ordinal))
                throw new NotSupportedException("An engine PlayableBehaviour requires a supported adapter.");
            var ctor=type.GetConstructor(Instance,null,Type.EmptyTypes,null);
            if(ctor==null)throw new NotSupportedException("A PlayableBehaviour requires a default constructor.");
            scripts.Add(type.Assembly);
            Observe(type);
            var calls=new JObject{{"$init",Id(ctor)}};
            types["$playables"][key]=calls;
            foreach(var m in type.GetMethods(Instance).OrderBy(m=>m.MetadataToken)){
                if(m.DeclaringType==typeof(PlayableBehaviour)||m.GetBaseDefinition().DeclaringType!=typeof(PlayableBehaviour))continue;
                calls[m.Name]=Id(m);
            }
            return key;
        }

        string PlayableCall(MethodBase method,string type,string name)
        {
            if(type=="Playables.PlayableDirector"||type=="Playables.PlayableAsset"||type=="Playables.PlayableBinding"||
               type.StartsWith("Timeline.",StringComparison.Ordinal)||type=="IExposedPropertyTable"||type=="ExposedReference`1")
                RequireDirector();
            if(type=="Animation"||type=="AnimationState")RequireLegacyAnimation();
            if(type=="Animation"&&(name.Contains("cullingType")||name.Contains("animateOnlyIfVisible")))UsesAnimatorVisibility=true;
            if(type=="AnimationClip"&&(name==".ctor"||name=="ClearCurves"||name=="EnsureQuaternionContinuity"||
               name=="SetCurve"||name=="set_legacy"||name=="set_frameRate"||name=="set_wrapMode"||
               name=="set_events"||name=="AddEvent"||name=="set_localBounds"||name=="get_localBounds"))RequireClipEdits();
            if(type=="Motion"||type=="AnimationClip"&&name.StartsWith("get_has",StringComparison.Ordinal))RequireControllers();
            if(type=="AnimationEvent"||type=="AnimationClip"&&(name=="get_events"||name=="set_events"||name=="AddEvent")){
                UsesAnimationEvents=UsesAnimator=true;
                if(type=="AnimationClip")RequireControllers();
            }
            if(type is "Audio.AudioClipPlayable" or "Audio.AudioMixerPlayable" or "Audio.AudioPlayableBinding" or "Audio.AudioPlayableOutput" or
                "Timeline.AudioPlayableAsset" or "Timeline.AudioTrack")RequireAudioPlayables();
            if(type=="Animations.AnimationClipPlayable")UsesPlayableFootIK=true;
            if(type=="Animations.AnimationClipPlayable"&&name=="SetApplyPlayableIK")
                report.Warn("PS175",method.ToString(),"Foot IK is sampled during export. Standalone animation does not evaluate custom playable IK goals.");
            if(type=="AnimationClip"&&name=="SampleAnimation"&&method.IsStatic)
                throw new NotSupportedException("Call SampleAnimation on an AnimationClip instance.");
            if(type=="Playables.PlayableDirector"&&name=="Play"&&method.GetParameters().FirstOrDefault()?.ParameterType.Name=="FrameRate")
                throw new NotSupportedException("Use a playable asset and a director update mode, or manual evaluation.");
            if(type=="AnimatorOverrideController"||type=="Animator"&&name=="set_runtimeAnimatorController"||
               type=="Animations.AnimatorControllerPlayable"||type=="Animator"&&name.Contains("AnimatorClipInfo"))RequireControllers();
            if(type=="AnimationClip"&&name=="SampleAnimation"||type=="AvatarMask")UsesClipPlayables=UsesAnimator=true;
            if(type=="AnimationClip"&&(name=="get_frameRate"||name=="get_empty"||name=="get_legacy"||name=="get_wrapMode"))
                RequireControllers();
            if(type.StartsWith("Playables.",StringComparison.Ordinal)||
               type.StartsWith("Animations.",StringComparison.Ordinal)&&type.EndsWith("Playable",StringComparison.Ordinal)||
               type=="Animations.AnimationPlayableOutput")
            {
                UsesPlayables=true;
                if(type.StartsWith("Animations.",StringComparison.Ordinal))UsesClipPlayables=UsesAnimator=true;
                if(type=="Playables.ScriptPlayable`1")
                    return BehaviourType(method.DeclaringType.GetGenericArguments()[0]);
            }
            return null;
        }
    }
}
