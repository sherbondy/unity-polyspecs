#if UNITY_EDITOR
using NUnit.Framework;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    // A common tool animation locks input at zero and releases it exactly
    // at clip.length. Keep this player-side reference independent of JS.
    public class TerminalEventChecks
    {
        [Test]
        public void ZeroDurationExitReleasesPlayer()
        {
            var actor=new GameObject("Clock");
            new GameObject("Marker").transform.SetParent(actor.transform);
            var probe=actor.AddComponent<LoopProbe>();
            var animator=actor.AddComponent<Animator>();
            animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            var key=EditorCurveBinding.FloatCurve("Marker",typeof(Transform),"m_LocalPosition.x");
            string path=AssetDatabase.GenerateUniqueAssetPath("Assets/PolySpecsClock.controller");
            AnimatorController controller=null;
            try
            {
                controller=AnimatorController.CreateAnimatorControllerAtPath(path);
                var layer=controller.layers[0].stateMachine;
                var swing=layer.AddState("Use");
                layer.defaultState=swing;
                var idle=layer.AddState("Idle");
                var stop=swing.AddTransition(idle);
                stop.hasExitTime=true;
                stop.exitTime=1;
                stop.hasFixedDuration=true;
                stop.duration=0;

                AnimationClip Clip(string name,float seconds,bool repeat)
                {
                    var motion=new AnimationClip{name=name,frameRate=60};
                    AssetDatabase.AddObjectToAsset(motion,controller);
                    AnimationUtility.SetEditorCurve(motion,key,AnimationCurve.Linear(0,0,seconds,1));
                    var settings=AnimationUtility.GetAnimationClipSettings(motion);
                    settings.loopTime=repeat;
                    settings.stopTime=seconds;
                    AnimationUtility.SetAnimationClipSettings(motion,settings);
                    return motion;
                }

                idle.motion=Clip("Idle",1,false);
                foreach(bool loop in new[]{false,true})
                foreach(float length in new[]{.2f,.4f,.6f})
                {
                    var use=Clip("Use "+length+" "+loop,length,loop);
                    AnimationUtility.SetAnimationEvents(use,new[]{
                        new AnimationEvent{functionName="BeginAction",time=0},
                        new AnimationEvent{functionName="FinishAction",time=use.length}
                    });
                    swing.motion=use;
                    animator.runtimeAnimatorController=controller;
                    foreach(int hz in new[]{10,30,60})
                    {
                        string label=use.name+" at "+hz+" Hz";
                        animator.Rebind();
                        probe.begins=probe.ends=0;
                        probe.busy=false;
                        animator.Update(0f);
                        for(int i=0;i<Mathf.CeilToInt((length+.2f)*hz);i++)animator.Update(1f/hz);
                        Assert.That(animator.GetCurrentAnimatorStateInfo(0).IsName("Idle"),Is.True,label);
                        Assert.That(probe.begins,Is.EqualTo(1),label);
                        Assert.That(probe.ends,Is.EqualTo(1),label);
                        Assert.That(probe.busy,Is.False,label);
                    }
                    animator.runtimeAnimatorController=null;
                }
            }
            finally
            {
                Object.DestroyImmediate(actor);
                if(controller&&AssetDatabase.GetAssetPath(controller)==path)AssetDatabase.DeleteAsset(path);
            }
        }
    }
}
#endif
