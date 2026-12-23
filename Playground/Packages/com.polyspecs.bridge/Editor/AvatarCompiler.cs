using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesAvatars {get;private set;}
        internal bool UsesPoseHandler {get;private set;}
        internal bool UsesHumanTraits {get;private set;}
        internal bool ReadsDescription {get;private set;}

        void AvatarCall(Type t,string name)
        {
            if(t==typeof(Animator)&&name=="get_avatar"||t==typeof(Avatar)||t==typeof(HumanTrait)||
                t==typeof(HumanDescription)||t==typeof(HumanLimit)||t==typeof(HumanBone)||t==typeof(SkeletonBone)||
                t==typeof(HumanPoseHandler)||t==typeof(HumanPose)){
                UsesAvatars=true;
                if(t==typeof(HumanPoseHandler)){
                    UsesPoseHandler=UsesHumanMotion=UsesAnimator=true;
                    if(name.EndsWith("AvatarPose",StringComparison.Ordinal))UsesBuffers=true;
                }
                if(t==typeof(HumanPose))UsesSpans=true;
                if(t==typeof(HumanTrait))UsesHumanTraits=true;
                if(t==typeof(Avatar)&&name=="get_humanDescription")ReadsDescription=true;
            }
        }
    }

    internal sealed partial class SceneCompiler
    {
        readonly List<Avatar> avatars=new List<Avatar>();
        bool referencesAvatar;
        int AvatarId(Avatar avatar)
        {
            int index=avatars.IndexOf(avatar);
            if(index<0){index=avatars.Count;avatars.Add(avatar);}
            return index;
        }
        JObject AvatarReference(Avatar avatar)
        {
            referencesAvatar=true;
            return new JObject{{"$avatar",AvatarId(avatar)}};
        }
        static JObject Description(HumanDescription desc)
        {
            return new JObject{
                {"upperArmTwist",desc.upperArmTwist},{"lowerArmTwist",desc.lowerArmTwist},
                {"upperLegTwist",desc.upperLegTwist},{"lowerLegTwist",desc.lowerLegTwist},
                {"armStretch",desc.armStretch},{"legStretch",desc.legStretch},
                {"feetSpacing",desc.feetSpacing},{"hasTranslationDoF",desc.hasTranslationDoF},
                {"human",new JArray((desc.human??Array.Empty<HumanBone>()).Select(b=>new JObject{
                    {"boneName",b.boneName},{"humanName",b.humanName},
                    {"limit",new JObject{{"useDefaultValues",b.limit.useDefaultValues},{"min",V(b.limit.min)},
                        {"max",V(b.limit.max)},{"center",V(b.limit.center)},{"axisLength",b.limit.axisLength}}}}))},
                {"skeleton",new JArray((desc.skeleton??Array.Empty<SkeletonBone>()).Select(b=>new JObject{
                    {"name",b.name},{"position",V(b.position)},{"rotation",V(b.rotation)},{"scale",V(b.scale)}}))}
            };
        }
        void ExportAvatars()
        {
            if(!scripts.UsesAvatars&&!referencesAvatar)return;
            var list=new JArray();
            data["avatars"]=list;
            foreach(var avatar in avatars){
                var item=new JObject{{"name",avatar.name},{"valid",avatar.isValid},{"human",avatar.isHuman}};
                int index=humanRigs.FindIndex(r=>r.avatar==avatar);
                if(index>=0)item["rig"]=index;
                if(scripts.ReadsDescription&&avatar.isValid&&avatar.isHuman)item["description"]=Description(avatar.humanDescription);
                if(scripts.UsesPoseHandler&&avatar.isHuman&&index<0)
                    report.Warn("PS331",avatar.name,"HumanPoseHandler needs a matching Humanoid Animator in the exported scene or prefab.");
                list.Add(item);
            }
            if(scripts.UsesPoseHandler&&humanRigs.Count>0)
                report.Warn("PS331",report.scene,"Muscle conversion uses a calibration of the exported Avatar. Check joint limits, twist, omitted bones and edited poses against Unity.");
            if(scripts.UsesStreamMuscles){
                var handles=new UnityEngine.Animations.MuscleHandle[UnityEngine.Animations.MuscleHandle.muscleHandleCount];
                UnityEngine.Animations.MuscleHandle.GetMuscleHandles(handles);
                data["streamMuscles"]=new JArray(handles.Select(handle=>new JArray((int)handle.humanPartDof,handle.dof,handle.name)));
            }
            if(!scripts.UsesHumanTraits)return;
            var bones=Enumerable.Range(0,HumanTrait.BoneCount);
            var muscles=Enumerable.Range(0,HumanTrait.MuscleCount);
            data["humanTraits"]=new JObject{
                {"BoneName",new JArray(HumanTrait.BoneName)},{"MuscleName",new JArray(HumanTrait.MuscleName)},
                {"RequiredBoneCount",HumanTrait.RequiredBoneCount},
                {"RequiredBone",new JArray(bones.Select(i=>HumanTrait.RequiredBone(i)))},
                {"GetParentBone",new JArray(bones.Select(i=>HumanTrait.GetParentBone(i)))},
                {"GetBoneDefaultHierarchyMass",new JArray(bones.Select(i=>HumanTrait.GetBoneDefaultHierarchyMass(i)))},
                {"MuscleFromBone",new JArray(bones.Select(i=>new JArray(Enumerable.Range(0,3).Select(j=>HumanTrait.MuscleFromBone(i,j)))))},
                {"BoneFromMuscle",new JArray(muscles.Select(i=>HumanTrait.BoneFromMuscle(i)))},
                {"GetMuscleDefaultMax",new JArray(muscles.Select(i=>HumanTrait.GetMuscleDefaultMax(i)))},
                {"GetMuscleDefaultMin",new JArray(muscles.Select(i=>HumanTrait.GetMuscleDefaultMin(i)))}
            };
        }
    }
}
