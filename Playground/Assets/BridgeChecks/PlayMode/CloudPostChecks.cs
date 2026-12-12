#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.UI;
using PolySpecs.Arcade;

namespace PolySpecs.Checks
{
    public sealed class CloudPostChecks
    {
        Scene scene;
        CloudPost game;
        Camera view;
        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Cloud Post/Cloud Post.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponent<CloudPost>()).First(g=>g);
            view=game.level.GetComponentInParent<Canvas>().worldCamera;
            Canvas.ForceUpdateCanvases();
            yield return null;
        }
        [UnityTearDown] public IEnumerator Close()
        {
            SpatialInput.Reset();
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }
        void Aim(Vector3 p,bool held,bool direct=false)
        {
            var viewport=view.WorldToViewportPoint(p);
            var ray=view.ViewportPointToRay(viewport);
            if(direct)
            {
                var joints=Enumerable.Repeat(new Pose(p,Quaternion.identity),26).ToArray();
                SpecsHands.Submit(SpatialSource.Right,joints);
            }
            else SpecsHands.Lost(SpatialSource.Right);
            SpatialInput.Submit(SpatialSource.Right,direct?SpatialMode.Direct:SpatialMode.Ray,viewport,ray,
                p,Quaternion.LookRotation(ray.direction),null,held,held?1:0);
        }
        IEnumerator Click(Vector3 p)
        {
            Aim(p,false);yield return null;yield return null;
            Aim(p,true);yield return null;yield return null;
            Aim(p,false);yield return null;yield return null;
        }
        [UnityTest] public IEnumerator CompleteFourFlightsUsingTrackedXRUIThenReplay()
        {
            for(int i=0;i<game.routes.Length;i++)
            {
                yield return Click(game.route.transform.position);
                var name=game.names[game.routes[i]];
                var row=game.route.GetComponentsInChildren<Toggle>().Single(t=>t.name.EndsWith(name));
                Assert.Less(row.transform.position.y,game.route.transform.position.y,"The menu should open below the control");
                yield return Click(row.transform.position);
                Assert.AreEqual(game.routes[i],game.route.value);
                yield return new WaitForSecondsRealtime(.2f);
                var lamp=game.lights.transform.position;
                Aim(lamp-Vector3.forward*.04f,false,true);yield return null;yield return null;
                Aim(lamp,false,true);yield return null;yield return null;
                Aim(lamp-Vector3.forward*.04f,false,true);yield return null;yield return null;
                Assert.AreEqual(game.night[i],game.lights.isOn);
                yield return Click(game.level.transform.position+Vector3.right*(.09f*(game.levels[i]-5)));
                Assert.AreEqual(game.levels[i],game.level.value);
                Assert.AreEqual("Ready for takeoff",game.status.text);
                yield return Click(game.send.transform.position);
                Assert.IsTrue(game.inFlight);
                float deadline=Time.realtimeSinceStartup+4;
                while(game.inFlight&&Time.realtimeSinceStartup<deadline)yield return null;
                Assert.AreEqual(i+1,game.delivered);
            }
            Assert.IsTrue(game.complete);Assert.AreEqual(0,game.mistakes);
            Assert.AreEqual("Perfect route",game.status.text);
            yield return Click(game.send.transform.position);
            Assert.AreEqual(0,game.delivered);Assert.IsFalse(game.complete);
        }
    }
}
#endif
