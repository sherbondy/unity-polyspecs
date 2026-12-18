#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using NUnit.Framework;
using PolySpecs.Arcade;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class BeaconChecks
    {
        Scene scene;
        BeaconAtlas game;
        Camera view;

        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Beacon Atlas/Beacon Atlas.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponent<BeaconAtlas>()).First(g=>g);
            view=game.entry.GetComponentInParent<Canvas>().worldCamera;
            Canvas.ForceUpdateCanvases();
            yield return null;
        }
        [UnityTearDown] public IEnumerator Close()
        {
            SpatialInput.Reset();
            SpecsHands.Lost(SpatialSource.Right);
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }
        IEnumerator Aim(Vector3 p,bool held,bool direct=false)
        {
            var uv=view.WorldToViewportPoint(p);
            var ray=view.ViewportPointToRay(uv);
            if(direct)SpecsHands.Submit(SpatialSource.Right,Enumerable.Repeat(new Pose(p,Quaternion.identity),26).ToArray());
            else SpecsHands.Lost(SpatialSource.Right);
            SpatialInput.Submit(SpatialSource.Right,direct?SpatialMode.Direct:SpatialMode.Ray,uv,ray,
                p,Quaternion.LookRotation(ray.direction),null,held,held?1:0);
            yield return null;yield return null;
        }
        IEnumerator Click(Vector3 p)
        {
            yield return Aim(p,false);yield return Aim(p,true);yield return Aim(p,false);
        }
        IEnumerator Poke(Vector3 p)
        {
            yield return Aim(p-Vector3.forward*.06f,false,true);
            yield return Aim(p,false,true);
            yield return Aim(p-Vector3.forward*.06f,false,true);
        }

        [UnityTest] public IEnumerator ScrollWithoutClickingThenChooseByRayAndPoke()
        {
            var list=game.chart;
            var calls=0;list.onValueChanged.AddListener(_=>calls++);
            var origin=list.viewport.position;
            Assert.AreEqual(1,list.verticalNormalizedPosition,.001f);
            yield return Click(list.content.GetChild(2).position);
            Assert.AreEqual("LEF",game.entry.text);
            yield return Poke(game.send.transform.position);
            Assert.AreEqual(1,game.linked);
            yield return Aim(origin-Vector3.up*.238f,false);
            yield return Aim(origin-Vector3.up*.238f,true);
            for(int i=0;i<=20;i++)yield return Aim(origin+Vector3.up*(-.238f+i*.024f),true);
            yield return Aim(origin+Vector3.up*.242f,false);
            yield return null;
            Assert.Greater(calls,0,"The XRI module did not scroll the list");
            Assert.Less(list.verticalNormalizedPosition,.18f);
            Assert.IsEmpty(game.entry.text,"Dragging a row must not select the station");
            list.StopMovement();list.verticalNormalizedPosition=0;
            yield return null;
            yield return Click(list.content.GetChild(7).position);
            Assert.AreEqual("BAY",game.entry.text);
            yield return Click(game.send.transform.position);
            Assert.AreEqual(2,game.linked);
            yield return Poke(list.content.GetChild(4).position);
            Assert.AreEqual("PNE",game.entry.text);
            yield return Click(game.send.transform.position);
            Assert.IsTrue(game.complete);
            yield return Poke(game.send.transform.position);
            Assert.AreEqual(0,game.linked);
            Assert.AreEqual(1,list.verticalNormalizedPosition,.001f);
        }

        [UnityTest] public IEnumerator InputFieldReceivesXRFocusAndSubmission()
        {
            yield return Poke(game.entry.transform.position);
            // InputField queues activation in LateUpdate after the click. Give
            // the release edge time to settle before simulating text entry.
            yield return null;yield return null;
            Assert.IsTrue(game.entry.isFocused);
            var count=0;game.entry.onValueChanged.AddListener(_=>count++);
            game.entry.text="L*EF";
#if UNITY_6000_7_OR_NEWER
            // uGUI 2.7 limits accepted characters after validation.
            Assert.AreEqual("LEF",game.entry.text);
#else
            Assert.AreEqual("LE",game.entry.text);
#endif
            game.entry.SetTextWithoutNotify("lef");
            Assert.AreEqual(1,count);
            game.entry.onSubmit.Invoke(game.entry.text);
            game.entry.DeactivateInputField();
            Assert.IsFalse(game.entry.isFocused,"DeactivateInputField");
            yield return null;yield return null;
            Assert.AreEqual(1,game.linked);
            Assert.IsEmpty(game.entry.text);
            Assert.AreEqual(1,count);
            Assert.IsFalse(game.entry.isFocused);
        }
    }
}
#endif
