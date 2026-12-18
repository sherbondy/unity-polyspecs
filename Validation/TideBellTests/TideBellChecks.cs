#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using Skipper=PolySpecs.Arcade.TideBell.TideBell;

namespace PolySpecs.Checks
{
    public sealed class TideBellChecks : InputTestFixture
    {
        Scene sample;

        [UnityTearDown]
        public IEnumerator Close()
        {
            if(sample.isLoaded&&SceneManager.sceneCount>1)yield return SceneManager.UnloadSceneAsync(sample);
        }

        [UnityTest]
        public IEnumerator SailTheCourseAndPlayAgain()
        {
            var mouse=InputSystem.AddDevice<Mouse>();
            sample=EditorSceneManager.LoadSceneInPlayMode("Assets/Tide Bell Practice/Tide Bell Practice.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            yield return null;
            var helm=sample.GetRootGameObjects().Select(go=>go.GetComponent<Skipper>()).Single(c=>c);
            var course=helm.course;
            Assert.IsTrue(helm.mounted);
            Assert.AreEqual(0,course.lit);
            Assert.IsFalse(course.Finished);
            Assert.AreEqual(3,course.bells.Length);
            for(int i=0;i<3;i++)
            {
                var p=helm.eye.WorldToScreenPoint(course.bells[i].position);
                Assert.Greater(p.z,0);
                Set(mouse.position,(Vector2)p);
                yield return null;
                Press(mouse.leftButton);
                yield return null;
                Assert.IsTrue(helm.held);
                Assert.IsTrue(course.cursor.gameObject.activeInHierarchy);
                Assert.Less(Vector3.Distance(course.cursor.position,course.bells[i].position),.003f);
                Release(mouse.leftButton);
                float end=Time.realtimeSinceStartup+5;
                while(course.lit==i&&Time.realtimeSinceStartup<end)yield return null;
                Assert.AreEqual(i+1,course.lit);
                Assert.IsTrue(course.rings[i].activeSelf);
                Assert.IsNotNull(course.chimes[i]);
            }
            Assert.IsTrue(course.Finished);
            Assert.AreEqual(1,course.rounds);
            yield return null;
            Assert.AreEqual("HARBOR  LIT",helm.heading.text);
            Press(mouse.leftButton);
            yield return null;
            Release(mouse.leftButton);
            yield return null;
            Assert.IsFalse(course.Finished);
            Assert.AreEqual(0,course.lit);
            Assert.IsFalse(course.rings.Any(c=>c.activeSelf));
        }
    }
}
#endif
