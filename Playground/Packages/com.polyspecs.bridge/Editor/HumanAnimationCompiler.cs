using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Ask Mecanim for the pose on each destination Avatar. A preview rig
        // contains transforms, an Animator and a body-pose reader. No user code is
        // instantiated, no event can fire, and no temporary asset is imported.
        readonly List<Animator> humanRigs=new List<Animator>();
        readonly Dictionary<GameObject,int> humanTargets=new Dictionary<GameObject,int>();
        readonly List<HumanMotion> humanMotions=new List<HumanMotion>();
        readonly Dictionary<AnimationClip,int> humanIndices=new Dictionary<AnimationClip,int>();
        sealed class HumanMotion
        {
            public AnimationClip clip;
            public readonly Dictionary<int,SortedSet<int>> variants=new Dictionary<int,SortedSet<int>>();
        }

        void BindAvatar(Animator animator,JObject config,string path)
        {
            var avatar=animator.avatar;
            if(avatar)config["avatarRef"]=AvatarId(avatar);
            if(!animator.hasTransformHierarchy)config["optimized"]=true;
            if(animator.hasRootMotion)config["hasRootMotion"]=true;
            var source=RigSource(animator,config);
            if(!avatar||!avatar.isHuman){
                if(avatar&&avatar.isValid&&source.hasTransformHierarchy)genericRigs.TryAdd(AvatarId(avatar),source);
                if(animator.applyRootMotion){
                    config["rootMotion"]=true;
                    data["genericMotion"]=true;
                }
                return;
            }
            if(!avatar.isValid||!source.hasTransformHierarchy){
                report.Warn("PS134",path,"Humanoid animation needs a valid Avatar with accessible transforms. Disable Optimize Game Objects on this model.");
                return;
            }
            int index=humanRigs.FindIndex(a=>a.avatar==avatar);
            if(index<0){index=humanRigs.Count;humanRigs.Add(source);}
            humanTargets[animator.gameObject]=index;
            config["humanRig"]=index;
            config["rootMotion"]=animator.applyRootMotion;
            config["feet"]=new JArray(animator.leftFeetBottomHeight,animator.rightFeetBottomHeight);
            config["feetPivotActive"]=animator.feetPivotActive;
        }

        int RequestHumanClip(AnimationClip clip,GameObject target,int flags)
        {
            if(!humanIndices.TryGetValue(clip,out int index)){
                index=humanMotions.Count;humanIndices.Add(clip,index);
                humanMotions.Add(new HumanMotion{clip=clip});
            }
            int rig=-1;
            if(target&&!humanTargets.TryGetValue(target,out rig)){
                report.Warn("PS134",PathOf(target.transform),clip.name+" needs a Humanoid Avatar on its Animator.");
                return index;
            }
            var variants=humanMotions[index].variants;
            if(!variants.TryGetValue(rig,out var modes))variants.Add(rig,modes=new SortedSet<int>());
            modes.Add(flags&3);
            if((flags&4)!=0)modes.Add((flags&3)^2);
            return index;
        }

        void BakeHumanoids()
        {
            if(humanRigs.Count==0&&humanMotions.Count==0&&!scripts.UsesHumanMotion)return;
            var rigs=new JArray();
            var clips=new JArray(humanMotions.Select(_=>new JObject()));
            data["humanoid"]=new JObject{{"rigs",rigs},{"clips",clips}};
            if(humanRigs.Count==0&&humanMotions.Count>0)
                report.Warn("PS134",humanMotions[0].clip.name,"Humanoid clip references need a destination Avatar in the exported hierarchy.");
            if(scripts.UsesMotionTargets){
                data["motionTargets"]=true;
                report.Warn("PS516",report.scene,"Target matching uses base-layer root motion. Prediction follows the current blend weights. Check moving blends, transition cuts and constrained feet against the player.");
            }
            if(scripts.UsesHumanoidIK){
                data["humanoidIK"]=true;
                if(scripts.UsesGaze)data["gaze"]=true;
                if(humanRigs.Count>0)report.Warn("PS328",report.scene,"Interactive Humanoid IK uses geometric limb and gaze solvers. Check joint limits and contact poses against your Avatar.");
            }
            for(int i=0;i<humanRigs.Count;i++){
                var src=humanRigs[i];
                try{
                    using var copy=new PreviewHuman(src);
                    // Keep single-clip and Timeline-only rigs on the baked path.
                    bool mixing=humanMotions.Sum(m=>m.variants.TryGetValue(i,out var v)?v.Count:0)>1;
                    if(mixing){
                        referencesAvatar=true;
                        data["humanoidIK"]=true;
                    }
                    var description=copy.Describe(scripts.UsesHumanoidIK,mixing);
                    if(scripts.UsesAnimationJobs&&scripts.UsesHumanoidIK)description["goalFrames"]=copy.GoalFrames();
                    if(scripts.UsesPoseHandler||mixing)description["muscles"]=copy.Calibrate();
                    else if(scripts.UsesHumanoidIK)description["neutral"]=copy.LimbFrames();
                    rigs.Add(description);
                    for(int j=0;j<humanMotions.Count;j++){
                        var job=humanMotions[j];
                        var modes=new SortedSet<int>();
                        if(job.variants.TryGetValue(i,out var direct))modes.UnionWith(direct);
                        if(job.variants.TryGetValue(-1,out var shared)){
                            // ExportPlayableClips requests mode 0 for every
                            // library entry. An authored Timeline placement
                            // supplies its own flags. Keep the unbound mode
                            // when a script can also sample or replace it.
                            bool placed=timelineFeet.TryGetValue(job.clip,out var authored);
                            if(placed)modes.UnionWith(authored);
                            if(!placed||scripts.UsesPlayableFootIK||scripts.UsesOverrides||scripts.SamplesClips)
                                modes.UnionWith(shared);
                            if(scripts.UsesPlayableFootIK)modes.Add(1);
                            // Runtime overrides can replace a clip in a state
                            // that has different mirror or foot settings.
                            if(scripts.UsesOverrides)foreach(var other in humanMotions)
                                if(other.variants.TryGetValue(i,out var flags))modes.UnionWith(flags);
                        }
                        if(modes.Count==0)continue;
                        var tracks=new JObject();
                        if(modes.Any(flags=>(flags&1)!=0))data["groundFeet"]=true;
                        foreach(int flags in modes)
                            tracks[flags.ToString()]=copy.Bake(job.clip,flags,scripts.UsesFootPivot,scripts.SetsLimbTargets,
                                scripts.UsesDirectors||scripts.UsesAnimationJobs||scripts.UsesFootPivot||scripts.SeeksMotion||scripts.UsesMotionTargets,
                                mixing&&(direct!=null||scripts.UsesOverrides),scripts.UsesMotionTargets);
                        clips[j][i.ToString()]=tracks;
                    }
                }catch(Exception ex){
                    report.Error("PS134",PathOf(src.transform),"Could not sample Humanoid Avatar "+src.avatar.name+". "+ex.Message);
                    if(rigs.Count<=i)rigs.Add(new JObject());
                }
            }
        }

        static readonly HashSet<string> MuscleNames=new HashSet<string>(HumanTrait.MuscleName);
        static bool MuscleChannel(string name)
        {
            if(MuscleNames.Contains(name)||name.StartsWith("LeftHand.",StringComparison.Ordinal)||
               name.StartsWith("RightHand.",StringComparison.Ordinal))return true;
            int dot=name.LastIndexOf('.');
            if(dot<=0)return false;
            switch(name.Substring(0,dot)){
                case "MotionT":case "MotionQ":case "RootT":case "RootQ":
                case "LeftFootT":case "LeftFootQ":case "RightFootT":case "RightFootQ":
                case "LeftHandT":case "LeftHandQ":case "RightHandT":case "RightHandQ":return true;
                default:return false;
            }
        }

        sealed partial class PreviewHuman:IDisposable
        {
            readonly Scene preview;
            readonly Animator input;
            readonly Animator player;
            readonly HumanBodyReader target;
            readonly GameObject root;
            readonly List<Transform> bones=new List<Transform>();
            readonly List<Vector3> positions=new List<Vector3>();
            readonly List<Quaternion> rotations=new List<Quaternion>();
            readonly JArray paths=new JArray();
            readonly JArray links=new JArray();

            public PreviewHuman(Animator source)
            {
                input=source;
                preview=EditorSceneManager.NewPreviewScene();
                try{
                    root=new GameObject(source.name){hideFlags=HideFlags.HideAndDontSave};
                    SceneManager.MoveGameObjectToScene(root,preview);
                    void CopyTree(Transform origin,Transform parent){
                        foreach(Transform child in origin){
                            var obj=new GameObject(child.name){hideFlags=HideFlags.HideAndDontSave};
                            SceneManager.MoveGameObjectToScene(obj,preview);
                            var copy=obj.transform;
                            copy.SetParent(parent,false);
                            copy.SetLocalPositionAndRotation(child.localPosition,child.localRotation);
                            copy.localScale=child.localScale;
                            CopyTree(child,copy);
                        }
                    }
                    CopyTree(source.transform,root.transform);
                    player=root.AddComponent<Animator>();
                    target=root.AddComponent<HumanBodyReader>();
                    player.cullingMode=AnimatorCullingMode.AlwaysAnimate;
                    player.fireEvents=false;
                    player.applyRootMotion=true;
                    player.avatar=source.avatar;
                    var used=new HashSet<Transform>();
                    var ids=new List<Transform>();
                    for(int i=0;i<(int)HumanBodyBones.LastBone;i++){
                        var bone=player.GetBoneTransform((HumanBodyBones)i);
                        ids.Add(bone);
                        for(var t=bone;t&&t!=root.transform;t=t.parent)used.Add(t);
                    }
                    if(!ids[(int)HumanBodyBones.Hips])throw new InvalidOperationException("The Hips binding is missing.");
                    foreach(var t in root.GetComponentsInChildren<Transform>(true)){
                        if(!used.Contains(t))continue;
                        var path=AnimationUtility.CalculateTransformPath(t,root.transform);
                        if(root.transform.Find(path)!=t||!source.transform.Find(path))
                            throw new InvalidOperationException("Use distinct bone paths. Check "+path+".");
                        bones.Add(t);paths.Add(path);positions.Add(t.localPosition);rotations.Add(t.localRotation);
                    }
                    foreach(var t in ids)links.Add(t?bones.IndexOf(t):-1);
                }catch{Dispose();throw;}
            }

            static int Region(int index)
            {
                if(index<0)return -1;
                string name=((HumanBodyBones)index).ToString();
                if(name.Contains("Eye")||name=="Jaw"||name=="Head"||name=="Neck")return (int)AvatarMaskBodyPart.Head;
                if(!name.StartsWith("Right",StringComparison.Ordinal)&&!name.StartsWith("Left",StringComparison.Ordinal))
                    return (int)AvatarMaskBodyPart.Body;
                int offset=name.StartsWith("Right",StringComparison.Ordinal)?1:0;
                if(name.Contains("Foot")||name.Contains("Leg")||name.Contains("Toes"))
                    return (int)AvatarMaskBodyPart.LeftLeg+offset;
                if(name.Contains("Shoulder")||name.Contains("Arm")||name.Contains("Hand"))
                    return (int)AvatarMaskBodyPart.LeftArm+offset;
                return (int)AvatarMaskBodyPart.LeftFingers+offset;
            }
            static readonly HumanBodyBones[] Ends={HumanBodyBones.LeftFoot,HumanBodyBones.RightFoot,
                HumanBodyBones.LeftHand,HumanBodyBones.RightHand};
            // AnimationHumanStream local goals use the internal HumanPose
            // axes. World goals use the public IK axes. Each hand has its
            // own basis, independent of the imported bone orientation.
            public JArray GoalFrames()
            {
                using var handler=new HumanPoseHandler(player.avatar,root.transform);
                var pose=new HumanPose();
                handler.GetHumanPose(ref pose);
                return new JArray(Enumerable.Range(0,Ends.Length).Select(i=>
                    V((Quaternion.Inverse(pose.ikGoalRotations[i])*pose.internalIkGoalRotations[i]).normalized)));
            }
            public JObject Describe(bool ik,bool mixing=false)
            {
                var byBone=links.ToObject<int[]>();
                var regions=new JArray();
                for(int i=0;i<paths.Count;i++)regions.Add(Region(Array.IndexOf(byBone,i)));
                var result=new JObject{{"name",input.avatar.name},{"scale",player.humanScale},
                    {"paths",paths},{"links",links},{"regions",regions}};
                target.readGoals=ik;
                if(ik||mixing){
                    JArray Group(params HumanBodyBones[] ids)=>new JArray(ids.Select(id=>byBone[(int)id]));
                    var human=input.avatar.humanDescription;
                    result["twist"]=new JArray(human.upperLegTwist,human.lowerLegTwist,human.upperArmTwist,human.lowerArmTwist);
                    result["stretch"]=new JArray(human.legStretch,human.armStretch);
                    result["limbs"]=new JArray(
                        Group(HumanBodyBones.LeftUpperLeg,HumanBodyBones.LeftLowerLeg,HumanBodyBones.LeftFoot),
                        Group(HumanBodyBones.RightUpperLeg,HumanBodyBones.RightLowerLeg,HumanBodyBones.RightFoot),
                        Group(HumanBodyBones.LeftUpperArm,HumanBodyBones.LeftLowerArm,HumanBodyBones.LeftHand),
                        Group(HumanBodyBones.RightUpperArm,HumanBodyBones.RightLowerArm,HumanBodyBones.RightHand));
                    var gaze=Group(HumanBodyBones.Spine,HumanBodyBones.Chest,HumanBodyBones.UpperChest,
                        HumanBodyBones.Neck,HumanBodyBones.Head,HumanBodyBones.LeftEye,HumanBodyBones.RightEye);
                    result["gaze"]=gaze;
                    result["forward"]=new JArray(gaze.ToObject<int[]>().Select(i=>
                        V(i<0?Vector3.forward:bones[i].InverseTransformDirection(root.transform.forward))));
                }
                return result;
            }

            // IK shares roll about each limb relative to the Avatar's
            // zero-muscle frame. The scene may already carry a posed rig.
            // Keep just two rotations per limb for Animator-only players.
            public JArray LimbFrames()
            {
                var pose=new HumanPose{bodyRotation=Quaternion.identity,muscles=new float[HumanTrait.MuscleCount]};
                using var handler=new HumanPoseHandler(player.avatar,root.transform);
                handler.SetHumanPose(ref pose);
                return new JArray(Ends.Select(end=>new JArray(
                    V(player.GetBoneTransform(end-4).localRotation),V(player.GetBoneTransform(end).localRotation))));
            }

            // Measure the limb's own flexion axis, including avatar twist
            // redistribution. An almost straight arm has an unstable cross
            // product and a retargeted elbow can have a substantial rest roll.
            // The marker is on the current shoulder-to-wrist ray, independent
            // of any game target. Keep just the compressed flexion axis.
            sealed class Flexion
            {
                readonly Transform upper,lower,tip;
                readonly PoseTrack hinge;
                Vector3 before;
                Quaternion b;
                float sweep;
                public Flexion(Animator owner,HumanBodyBones end,float[] times)
                {
                    upper=owner.GetBoneTransform(end-4);
                    lower=owner.GetBoneTransform(end-2);
                    tip=owner.GetBoneTransform(end);
                    hinge=new PoseTrack(times);
                }
                public Vector3 Prepare()
                {
                    var u=lower.position-upper.position;
                    var l=tip.position-lower.position;
                    before=u;b=lower.rotation;
                    float theta=Vector3.Angle(u,l)*Mathf.Deg2Rad;
                    sweep=theta<Mathf.PI*.6f?.6f:-.6f;
                    float distance=Mathf.Sqrt(Mathf.Max(0,u.sqrMagnitude+l.sqrMagnitude+
                        2*u.magnitude*l.magnitude*Mathf.Cos(theta+sweep)));
                    return upper.position+(u+l).normalized*distance;
                }
                Vector3 Tangent(Quaternion q)
                {
                    if(q.w<0)q=new Quaternion(-q.x,-q.y,-q.z,-q.w);
                    var axis=new Vector3(q.x,q.y,q.z);
                    return axis.normalized*(2*Mathf.Atan2(axis.magnitude,q.w)/sweep);
                }
                public void Collect()
                {
                    // Remove the swing that brought the elbow to the
                    // pole, leaving its response to flexion. Using the
                    // upper bone's entire rotation would count roll twice.
                    var swing=Quaternion.FromToRotation(before,lower.position-upper.position);
                    var relative=Quaternion.Inverse(b)*Quaternion.Inverse(swing)*lower.rotation;
                    hinge.Add(Tangent(relative),Quaternion.identity);
                }
                public JArray Export()=>hinge.Position(.0004f);
            }

            public JObject Bake(AnimationClip clip,int flags,bool readPivot,bool flexion,bool contacts,bool mixing=false,bool predict=false)
            {
                if(!float.IsFinite(clip.length)||clip.length<0)throw new InvalidOperationException("Invalid duration of "+clip.name);
                // Preserve the 60 Hz timeline, resolving the faster changes
                // of feet and target landmarks halfway between ticks. This
                // also keeps a prediction at an earlier loop's deadline
                // independent of the frame cadence of the current stride.
                // A fractional last frame only changes the tail.
                float interval=Mathf.Max((flags&1)!=0||predict?1f/120:1f/60,clip.length/7200f);
                float frames=clip.length/interval;
                if(Mathf.Approximately(frames,Mathf.Round(frames)))frames=Mathf.Round(frames);
                int steps=Mathf.Clamp(Mathf.CeilToInt(frames),1,7200);
                var times=new float[steps+1];
                for(int i=1;i<steps;i++)times[i]=(float)((double)i*interval/clip.length);
                times[steps]=1;
                float tail=Mathf.Max(0,(float)(clip.length-(double)(steps-1)*interval));
                var pose=bones.Select(_=>new PoseTrack(times)).ToArray();
                var motion=new PoseTrack(times);
                var body=new PoseTrack(times);
                var pivot=readPivot?new PoseTrack(times):null;
                var pivotWeight=readPivot?new PoseTrack(times):null;
                var goals=target.readGoals?Ends.Select(id=>(bone:player.GetBoneTransform(id),offset:new PoseTrack(times),
                    hint:new PoseTrack(times),weights:new PoseTrack(times))).ToArray():null;
                var landmarks=predict?Ends.Select(_=>new PoseTrack(times)).ToArray():null;
                var soles=contacts||mixing?new[]{new PoseTrack(times),new PoseTrack(times)}:null;
                bool restoreGoals=target.readGoals;
                var flex=flexion?Ends.Select(id=>new Flexion(player,id,times)).ToArray():null;
                var controller=new AnimatorController{name="PolySpecs Sample",hideFlags=HideFlags.HideAndDontSave};
                AnimatorStateMachine machine=null;
                AnimatorState state=null;
                try{
                    state=new AnimatorState{name="Clip",motion=clip,hideFlags=HideFlags.HideAndDontSave,
                        iKOnFeet=(flags&1)!=0,mirror=(flags&2)!=0};
                    // The convenience AddLayer/AddState methods register undo
                    // entries on the author's active scene, even for hidden assets.
                    machine=new AnimatorStateMachine{name="Preview",hideFlags=HideFlags.HideAndDontSave};
                    machine.states=new[]{new ChildAnimatorState{state=state}};
                    machine.defaultState=state;
                    controller.layers=new[]{new AnimatorControllerLayer{name="Base",stateMachine=machine,defaultWeight=1,iKPass=true}};
                    root.transform.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
                    for(int k=0;k<bones.Count;k++)bones[k].SetLocalPositionAndRotation(positions[k],rotations[k]);
                    player.runtimeAnimatorController=controller;
                    player.Rebind();
                    player.fireEvents=false;
                    JArray goalAxes=null;
                    if(goals!=null){
                        // The reading is a clip-space goal, independent
                        // of the post-rotation applied to a new target.
                        // Evaluate an identity world goal on the preview
                        // rig to measure that fixed per-Avatar rotation.
                        target.calibrating=true;
                        target.sampled=false;
                        player.Update(0);
                        if(!target.sampled)throw new InvalidOperationException("No IK calibration sample for "+clip.name);
                        goalAxes=new JArray(goals.Select(g=>V(g.bone.rotation)));
                        target.calibrating=false;
                        root.transform.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
                        for(int k=0;k<bones.Count;k++)bones[k].SetLocalPositionAndRotation(positions[k],rotations[k]);
                        player.Rebind();
                        player.fireEvents=false;
                    }
                    target.readGoals|=contacts||mixing||predict;
                    for(int frame=0;frame<=steps;frame++){
                        target.sampled=false;
                        player.Update(frame==0?0:frame==steps?tail:interval);
                        if(!player.isInitialized)throw new InvalidOperationException("Could not initialize "+clip.name);
                        for(int k=0;k<bones.Count;k++)pose[k].Add(bones[k].localPosition,bones[k].localRotation);
                        var rootTransform=root.transform;
                        motion.Add(rootTransform.position,rootTransform.rotation);
                        if(!target.sampled)throw new InvalidOperationException("No body sample for "+clip.name);
                        if(landmarks!=null)for(int i=0;i<landmarks.Length;i++)
                            landmarks[i].Add(rootTransform.InverseTransformPoint(target.goals[i]),
                                Quaternion.Inverse(rootTransform.rotation)*target.axes[i]);
                        // Goal space can differ from a hand or foot bone's
                        // frame. Sample the relation on the avatar itself.
                        if(goals!=null)for(int i=0;i<goals.Length;i++){
                            var item=goals[i];
                            item.offset.Add(item.bone.InverseTransformPoint(target.goals[i]),
                                Quaternion.Inverse(item.bone.rotation)*target.axes[i]);
                            item.hint.Add(rootTransform.InverseTransformPoint(target.hints[i]),Quaternion.identity);
                            item.weights.Add(target.weights[i],Quaternion.identity);
                        }
                        // Store the soles before avatar FK and IK. A goal's axes
                        // have +X toward the sole and +Z along the lateral axis.
                        // The public IK frame instead uses -Y toward the sole.
                        if(soles!=null)for(int i=0;i<2;i++){
                            float height=(i==0?player.leftFeetBottomHeight:player.rightFeetBottomHeight)*player.humanScale;
                            var p=target.goals[i]+target.axes[i]*(Vector3.down*height);
                            var r=target.axes[i]*Quaternion.LookRotation(Vector3.right,Vector3.back);
                            soles[i].Add(rootTransform.InverseTransformPoint(p),Quaternion.Inverse(rootTransform.rotation)*r);
                        }
                        if(readPivot){
                            pivot.Add(rootTransform.InverseTransformPoint(player.pivotPosition),Quaternion.identity);
                            pivotWeight.Add(new Vector3(player.pivotWeight,0,0),Quaternion.identity);
                        }
                        body.Add(rootTransform.InverseTransformPoint(target.position),
                            Quaternion.Inverse(rootTransform.rotation)*target.rotation);
                        if(flex!=null){
                            for(int i=0;i<flex.Length;i++)target.targets[i]=flex[i].Prepare();
                            target.bending=true;
                            try{player.Update(0);}
                            finally{target.bending=false;}
                            foreach(var item in flex)item.Collect();
                        }
                    }
                    var channels=new JArray();
                    bool clock=false;
                    var mapped=new HashSet<int>(links.Values<int>());
                    for(int k=0;k<bones.Count;k++){
                        // The humanoid stream rewrites mapped joint positions
                        // each evaluation, even if the local offset is constant.
                        // A late procedural pose must not stretch the next frame.
                        if(mapped.Contains(k)||pose[k].Moved(positions[k]))
                            channels.Add(new JArray(k,0,pose[k].Channel(false,ref clock)));
                        channels.Add(new JArray(k,1,pose[k].Channel(true,ref clock)));
                    }
                    var result=new JObject{{"channels",channels},{"p",motion.Position()},{"q",motion.Rotation()},
                        {"gravity",player.gravityWeight},
                        {"bodyP",body.Position()},{"bodyQ",body.Rotation()}};
                    target.readGoals=restoreGoals;
                    if(landmarks!=null)result["landmarks"]=new JArray(landmarks.Select(s=>new JObject{
                        {"p",s.Position()},{"q",s.Rotation()}}));
                    if(soles!=null)result["soles"]=new JArray(soles.Select(s=>new JObject{
                        {"p",s.Position(.000001f)},{"q",s.Rotation()}}));
                    if((flags&1)!=0)result["feet"]=GroundResponse(times,interval,tail);
                    if(goals!=null)result["goals"]=new JArray(goals.Select((g,index)=>new JObject{
                        {"axes",goalAxes[index]},
                        {"p",g.offset.Position()},{"q",g.offset.Rotation()},{"hint",g.hint.Position()},{"w",g.weights.Position()}}));
                    if(flex!=null)for(int i=0;i<flex.Length;i++)result["goals"][i]["flex"]=flex[i].Export();
                    if(readPivot){
                        result["pivot"]=pivot.Position();
                        result["pivotWeight"]=pivotWeight.Position();
                    }
                    if(mixing)result["mix"]=MixerChannels(controller,times,interval,tail,ref clock);
                    if(clock)result["clock"]=new JArray(times);
                    return result;
                }finally{
                    target.readGoals=restoreGoals;
                    player.runtimeAnimatorController=null;
                    if(state)Object.DestroyImmediate(state);
                    if(machine)Object.DestroyImmediate(machine);
                    if(controller)Object.DestroyImmediate(controller);
                }
            }
            public void Dispose(){
                if(root)Object.DestroyImmediate(root);
                if(preview.IsValid())EditorSceneManager.ClosePreviewScene(preview);
            }
        }

        // Keep endpoints and split at the largest reconstruction error.
        // Positions and rotations have independent keys. Normalize quaternion
        // signs before comparing them so a half turn cannot flip the track.
        sealed class PoseTrack
        {
            readonly Vector3[] p;
            readonly Quaternion[] q;
            int count;
            readonly float[] times;
            public PoseTrack(float[] times){
                this.times=times;
                p=new Vector3[times.Length];q=new Quaternion[times.Length];
            }
            public void Add(Vector3 position,Quaternion rotation)
            {
                if(!float.IsFinite(position.sqrMagnitude)||!float.IsFinite(Quaternion.Dot(rotation,rotation))||
                    Quaternion.Dot(rotation,rotation)<1e-8f)throw new InvalidOperationException("A joint returned an invalid pose.");
                if(count>0&&Quaternion.Dot(rotation,q[count-1])<0)
                    rotation=new Quaternion(-rotation.x,-rotation.y,-rotation.z,-rotation.w);
                p[count]=position;q[count++]=rotation.normalized;
            }
            public bool Moved(Vector3 origin)=>p.Any(v=>(v-origin).sqrMagnitude>1e-12f);
            static float Difference(Quaternion a,Quaternion b)
            {
                float sign=Quaternion.Dot(a,b)<0?-1:1;
                float x=a.x-sign*b.x,y=a.y-sign*b.y,z=a.z-sign*b.z,w=a.w-sign*b.w;
                return x*x+y*y+z*z+w*w;
            }
            public JArray Position(float tolerance=.00001f)=>Plain(false,Frames(false,tolerance*tolerance));
            public JArray Rotation()=>Plain(true,Frames(true));
            double Rounded(bool rotation,int i,int k)=>Math.Round(rotation?q[i][k]:p[i][k],7);
            JArray Plain(bool rotation,List<int> frames)
            {
                var values=new JArray();
                foreach(int i in frames){
                    if(frames.Count>1)values.Add(times[i]);
                    for(int k=0;k<(rotation?4:3);k++)values.Add((float)Rounded(rotation,i,k));
                }
                return values;
            }

            // Preserve the selected keyframes and the same seven-decimal
            // samples as the numeric form. Smooth motion has small changes
            // in velocity. Store these and time-index gaps in 5-bit groups.
            public JToken Channel(bool rotation,ref bool clock)
            {
                var frames=Frames(rotation);
                if(frames.Count<24||!clock&&frames.Count*16<times.Length)return Plain(rotation,frames);
                const string alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
                var encoded=new System.Text.StringBuilder(frames.Count*10);
                void Write(uint n){
                    while(n>=32){
                        encoded.Append(alphabet[32+(int)(n&31)]);
                        n>>=5;
                    }
                    encoded.Append(alphabet[(int)n]);
                }
                int last=0;
                var values=new int[4];
                var steps=new int[4];
                Write((uint)frames.Count);
                foreach(int i in frames){
                    Write((uint)(i-last));
                    last=i;
                    for(int k=0;k<(rotation?4:3);k++){
                        var value=Rounded(rotation,i,k);
                        // Large translations retain the numeric representation.
                        if(Math.Abs(value)>200)return Plain(rotation,frames);
                        int x=(int)Math.Round(value*10000000);
                        if((float)(x/10000000d)!=(float)value)return Plain(rotation,frames);
                        unchecked{
                            int step=x-values[k],change=step-steps[k];
                            Write((uint)((change<<1)^(change>>31)));
                            values[k]=x;
                            steps[k]=step;
                        }
                    }
                }
                clock=true;
                return new JValue(encoded.ToString());
            }

            List<int> Frames(bool rotation,float squaredError=1e-10f)
            {
                var samples=new List<int>{0};
                bool fixedValue=true;
                for(int i=1;i<count;i++){
                    if((rotation?Difference(q[0],q[i]):(p[0]-p[i]).sqrMagnitude)>1e-12f){fixedValue=false;break;}
                }
                if(fixedValue)return samples;
                var spans=new Stack<(int first,int last)>();
                spans.Push((0,count-1));
                while(spans.Count>0){
                    var (first,last)=spans.Pop();
                    float peak=rotation?4e-10f:squaredError;
                    int split=-1;
                    for(int i=first+1;i<last;i++){
                        float t=(times[i]-times[first])/(times[last]-times[first]);
                        float error=rotation?Difference(Quaternion.Slerp(q[first],q[last],t),q[i]):
                            (Vector3.Lerp(p[first],p[last],t)-p[i]).sqrMagnitude;
                        if(error>peak){peak=error;split=i;}
                    }
                    if(split<0)samples.Add(last);
                    else{spans.Push((split,last));spans.Push((first,split));}
                }
                return samples;
            }
        }
    }
}
