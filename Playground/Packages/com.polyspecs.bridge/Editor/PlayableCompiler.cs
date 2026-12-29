using System;
using System.Collections.Generic;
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
        internal bool SamplesClips { get; private set; }
        internal Action CapturePlayableClips;
        internal bool UsesOverrides { get; private set; }
        internal void RequireControllers()
        {
            UsesOverrides=UsesClipPlayables=UsesAnimator=true;
        }

        internal bool UsesAnimatedProperties { get; private set; }

        internal void RequireAnimatedProperties()
        {
            UsesPlayables=UsesClipPlayables=UsesAnimator=UsesCurves=UsesAnimatedProperties=true;
        }

        // Animation bindings can arrive before or after their script types.
        // Match against serialized fields on the concrete graph instance.
        // The PlayableAsset that stores the template can have a different type.
        readonly Dictionary<Type,JObject> playableFields=new Dictionary<Type,JObject>();
        readonly HashSet<string> playablePaths=new HashSet<string>(StringComparer.Ordinal);

        internal void RegisterAnimatedProperty(string path)
        {
            if(!playablePaths.Add(path))return;
            foreach(var pair in playableFields)BindParameter(pair.Key,pair.Value,path);
        }

        static void BindParameter(Type type,JObject calls,string path)
        {
            var kind=AnimationFieldKind(type,path);
            if(kind==null)return;
            if(calls["$parameters"]==null)calls["$parameters"]=new JObject();
            calls["$parameters"][path]=kind;
        }

        internal static string AnimationFieldKind(Type type,string path)
        {
            if(string.IsNullOrEmpty(path))return null;
            var names=path.Split('.');
            var current=type;
            foreach(var name in names){
                if(name.Length==0||name[0]=='$'||name=="__proto__")return null;
                FieldInfo field=null;
                for(var owner=current;owner!=null&&owner!=typeof(UnityEngine.MonoBehaviour);owner=owner.BaseType){
                    field=owner.GetField(name,BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.DeclaredOnly);
                    if(field!=null)break;
                }
                if(field==null||field.IsInitOnly||field.IsLiteral||field.IsDefined(typeof(NonSerializedAttribute))||
                    (!field.IsPublic&&!field.IsDefined(typeof(UnityEngine.SerializeField)))||
                    typeof(UnityEngine.Object).IsAssignableFrom(field.FieldType))return null;
                current=field.FieldType;
                if(current.IsArray||current.IsGenericType&&current.GetGenericTypeDefinition()==typeof(List<>))return null;
            }
            return current==typeof(float)?"f":current==typeof(bool)?"b":current==typeof(int)||current.IsEnum?"i":null;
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
            playableFields[type]=calls;
            foreach(var path in playablePaths)BindParameter(type,calls,path);
            foreach(var m in type.GetMethods(Instance).OrderBy(m=>m.MetadataToken)){
                if(m.DeclaringType==typeof(PlayableBehaviour)||m.GetBaseDefinition().DeclaringType!=typeof(PlayableBehaviour))continue;
                calls[m.Name]=Id(m);
            }
            return key;
        }

        internal bool UsesAnimationJobs { get; private set; }
        internal bool UsesStreamMuscles { get; private set; }

        static bool StreamType(string type) => type is
            "Animations.AnimatorJobExtensions" or "Animations.AnimationScriptPlayable" or "Animations.IAnimationJobPlayable" or
            "Animations.AnimationStream" or "Animations.TransformStreamHandle" or "Animations.TransformSceneHandle" or
            "Animations.PropertyStreamHandle" or "Animations.PropertySceneHandle" or "Animations.AnimationSceneHandleUtility" or
            "Animations.AnimationStreamHandleUtility" or "Animations.AnimationHumanStream" or "Animations.MuscleHandle";

        // A struct job enters the graph by value. Keep its exact closed
        // interface targets, including explicit interface implementations.
        string RegisterAnimationJob(MethodBase method,string type)
        {
            UsesAnimationJobs=UsesAnimator=UsesClipPlayables=UsesPlayables=UsesValues=UsesJobs=UsesBuffers=true;
            if(type is "Animations.AnimationHumanStream" or "Animations.MuscleHandle" || method.Name=="AsHuman")
                UsesHumanMotion=UsesHumanoidIK=true;
            if(type=="Animations.AnimationHumanStream"){
                if(method.Name is "SolveIK" or "get_bodyPosition" or "get_bodyLocalPosition")
                    UsesPoseHandler=UsesAvatars=true;
                if(method.Name is "SetGoalPosition" or "SetGoalLocalPosition" or "SetGoalWeightPosition" or "SetHintWeightPosition")
                    SetsLimbTargets=true;
            }
            if(type=="Animations.AnimationStream"||method.Name=="ProcessRootMotion")UsesHumanMotion=true;
            if(type=="Animations.MuscleHandle"||method.Name=="GetMuscle"||method.Name=="SetMuscle"||method.Name=="ResetToStancePose")
                UsesStreamMuscles=UsesHumanTraits=UsesPoseHandler=UsesAvatars=true;
            if(type=="Animations.AnimationHumanStream"&&method.Name.StartsWith("SetLookAt",StringComparison.Ordinal))UsesGaze=true;
            if(method.Name.Contains("EntityId"))UsesResourceIndex=UsesFiles=true;
            if(!method.IsGenericMethod)return null;
            var contract=typeof(UnityEngine.Animations.IAnimationJob);
            Type job=method.GetGenericArguments()[0];
            if(!job.IsValueType||job.ContainsGenericParameters||!contract.IsAssignableFrom(job)||!Compiles(job))
                throw new NotSupportedException("Use a concrete animation job struct from a compiled player assembly.");
            var key=TypeKey(job);
            if(method.Name!="Create")return key;
            if(types["$animationJobs"]==null)types["$animationJobs"]=new JObject();
            if(types["$animationJobs"][key]!=null)return key;
            var methods=new JObject();
            var map=job.GetInterfaceMap(contract);
            for(int i=0;i<map.TargetMethods.Length;i++)
                methods[map.InterfaceMethods[i].Name]=Id(map.TargetMethods[i]);
            types["$animationJobs"][key]=methods;
            Observe(job);
            return key;
        }

        string PlayableCall(MethodBase method,string type,string name)
        {
            if(StreamType(type))return RegisterAnimationJob(method,type);
            if(type=="Playables.PlayableDirector"||type=="Playables.PlayableAsset"||type=="Playables.PlayableBinding"||
               type.StartsWith("Timeline.",StringComparison.Ordinal)||type=="IExposedPropertyTable"||type=="ExposedReference`1")
                RequireDirector();
            if(type=="Animation"||type=="AnimationState")RequireLegacyAnimation();
            if(type=="Animation"&&(name.Contains("cullingType")||name.Contains("animateOnlyIfVisible")))UsesAnimatorVisibility=true;
            if(type=="AnimationClip"&&(name==".ctor"||name=="ClearCurves"||name=="EnsureQuaternionContinuity"||
               name=="SetCurve"||name=="set_legacy"||name=="set_frameRate"||name=="set_wrapMode"||
               name=="set_events"||name=="AddEvent"||name=="set_localBounds"||name=="get_localBounds"))RequireClipEdits();
            if(type=="Motion"||type=="AnimationClip"&&name.StartsWith("get_has",StringComparison.Ordinal))RequireControllers();
            if(type=="AnimatorControllerParameter")UsesValueContracts=true;
            if(type=="Playables.AnimationPlayableUtilities"||type=="Animator"&&name=="get_playableGraph")
            {
                RequireControllers();
                UsesPlayables=UsesPlayableFootIK=true;
            }
            if(type=="AnimationEventInfo"||type=="AnimationEvent"||type=="AnimationClip"&&(name=="get_events"||name=="set_events"||name=="AddEvent")){
                UsesAnimationEvents=UsesAnimator=true;
                if(type=="AnimationClip")RequireControllers();
            }
            if(type is "Audio.AudioClipPlayable" or "Audio.AudioMixerPlayable" or "Audio.AudioPlayableBinding" or "Audio.AudioPlayableOutput" or
                "Timeline.AudioPlayableAsset" or "Timeline.AudioTrack")RequireAudioPlayables();
            if(type=="Animations.AnimationPlayableExtensions"&&name=="SetAnimatedProperties")RequireAnimatedProperties();
            if(type=="Animations.AnimationClipPlayable")UsesPlayableFootIK=true;
            if(type=="AnimationClip"&&name=="SampleAnimation")SamplesClips=true;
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
