#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.UI;
using Phase = UnityEngine.InputSystem.TouchPhase;
using Object = UnityEngine.Object;

namespace PolySpecs.Measurements
{
    // The published scenes and behaviours live in Assembly-CSharp. Keep
    // them there. Observations use public scene objects and read-only
    // reflection, and all game input goes through Unity's Input System.
    public sealed class ContactChecks : InputTestFixture
    {
        readonly List<float> values = new();
        int checks;
        Touchscreen panel;
        Keyboard keys;
        public override void Setup()
        {
            // The fixture isolates test events from the host keyboard and
            // resets Unity's binding registry. Preserve the sample's composite.
            var pointer=InputSystem.TryGetBindingComposite("PointerInput");
            base.Setup();
            Assert.NotNull(pointer,"The scene's binding composite was not registered");
            InputSystem.RegisterBindingComposite(pointer,"PointerInput");
            checks=0;
            values.Clear();
        }

        static T Field<T>(object obj, string name) =>
            (T)obj.GetType().GetField(name, BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public).GetValue(obj);
        static T Property<T>(object obj, string name) =>
            (T)obj.GetType().GetProperty(name).GetValue(obj);
        static MonoBehaviour[] All(string type) =>
            Object.FindObjectsByType<MonoBehaviour>()
                .Where(c => c && c.isActiveAndEnabled && c.GetType().Name == type).ToArray();
        static MonoBehaviour One(string type) => All(type).Single();
        static Vector2 ScreenPoint(Component c) => Camera.main.WorldToScreenPoint(c.transform.position);
        static Vector2 Pixel(float x, float y) => new(x*Screen.width, y*Screen.height);
        void Verify(bool value, string label)
        {
            Assert.IsTrue(value, "Observation "+(checks+1)+" / "+label);
            checks++;
            values.Add(1);
        }
        void Touch(int id, Phase phase, Vector2 position)
        {
            InputSystem.QueueStateEvent(panel, new TouchState {
                touchId=id, position=position, phase=phase,
                pressure = phase==Phase.Ended ? 0 : 1
            });
            InputSystem.Update();
        }
        void Keys(params Key[] down)
        {
            InputSystem.QueueStateEvent(keys, new KeyboardState(down));
            InputSystem.Update();
        }
        static IEnumerator ChangeScene(MonoBehaviour target, string expected)
        {
            var click = new PointerEventData(EventSystem.current) {button = PointerEventData.InputButton.Left};
            Assert.IsTrue(ExecuteEvents.Execute(target.gameObject, click, ExecuteEvents.pointerClickHandler));
            for (int i=0; i<120 && SceneManager.GetActiveScene().name!=expected; i++) yield return null;
            Assert.AreEqual(expected, SceneManager.GetActiveScene().name);
            for (int i=0; i<6; i++) yield return null;
            Canvas.ForceUpdateCanvases();
        }
        void BackPosition(MonoBehaviour back)
        {
            var rect = (RectTransform)back.transform;
            var root = back.GetComponentInParent<Canvas>().rootCanvas;
            var p = RectTransformUtility.WorldToScreenPoint(
                root.renderMode==RenderMode.ScreenSpaceOverlay ? null : root.worldCamera,
                rect.TransformPoint(rect.rect.center));
            Verify(p.x>0 && p.x/Screen.width<.15f && p.y/Screen.height>.9f && p.y<Screen.height, "Upper left inset");
            // Match both in units of logical height, independent of the
            // Editor Game view's aspect ratio and the Simulator's window.
            values.Add(p.x/Screen.height);
            values.Add(p.y/Screen.height);
        }
        IEnumerator Draw()
        {
            var c = One("DrawingController");
            var p = One("PointerInputManager");
            var r = One("DrawingRenderer");
            var active = Field<IDictionary>(c,"activeLines");
            var initial = Field<RenderTexture>(r,"background2");
            Touch(33, Phase.Began, Pixel(.29f,.38f));
            Verify(Field<bool>(p,"m_Dragging") && active.Count==1, "Press");
            Verify(active.Contains(33), "Finger identity");
            for (int i=1; i<8; i++)
            {
                yield return null;
                Touch(33, Phase.Moved, Pixel(.29f+i*.035f,.38f+i*.018f));
            }
            var lines = Object.FindObjectsByType<LineRenderer>();
            Verify(lines.Length==1 && lines[0].positionCount==8, "One continuous line");
            Verify(active.Contains(33) && panel.primaryTouch.press.isPressed, "Same contact");
            Touch(33, Phase.Ended, Pixel(.57f,.524f));
            Verify(!Field<bool>(p,"m_Dragging") && active.Count==0, "Release");
            Verify(Field<RenderTexture>(r,"background2")!=initial, "Capture swap");
            yield return null;
            Verify(Object.FindObjectsByType<LineRenderer>().Length==0, "Brush retired");
        }
        IEnumerator Roll()
        {
            var b = One("Ball");
            var input = Field<MonoBehaviour>(b,"inputManager");
            var initial = b.transform.position;
            Keys(Key.W);
            bool grounded = false;
            for (int i=0; i<28; i++) { yield return null; grounded |= Field<bool>(b,"grounded"); }
            Verify(Property<Vector2>(input,"AnalogueValue").y>.95f,"Forward input");
            Verify(b.transform.position.z>initial.z+.15f,"Moving forward");
            Verify(grounded,"Ground contact");
            Keys(Key.W,Key.Space);
            for (int i=0; i<10; i++) yield return null;
            Verify(Property<bool>(input,"PrimaryButtonValue"),"Jump input");
            Verify(b.transform.position.y>initial.y+.13f,"Launch");
            Keys();
            for (int i=0; i<7; i++) yield return null;
            Verify(!Property<bool>(input,"PrimaryButtonValue"),"Jump release");
            Verify(Property<Vector2>(input,"AnalogueValue").y==0,"Stick release");
            bool landed=false;
            for (int i=0; i<67; i++)
            {
                yield return null;
                var pos=b.transform.position;
                if(i>=17 && Field<bool>(b,"grounded") && pos.z>initial.z+1 && pos.y<initial.y+.15f)landed=true;
            }
            Verify(landed,"Landing on the descending track");
        }
        IEnumerator Swipe()
        {
            var c=One("SwipingController");
            MonoBehaviour item=null;
            for(int i=0; i<300 && !item; i++)
            {
                yield return null;
                item=All("Trash").FirstOrDefault(x=>{
                    Vector2 p=ScreenPoint(x);
                    return p.y>=Screen.height*.46f && p.y<Screen.height*.54f && p.x>Screen.width*.27f && p.x<Screen.width*.73f;
                });
            }
            Assert.NotNull(item);
            var kind=Field<object>(item,"trashType");
            var bin=All("Bin").Single(x=>Equals(Field<object>(x,"trashType"),kind));
            var from=ScreenPoint(item);
            var to=ScreenPoint(bin);
            var scoring=One("ScoringController");
            float initial=Field<float>(scoring,"score");
            Touch(34,Phase.Began,from);
            Verify(Field<IDictionary>(c,"swipeMapping").Count==1,"Contact selected the falling object");
            for (int i=1; i<=9; i++)
            {
                yield return null;
                Touch(34,i==9?Phase.Ended:Phase.Moved,Vector2.Lerp(from,to,i/14f));
            }
            Verify(Field<IDictionary>(c,"swipeMapping").Count==0,"Swipe release");
            Verify(Property<bool>(item,"HasFlung"),"Launch");
            for (int i=0; i<36 && item; i++) yield return null;
            Verify(!item,"Object consumed");
            Verify(Field<float>(scoring,"score")==initial+1,"Correct bin");
        }
        IEnumerator Tap()
        {
            MonoBehaviour target=null;
            for(int i=0;i<300 && !target;i++){yield return null;target=All("TapTarget").FirstOrDefault();}
            Assert.NotNull(target);
            float hit=Field<float>(target,"hitTime");
            var deadline=Time.realtimeSinceStartup+8f;
            Assert.That(hit,Is.LessThan(deadline),"Wait for a finite rhythm beat");
            var scoring=One("ScoringController");
            var pointer=One("PointerInputManager");
            // TapTarget uses real time. Drive the real scene up to its beat
            // and timestamp both input events at the source, independently
            // of the number of updates that the Editor took to deliver them.
            // Match the three 60 Hz input ticks between down and up on Lens.
            double press=hit-3.0/60;
            while(Time.realtimeSinceStartupAsDouble<press) yield return null;
            Assert.IsTrue(target,"Target expired before press");
            var point=ScreenPoint(target);
            var start=Field<float>(scoring,"score");
            currentTime=press;
            Touch(35,Phase.Began,point);
            Assert.IsTrue(Field<bool>(pointer,"m_Dragging"),"Expected a touch press");
            do { yield return null; } while(Time.realtimeSinceStartupAsDouble<hit);
            Assert.IsTrue(target,"Target expired before release");
            float delay=Time.realtimeSinceStartup-hit;
            Assert.Less(delay, Field<float>(target,"hitTimeThreshold"),"Late delivery");
            var contact=Physics2D.OverlapPoint(target.transform.position,
                Field<int>(One("TappingController"),"castLayerMask"));
            Assert.IsTrue(contact && contact.gameObject==target.gameObject,
                "A different collider covers this target");
            currentTime=hit;
            Touch(35,Phase.Ended,point);
            yield return null;
            Verify(Field<float>(scoring,"score")>start,"On-time score, release delay "+delay);
            Verify(!Field<bool>(One("PointerInputManager"),"m_Dragging"),"Tap released");
        }

