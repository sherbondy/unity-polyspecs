using System;
using System.Collections.Generic;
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
                var result=new JObject{{"p",poses.Position()},{"q",poses.Rotation()},{"gravity",player.gravityWeight}};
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
