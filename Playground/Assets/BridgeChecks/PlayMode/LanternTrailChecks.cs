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
    public sealed class LanternTrailChecks
    {
        Scene scene;
        LanternTrail game;
        Camera camera;
        [UnitySetUp] public IEnumerator Load()
        {
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Lantern Trail/Lantern Trail.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponentInChildren<LanternTrail>()).First(g=>g);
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
        [UnityTest] public IEnumerator TraverseAndReplayWithAnimatedCompanion()
        {
            Assert.AreEqual(3,game.friend.runtimeAnimatorController.animationClips.Length);
            Assert.IsTrue(game.friend.runtimeAnimatorController.animationClips.All(c=>UnityEditor.AnimationUtility.GetCurveBindings(c).Length>=19));
            var brush=game.GetComponentInChildren<SkinnedMeshRenderer>();
            Assert.AreEqual(6,brush.bones.Length);
            yield return Pinch(game.hintButton.transform.position,SpatialSource.Left);
            Assert.IsTrue(game.highlights[0].activeSelf);
            yield return Pinch(game.choices[1].transform.position,SpatialSource.Right);
            Assert.AreEqual(1,game.misses);
            yield return new WaitForSeconds(.70f);
            int step=0;
            foreach(var index in new[]{0,2,5,6,8,10})
            {
                Assert.IsTrue(game.choices[index].gameObject.activeInHierarchy);
                yield return Pinch(game.choices[index].transform.position,step%2==0?SpatialSource.Left:SpatialSource.Right);
                Assert.IsTrue(game.leaping,"Choice "+index);
                yield return new WaitForSeconds(.88f);
                Assert.IsFalse(game.leaping);
                Assert.AreEqual(++step,game.step);
                Assert.AreEqual(step,game.beats);
                Assert.IsTrue(game.lanterns[index].activeSelf);
            }
            Assert.IsTrue(game.over);
            Assert.AreEqual("Pip is home!",game.status.text);
            yield return Pinch(game.resetButton.transform.position,SpatialSource.Left);
            Assert.AreEqual(0,game.step);
            Assert.IsFalse(game.over);
            Assert.AreEqual(0,game.beats);
            Assert.AreEqual(0,game.misses);
        }
    }
}
#endif
