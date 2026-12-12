#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using PolySpecs.Arcade;

namespace PolySpecs.Checks
{
    public sealed class NativePokeChecks
    {
        const SpatialSource Right=SpatialSource.Right,Left=SpatialSource.Left;
        Scene scene;
        HandLab lab;
        Camera view;
        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Hand Lab/Hand Lab.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            lab=scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<HandLab>()).Single();
            view=lab.pad.GetComponentInParent<Canvas>().worldCamera;
            Canvas.ForceUpdateCanvases();
            yield return null;yield return new WaitForFixedUpdate();
        }
        [UnityTearDown] public IEnumerator Close()
        {
            SpatialInput.Reset();
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }
        void Frame(SpatialSource side,Vector3 target,float distance,uint mask=SpecsHands.AllJoints)
        {
            var tip=target+Vector3.forward*distance;
            var poses=Enumerable.Repeat(new Pose(tip-Vector3.up*.12f,Quaternion.identity),26).ToArray();
            poses[10]=new Pose(tip,Quaternion.Euler(25,0,0));
            SpecsHands.Submit(side,poses,mask);
            var viewport=view.WorldToViewportPoint(tip);
            var ray=view.ViewportPointToRay(viewport);
            SpatialInput.Submit(side,SpatialMode.Direct,viewport,ray,tip,
                Quaternion.LookRotation(ray.direction),null,false,0);
        }
        IEnumerator Press(SpatialSource side,Component control)
        {
            var target=control.transform.position;
            // Native XRI tests the approach direction from the previous tip.
            for(int i=0;i<=30;i++){
                Frame(side,target,Mathf.Lerp(-.18f,.006f,i/30f));
                yield return null;
            }
            for(int i=0;i<8;i++)yield return null;
            SpatialInput.Cancel(side);
            yield return null;yield return null;yield return new WaitForFixedUpdate();
        }
        [UnityTest] public IEnumerator UiInteractionGateIsPerHandAndLeaves3DPokesActive()
        {
            Assert.IsTrue(lab.rightPoke.enableUIInteraction&&lab.leftPoke.enableUIInteraction);
            yield return Press(Right,lab.pad);
            Assert.AreEqual(1,lab.taps,"Hold must produce one click");
            Assert.Greater(lab.entered,0);
            Assert.Greater(lab.exited,0);
            yield return Press(Right,lab.gate);
            Assert.IsFalse(lab.rightPoke.enableUIInteraction);
            Assert.IsTrue(lab.leftPoke.enableUIInteraction);
            yield return Press(Right,lab.pad);
            Assert.AreEqual(1,lab.taps,"Disabled right-hand UI");
            yield return Press(Left,lab.pad);
            Assert.AreEqual(2,lab.taps,"Left-hand UI remains independent");
            yield return Press(Right,lab.reset);
            Assert.AreEqual(0,lab.taps,"3D input remains available with UI disabled");
            Assert.IsTrue(lab.rightPoke.enableUIInteraction);
        }
        [UnityTest] public IEnumerator MissingIndexTipDisablesTheNativePokeUntilReacquired()
        {
            Frame(Right,lab.pad.transform.position,-.08f);
            yield return null;yield return null;
            Assert.IsTrue(lab.rightPoke.enabled);
            Frame(Right,lab.pad.transform.position,.003f,SpecsHands.AllJoints^(1u<<10));
            yield return null;yield return null;
            Assert.IsFalse(lab.rightPoke.enabled);
            Assert.AreEqual(0,lab.taps);
            yield return Press(Right,lab.pad);
            Assert.AreEqual(1,lab.taps);
        }
    }
}
#endif
