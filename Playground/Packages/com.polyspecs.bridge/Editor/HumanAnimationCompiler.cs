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
            if(!avatar||!avatar.isHuman)return;
            if(!avatar.isValid||!animator.hasTransformHierarchy){
                report.Warn("PS134",path,"Humanoid animation needs a valid Avatar with accessible transforms. Disable Optimize Game Objects on this model.");
                return;
            }
            int index=humanRigs.FindIndex(a=>a.avatar==avatar);
            if(index<0){index=humanRigs.Count;humanRigs.Add(animator);}
            humanTargets[animator.gameObject]=index;
            config["humanRig"]=index;
            config["rootMotion"]=animator.applyRootMotion;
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
            for(int i=0;i<humanRigs.Count;i++){
                var src=humanRigs[i];
                try{
                    using var copy=new PreviewHuman(src);
                    rigs.Add(copy.Describe());
                    for(int j=0;j<humanMotions.Count;j++){
                        var job=humanMotions[j];
                        var modes=new SortedSet<int>();
                        if(job.variants.TryGetValue(i,out var direct))modes.UnionWith(direct);
                        if(job.variants.TryGetValue(-1,out var shared)){
                            modes.UnionWith(shared);
                            if(scripts.UsesPlayableFootIK)modes.Add(1);
                            // Runtime overrides can replace a clip in a state
                            // that has different mirror or foot settings.
                            if(scripts.UsesOverrides)foreach(var other in humanMotions)
                                if(other.variants.TryGetValue(i,out var flags))modes.UnionWith(flags);
                        }
                        if(modes.Count==0)continue;
                        var tracks=new JObject();
                        foreach(int flags in modes)
                            tracks[flags.ToString()]=copy.Bake(job.clip,flags);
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

        sealed class PreviewHuman:IDisposable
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
            public JObject Describe()
            {
                var byBone=links.ToObject<int[]>();
                var regions=new JArray();
                for(int i=0;i<paths.Count;i++)regions.Add(Region(Array.IndexOf(byBone,i)));
                return new JObject{{"name",input.avatar.name},{"scale",player.humanScale},
                    {"paths",paths},{"links",links},{"regions",regions}};
            }

            public JObject Bake(AnimationClip clip,int flags)
            {
                if(!float.IsFinite(clip.length)||clip.length<0)throw new InvalidOperationException("Invalid duration of "+clip.name);
                int steps=Mathf.Clamp(Mathf.CeilToInt(clip.length*60),1,7200);
                var pose=bones.Select(_=>new PoseTrack(steps)).ToArray();
                var motion=new PoseTrack(steps);
                var body=new PoseTrack(steps);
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
                    for(int frame=0;frame<=steps;frame++){
                        target.sampled=false;
                        player.Update(frame==0?0:clip.length/steps);
                        if(!player.isInitialized)throw new InvalidOperationException("Could not initialize "+clip.name);
                        for(int k=0;k<bones.Count;k++)pose[k].Add(bones[k].localPosition,bones[k].localRotation);
                        var rootTransform=root.transform;
                        motion.Add(rootTransform.position,rootTransform.rotation);
                        if(!target.sampled)throw new InvalidOperationException("No body sample for "+clip.name);
                        body.Add(rootTransform.InverseTransformPoint(target.position),
                            Quaternion.Inverse(rootTransform.rotation)*target.rotation);
                    }
                    var channels=new JArray();
                    for(int k=0;k<bones.Count;k++){
                        if(pose[k].Moved(positions[k]))channels.Add(new JArray(k,0,pose[k].Position()));
                        channels.Add(new JArray(k,1,pose[k].Rotation()));
                    }
                    return new JObject{{"channels",channels},{"p",motion.Position()},{"q",motion.Rotation()},
                        {"bodyP",body.Position()},{"bodyQ",body.Rotation()}};
                }finally{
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
            public PoseTrack(int frames){p=new Vector3[frames+1];q=new Quaternion[frames+1];}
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
            public JArray Position()=>Keys(false);
            public JArray Rotation()=>Keys(true);
            JArray Keys(bool rotation)
            {
                var values=new JArray();
                void Write(int i,bool timed){
                    if(timed)values.Add((float)i/(count-1));
                    for(int k=0;k<(rotation?4:3);k++)values.Add((float)Math.Round(rotation?q[i][k]:p[i][k],7));
                }
                bool fixedValue=true;
                for(int i=1;i<count;i++){
                    if((rotation?Difference(q[0],q[i]):(p[0]-p[i]).sqrMagnitude)>1e-12f){fixedValue=false;break;}
                }
                if(fixedValue){Write(0,false);return values;}
                var spans=new Stack<(int first,int last)>();
                spans.Push((0,count-1));
                Write(0,true);
                while(spans.Count>0){
                    var (first,last)=spans.Pop();
                    float peak=rotation?4e-10f:1e-10f;
                    int split=-1;
                    for(int i=first+1;i<last;i++){
                        float t=(float)(i-first)/(last-first);
                        float error=rotation?Difference(Quaternion.Slerp(q[first],q[last],t),q[i]):
                            (Vector3.Lerp(p[first],p[last],t)-p[i]).sqrMagnitude;
                        if(error>peak){peak=error;split=i;}
                    }
                    if(split<0)Write(last,true);
                    else{spans.Push((split,last));spans.Push((first,split));}
                }
                return values;
            }
        }
    }
}
