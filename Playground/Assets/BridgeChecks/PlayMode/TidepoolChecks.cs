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
    public sealed class TidepoolChecks
    {
        Scene scene;
        Tidepool game;
        Camera camera;
        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Tidepool/Tidepool.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponentInChildren<Tidepool>()).First(g=>g);
            camera=scene.GetRootGameObjects().Select(o=>o.GetComponent<Camera>()).First(c=>c);
        }
        [UnityTearDown] public IEnumerator Close()
        {
            SpatialInput.Reset();
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }
        void Aim(SpatialSource source,Vector3 p,bool held)
        {
            var viewport=camera.WorldToViewportPoint(p);
            var ray=camera.ViewportPointToRay(viewport);
            SpatialInput.Submit(source,SpatialMode.Ray,viewport,ray,p,Quaternion.LookRotation(ray.direction),
                null,held,held?1:0);
        }
        IEnumerator Pinch(Vector3 p,SpatialSource hand)
        {
            yield return new WaitForFixedUpdate();
            Aim(hand,p,true);
            yield return null;yield return null;
            Aim(hand,p,false);
            yield return null;yield return null;
        }
        [UnityTest] public IEnumerator CollectPauseResumeAndReplayWithBothRays()
        {
            Assert.AreEqual(3,game.lives);
            Assert.IsTrue(game.strokes.All(f=>f&&f.texture==game.strokes[0].texture));
            int score=0;
            foreach(var index in new[]{1,2,3,4,5,0})
            {
                // The jellyfish move independently of the player. Use a deep
                // waypoint on the two bottom crossings. Turning on first contact
                // with a pearl cuts the corner through a moving trigger.
                if(index==4||index==5)
                {
                    var deep=new Vector3(index==4?.31f:-.31f,-.30f,0);
                    yield return Pinch(deep,SpatialSource.Left);
                    float limit=Time.time+2.4f;
                    while(Vector2.Distance(game.fish.position,deep)>.012f&&Time.time<limit)yield return null;
                    Assert.AreEqual(3,game.lives,"Waypoint "+index);
                }
                var pearl=game.pearls[index];
                yield return Pinch(pearl.transform.position,index%2==0?SpatialSource.Left:SpatialSource.Right);
                Assert.IsTrue(game.started);
                var deadline=Time.time+2.8f;
                while(pearl.gameObject.activeSelf&&Time.time<deadline)yield return null;
                Assert.AreEqual(3,game.lives,"Avoided moving jellies on the way to "+index);
                Assert.AreEqual(++score,game.score,"Heading "+game.destination+" from "+game.fish.position);
                if(!game.ended)
                    while(Vector2.Distance(game.fish.position,game.destination)>.012f&&Time.time<deadline)yield return null;
                if(score==1)
                {
                    yield return Pinch(game.pauseButton.transform.position,SpatialSource.Left);
                    float remaining=game.seconds;
                    yield return new WaitForSeconds(.12f);
                    Assert.IsTrue(game.paused);Assert.AreEqual(remaining,game.seconds);
                    yield return Pinch(game.pauseButton.transform.position,SpatialSource.Right);
                    Assert.IsFalse(game.paused);
                }
            }
            Assert.IsTrue(game.ended);
            Assert.AreEqual("All pearls found!",game.hint.text);
            yield return Pinch(game.resetButton.transform.position,SpatialSource.Left);
            Assert.AreEqual(0,game.score);Assert.IsFalse(game.started);
            Assert.IsTrue(game.pearls.All(p=>p.gameObject.activeSelf));
        }
    }
}
#endif