        static MonoBehaviour[] LevelChoices()
        {
            // Unity Test Framework temporarily adds a bootstrap scene to
            // the build list. The game makes one button per scene.
            const string prefix="InitTestScene";
            var choices=All("LevelSelectItem");
            bool Bootstrap(MonoBehaviour item)
            {
                string title=Field<Text>(item,"nameText").text;
                return title.StartsWith(prefix,StringComparison.Ordinal) &&
                    Guid.TryParseExact(title.Substring(prefix.Length),"D",out _) &&
                    Enumerable.Range(0,SceneManager.sceneCountInBuildSettings)
                        .Any(i=>SceneUtility.GetScenePathByBuildIndex(i)=="Assets/"+title+".unity");
            }
            Assert.LessOrEqual(choices.Count(Bootstrap),1);
            var levels=choices.Where(c=>!Bootstrap(c)).ToArray();
            CollectionAssert.AreEquivalent(new[]{"Drawing","Rolling","Swiping","Tapping"},
                levels.Select(c=>Field<Text>(c,"nameText").text).ToArray());
            return levels;
        }

        [UnityTest]
        public IEnumerator OriginalScenes()
        {
            var saved=Time.captureDeltaTime;
            var random=UnityEngine.Random.state;
            try
            {
                Time.captureDeltaTime=1f/60;
                panel=InputSystem.AddDevice<Touchscreen>();
                keys=InputSystem.AddDevice<Keyboard>();
                yield return SceneManager.LoadSceneAsync("Menu");
                for (int i=0;i<6;i++) yield return null;
                foreach (var name in new[]{"Drawing","Rolling","Swiping","Tapping"})
                {
                    if(name=="Tapping")
                    {
                        // Start a new session before switching from simulated
                        // frame time to the sample's realtime input clock.
                        Time.captureDeltaTime=0;
                        InputSystem.RemoveDevice(panel);
                        currentTime=Time.realtimeSinceStartupAsDouble;
                        panel=InputSystem.AddDevice<Touchscreen>();
                    }
                    var items = LevelChoices();
                    Verify(items.Length==4,"Menu choices at "+name+" / "+SceneManager.GetActiveScene().name+
                        ": ["+string.Join(", ", items.Select(c=>Field<Text>(c,"nameText").text))+
                        "] from "+SceneManager.sceneCountInBuildSettings+" scenes");
                    var item=items.Single(c=>Field<Text>(c,"nameText").text==name);
                    // Swiping randomizes the spawn point, velocity and timing.
                    // A second object reaching the gutter during this swipe
                    // subtracts a point from the same counter. Reproduce the
                    // initial conditions without changing the scoring rule.
                    if(name=="Swiping")UnityEngine.Random.InitState(0);
                    yield return ChangeScene(item,name);
                    var back=One("SceneLoadButton");
                    BackPosition(back);
                    switch(name)
                    {
                        case "Drawing":yield return Draw();break;
                        case "Rolling":yield return Roll();break;
                        case "Swiping":yield return Swipe();break;
                        case "Tapping":yield return Tap();break;
                    }
                    // End the emulated touchscreen session with the scene
                    // still live. A value action can retain pressure, radius
                    // or location after the last touch has actually ended.
                    Assert.IsFalse(panel.press.isPressed);
                    InputSystem.ResetDevice(panel, alsoResetDontResetControls:true);
                    yield return null;
                    yield return ChangeScene(back,"Menu");
                }
                Verify(LevelChoices().Length==4,"Returned to menu");
                Debug.Log("Contact checks "+checks+", measurements "+values.Count);
                if(Application.isBatchMode&&Application.productName=="TouchSamples")
                {
                    Directory.CreateDirectory("Builds");
                    using var writer=new BinaryWriter(File.Create("Builds/contact.values"));
                    writer.Write(checks);
                    foreach(float v in values)writer.Write(v);
                }
            }
            finally
            {
                UnityEngine.Random.state=random;
                Time.captureDeltaTime=saved;
                if(keys!=null&&keys.added)InputSystem.RemoveDevice(keys);
                if(panel!=null&&panel.added)InputSystem.RemoveDevice(panel);
            }
        }
    }
}
#endif
