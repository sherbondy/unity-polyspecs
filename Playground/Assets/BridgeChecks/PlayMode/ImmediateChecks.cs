using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.UIElements;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public class ImmediateChecks
    {
        [UnityTest]
        public IEnumerator OffscreenPanelDeliversMouseToNativeControls()
        {
            var root=new GameObject("Immediate mode");
            var panel=ScriptableObject.CreateInstance<PanelSettings>();
#if UNITY_EDITOR && UNITY_6000_7_OR_NEWER
            IPanel surface=null;
#else
            var texture=new RenderTexture(1280,720,16);
#endif
            try{
                var probe=root.AddComponent<ImmediateProbe>();
                // Give batch editors their own offscreen panel, independent
                // of a visible Game view or the user's editor layout.
                probe.enabled=false;
#if UNITY_EDITOR && UNITY_6000_7_OR_NEWER
                // 6.7 enforces the editor-only IMGUIContainer contract.
                // Host the same controls on an offscreen Editor test panel.
                var type=typeof(IPanel).Assembly.GetType("UnityEngine.UIElements.Panel");
                var create=type.GetMethod("CreateEditorPanel",
                    System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.Public);
                surface=(IPanel)create.Invoke(null,new object[]{panel});
                var host=surface.visualTree;
                host.style.width=1280;host.style.height=720;
#else
                panel.targetTexture=texture;
                var document=root.AddComponent<UIDocument>();
                document.panelSettings=panel;
                var host=document.rootVisualElement;
#endif
                string seen="";Vector2 pointer=Vector2.zero;
                var container=new IMGUIContainer(()=>{
                    var evt=Event.current;
                    evt.mousePosition=pointer;
                    seen+=$"{evt.type}:{evt.mousePosition}/{GUIUtility.hotControl}>";
                    probe.DrawDeck();
                    seen+=GUIUtility.hotControl+" ";
                });
                container.style.position=Position.Absolute;container.style.left=0;container.style.top=0;
                container.style.width=1280;container.style.height=720;
                host.Add(container);
                yield return null;
                Assert.NotNull(container.panel);
                // Batch mode has no window-system cursor. Forward native
                // events at explicit panel coordinates with the Unity 6
                // IMGUIContainer test entry point. This is test-only.
                var handle=typeof(IMGUIContainer).GetMethod("HandleIMGUIEvent",
                    System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance,null,
                    new[]{typeof(Event),typeof(Matrix4x4),typeof(Rect),typeof(System.Action),typeof(bool)},null);
                Assert.NotNull(handle);
                void Click(Vector2 p){
                    pointer=p;
                    foreach(var kind in new[]{EventType.MouseDown,EventType.MouseUp}){
                        var ev=new Event{type=kind,mousePosition=p,button=0,clickCount=1};
                        handle.Invoke(container,new object[]{ev,Matrix4x4.identity,new Rect(0,0,1280,720),container.onGUIHandler,false});
                    }
                }
                Click(new Vector2(110,55));
                Assert.That(probe.frames,Is.GreaterThan(0),"No IMGUI pass");
                Assert.That(probe.last.width,Is.EqualTo(420).Within(1),"No 420 pixel text field");
                Assert.That(probe.level,Is.EqualTo(.25f));
                Assert.That(probe.vertical,Is.EqualTo(1));
                Assert.That(probe.title,Is.EqualTo("Landing"));
                Assert.That(probe.selection,Is.Zero);
                Assert.That(probe.changes,Is.Zero);
                Click(new Vector2(810,250));
                Assert.That(probe.taps,Is.EqualTo(1),container.worldBound+" "+seen);
                Click(new Vector2(470,250));
                Assert.That(probe.show,Is.True);
            }
            finally{
#if UNITY_EDITOR && UNITY_6000_7_OR_NEWER
                surface?.Dispose();
#else
                Object.Destroy(texture);
#endif
                Object.Destroy(root);Object.Destroy(panel);
            }
        }
    }
}
