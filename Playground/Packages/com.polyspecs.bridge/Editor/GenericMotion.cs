using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine.Playables;
using UnityEngine.Animations;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        readonly Dictionary<AnimationClip,JObject> genericRoots=new Dictionary<AnimationClip,JObject>();
        static bool GenericRoot(EditorCurveBinding binding)
        {
            if(binding.type!=typeof(Animator)||binding.path.Length!=0)return false;
            var key=binding.propertyName;
            if(key.Length<3||key[key.Length-2]!='.')return false;
            var prefix=key.Substring(0,key.Length-2);
            char axis=key[key.Length-1];
            return prefix is "RootT" or "MotionT"?axis is 'x' or 'y' or 'z':
                (prefix is "RootQ" or "MotionQ")&&axis is 'x' or 'y' or 'z' or 'w';
        }

        // Imported Generic clips can expose raw FBX transform curves in
        // the editor while Mecanim evaluates a different pose on the
        // motion bone. Keep the authored curves for legacy and in-place
        // playback. Sample only the difference caused by the bound Avatar.
        readonly Dictionary<int,Animator> genericRigs=new Dictionary<int,Animator>();
        void BakeGenericAvatars()
        {
            if(genericRigs.Count==0||genericRoots.Count==0)return;
            var catalog=new JObject();
            foreach(var (index,source) in genericRigs){
                foreach(var (clip,root) in genericRoots){
                    var paths=AnimationUtility.GetCurveBindings(clip)
                        .Where(t=>t.type==typeof(Transform)&&!string.IsNullOrEmpty(t.path))
                        .Select(t=>t.path).Distinct().Where(path=>source.transform.Find(path)).ToArray();
                    if(paths.Length==0)continue;
                    string key=root["id"].Value<int>().ToString();
                    try{
                        var basis=SampleGenericAvatar(source,clip,paths);
                        if(basis!=null){
                            if(catalog[key]==null)catalog[key]=new JObject();
                            catalog[key][index.ToString()]=basis;
                        }
                    }catch(Exception e){
                        report.Error("PS134",source.name,"Cannot evaluate Generic Avatar "+clip.name+": "+e.Message);
                    }
                }
            }
            if(catalog.Count>0)data["motionBases"]=catalog;
        }

        static JObject SampleGenericAvatar(Animator actor,AnimationClip clip,string[] paths)
        {
            var preview=EditorSceneManager.NewPreviewScene();
            PlayableGraph graph=default;
            try{
                graph=PlayableGraph.Create("Generic motion");
                graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                // Rebuild transforms only. Running the original object's
                // callbacks, constraints or editor scripts would make a
                // clip dependent on whatever scene happened to be open.
                Transform Copy(Transform src,Transform parent)
                {
                    var go=new GameObject(src.name){hideFlags=HideFlags.HideAndDontSave};
                    SceneManager.MoveGameObjectToScene(go,preview);
                    var t=go.transform;
                    if(parent){
                        t.SetParent(parent,false);
                        t.SetLocalPositionAndRotation(src.localPosition,src.localRotation);
                        t.localScale=src.localScale;
                    }
                    foreach(Transform child in src)Copy(child,t);
                    return t;
                }
                Transform Create(Avatar avatar)
                {
                    var root=Copy(actor.transform,null);
                    var rig=root.gameObject.AddComponent<Animator>();
                    rig.fireEvents=false;
                    rig.cullingMode=AnimatorCullingMode.AlwaysAnimate;
                    rig.avatar=avatar;
                    rig.applyRootMotion=true;
                    var input=AnimationClipPlayable.Create(graph,clip);
                    var output=AnimationPlayableOutput.Create(graph,"Sample",rig);
                    output.SetSourcePlayable(input);
                    return root;
                }
                var bound=Create(actor.avatar);
                var raw=Create(null);
                var count=Mathf.Clamp(Mathf.CeilToInt(clip.length*Mathf.Clamp(clip.frameRate,60,120)),1,14400);
                var times=new float[count+1];
                var motion=new PoseTrack(times);
                var samples=paths.Select(path=>(live:bound.Find(path),plain:raw.Find(path),track:new PoseTrack(times))).ToArray();
                var positions=new bool[samples.Length];
                var rotations=new bool[samples.Length];
                bool different=false;
                bool Turns(Quaternion a,Quaternion b)
                {
                    var sign=Quaternion.Dot(a,b)<0?-1:1;
                    var dx=a.x-b.x*sign;var dy=a.y-b.y*sign;
                    var dz=a.z-b.z*sign;var dw=a.w-b.w*sign;
                    return dx*dx+dy*dy+dz*dz+dw*dw>1e-10f;
                }
                bool Differs(Transform a,Transform b)=>(a.localPosition-b.localPosition).sqrMagnitude>1e-10f||
                    Turns(a.localRotation,b.localRotation);
                graph.Play();
                float elapsed=0;
                for(int i=0;i<=count;i++){
                    times[i]=(float)i/count;
                    float time=times[i]*clip.length;
                    graph.Evaluate(time-elapsed);
                    elapsed=time;
                    motion.Add(bound.localPosition,bound.localRotation);
                    different|=Differs(bound,raw);
                    for(int j=0;j<samples.Length;j++){
                        var (live,plain,track)=samples[j];
                        var p=live.localPosition;
                        var q=live.localRotation;
                        positions[j]|=(p-plain.localPosition).sqrMagnitude>1e-10f;
                        rotations[j]|=Turns(q,plain.localRotation);
                        track.Add(p,q);
                    }
                }
                var channels=new JArray();
                for(int j=0;j<samples.Length;j++){
                    if(!positions[j]&&!rotations[j])continue;
                    var entry=new JObject{{"path",paths[j]}};
                    if(positions[j])entry["p"]=samples[j].track.Position();
                    if(rotations[j])entry["q"]=samples[j].track.Rotation();
                    channels.Add(entry);
                }
                if(!different&&channels.Count==0)return null;
                return new JObject{{"channels",channels},{"p",motion.Position()},{"q",motion.Rotation()}};
            }finally{
                if(graph.IsValid())graph.Destroy();
                if(preview.IsValid())EditorSceneManager.ClosePreviewScene(preview);
            }
        }

        JObject GenericMotion(AnimationClip clip)
        {
            if(genericRoots.TryGetValue(clip,out var previous))return previous;
            // Imported clips can share every raw curve and still move in
            // different directions. Let Mecanim evaluate import settings,
            // loop easing and reference rotation before reducing the keys.
            // A temporary Animator has no game components or event receivers.
            if(!float.IsFinite(clip.length)||clip.length<0)
                throw new InvalidOperationException("Invalid root duration on "+clip.name);
            var preview=EditorSceneManager.NewPreviewScene();
            GameObject root=null;
            AnimatorController controller=null;
            AnimatorStateMachine machine=null;
            AnimatorState state=null;
            try{
                const HideFlags flags=HideFlags.HideAndDontSave;
                root=new GameObject("Motion sample"){hideFlags=flags};
                SceneManager.MoveGameObjectToScene(root,preview);
                var player=root.AddComponent<Animator>();
                player.cullingMode=AnimatorCullingMode.AlwaysAnimate;
                player.applyRootMotion=true;
                player.fireEvents=false;
                controller=new AnimatorController{name="Motion",hideFlags=flags};
                state=new AnimatorState{name="Clip",motion=clip,hideFlags=flags};
                machine=new AnimatorStateMachine{name="Preview",hideFlags=flags};
                machine.states=new[]{new ChildAnimatorState{state=state}};
                machine.defaultState=state;
                controller.layers=new[]{new AnimatorControllerLayer{name="Base",stateMachine=machine,defaultWeight=1}};
                player.runtimeAnimatorController=controller;
                player.Rebind();
                player.fireEvents=false;
                // Sample both endpoints. Root steps across a wrap use the
                // complete displacement and rotation, including a short tail.
                float rate=Mathf.Clamp(clip.frameRate,60,120);
                int count=Mathf.Clamp(Mathf.CeilToInt(clip.length*rate),1,14400);
                var times=new float[count+1];
                var poses=new PoseTrack(times);
                float elapsed=0;
                for(int i=0;i<=count;i++){
                    times[i]=(float)i/count;
                    float time=clip.length*times[i];
                    player.Update(time-elapsed);
                    if(!player.isInitialized)throw new InvalidOperationException("Could not initialize "+clip.name);
                    poses.Add(root.transform.position,root.transform.rotation);
                    elapsed=time;
                }
                var result=new JObject{{"id",genericRoots.Count},{"p",poses.Position()},{"q",poses.Rotation()},{"gravity",player.gravityWeight}};
                data["genericMotion"]=true;
                genericRoots.Add(clip,result);
                return result;
            }finally{
                if(root)Object.DestroyImmediate(root);
                if(state)Object.DestroyImmediate(state);
                if(machine)Object.DestroyImmediate(machine);
                if(controller)Object.DestroyImmediate(controller);
                if(preview.IsValid())EditorSceneManager.ClosePreviewScene(preview);
            }
        }
    }
}
