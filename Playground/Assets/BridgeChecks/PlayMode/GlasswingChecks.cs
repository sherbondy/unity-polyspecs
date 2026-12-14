#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using NUnit.Framework;
using PolySpecs.Arcade;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using Phase=UnityEngine.InputSystem.TouchPhase;

namespace PolySpecs.Checks
{
    public sealed class GlasswingChecks : InputTestFixture
    {
        Scene lab;
        Touchscreen screen;
        Mouse mouse;

        public override void Setup()
        {
            // The player loop can update input between NUnit setup and the
            // first MoveNext. Install these devices in the same call that
            // replaces the global input system, before actions see the mock.
            base.Setup();
            InputSystem.actions?.Disable();
            screen=InputSystem.AddDevice<Touchscreen>();
            mouse=InputSystem.AddDevice<Mouse>();
        }

        [TearDown] public void ReleaseDevices()
        {
            // Remove controls while the fixture's state buffers still exist.
            // Input actions from another fixture must not retain their state.
            if (lab.isLoaded)
                foreach (var go in lab.GetRootGameObjects()) go.SetActive(false);
            if (screen!=null&&screen.added) InputSystem.RemoveDevice(screen);
            if (mouse!=null&&mouse.added) InputSystem.RemoveDevice(mouse);
        }

        [UnityTearDown] public IEnumerator Close()
        {
            if (lab.isLoaded) yield return SceneManager.UnloadSceneAsync(lab);
        }

        [UnityTest] public IEnumerator TwoContactsAndIndependentRelease()
        {
            // A UnityTest gets an isolated InputTestRuntime tied to the player
            // loop. Let it perform exactly one update per frame so a Began
            // isn't consumed before the sample's Update runs.
            lab=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Glasswing/Glasswing.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            var game=lab.GetRootGameObjects().Select(go=>go.GetComponent<Glasswing>()).Single(g=>g);
            var view=game.view;
            yield return null;
            var original=game.tips[0].position;
            void Send(int id,Phase phase,Vector2 world)
            {
                currentTime+=.01;
                var position=view.WorldToScreenPoint(world);
                InputSystem.QueueStateEvent(screen,new TouchState{
                    touchId=id,phase=phase,position=position,pressure=phase==Phase.Ended?0:1
                },currentTime);
            }

            var target=(Vector2)view.WorldToScreenPoint(game.leftTargets[0]);
            Assert.IsTrue(float.IsFinite(target.x)&&float.IsFinite(target.y),
                "Camera projection "+target+", aspect "+view.aspect+", orthographic size "+view.orthographicSize);
            Set(mouse.position,target);
            Press(mouse.leftButton);
            yield return null;
            Assert.IsTrue(mouse.leftButton.wasPressedThisFrame,"Mouse press arrived");
            Assert.AreEqual(1,game.HeldWings,"Mouse drag");
            Send(903,Phase.Began,game.leftTargets[0]);
            yield return null;
            Assert.AreEqual(1,UnityEngine.InputSystem.EnhancedTouch.Touch.activeTouches.Count);
            Release(mouse.leftButton);
            Assert.AreEqual(1,game.HeldWings);
            Send(903,Phase.Canceled,game.leftTargets[0]);yield return null;
            Assert.AreEqual(0,game.HeldWings);
            Assert.That(Vector3.Distance(original,game.tips[0].position),Is.LessThan(.0001f));
            for(int n=0;n<game.leftTargets.Length;n++){
                int left=101+n*3,right=left+1;
                var a=game.leftTargets[n];
                var b=game.rightTargets[n];
                Send(left,Phase.Began,a+Vector2.up*.08f);yield return null;
                if(n==1){
                    Send(left,Phase.Ended,a);yield return null;
                    Assert.AreEqual(0,game.HeldWings);
                }else Send(left,Phase.Moved,a);
                Send(right,Phase.Began,b);yield return null;
                Assert.AreEqual(n==1?1:2,game.HeldWings);
                Assert.That(Vector2.Distance(a,game.tips[0].position),Is.LessThan(.001f));
                Assert.That(Vector2.Distance(b,game.tips[1].position),Is.LessThan(.001f));
                int current=n;
                float end=Time.realtimeSinceStartup+3;
                while(game.Blooms==current){
                    Assert.Less(Time.realtimeSinceStartup,end,"Pair "+current);
                    yield return null;
                }
                if(n!=1)Send(left,Phase.Ended,a);
                Send(right,Phase.Ended,b);yield return null;
                Assert.AreEqual(n+1,game.Blooms);
                Assert.That(game.lit[n].activeSelf);
                yield return new WaitForSecondsRealtime(.8f);
            }
            Assert.That(game.Complete);
            var reset=game.restart.position;
            Send(52,Phase.Began,reset);yield return null;
            Send(52,Phase.Canceled,reset);yield return null;
            Assert.That(game.Complete,"An interrupted press must not start a new flight.");
            Send(53,Phase.Began,reset);yield return null;
            Send(53,Phase.Ended,reset);yield return null;
            Assert.AreEqual(0,game.Blooms);
            Assert.That(game.lit.All(o=>!o.activeSelf));
        }
    }
}
#endif
