#if UNITY_EDITOR
using System.Collections;
using System.IO;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Arcade;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.UIElements;

namespace PolySpecs.Checks
{
    public sealed class SkyDialChecks
    {
        Scene scene;
        RenderTexture target;
        PanelSettings settings;
        UIDocument document;
        const BindingFlags PanelMethods = BindingFlags.Public | BindingFlags.Instance | BindingFlags.NonPublic;

        [UnityTearDown] public IEnumerator Close()
        {
            if (scene.isLoaded) yield return SceneManager.UnloadSceneAsync(scene);
            if (target) Object.Destroy(target);
            if (settings) Object.Destroy(settings);
        }

        void Render(string name)
        {
            var panel = document.rootVisualElement.panel;
            var t = panel.GetType();
            var image = new Texture2D(960, 600, TextureFormat.RGBA32, false);
            var previous = RenderTexture.active;
            try
            {
                RenderTexture.active = target;
                GL.Clear(true, true, Color.clear);
                var repaint = t.GetMethod("Repaint", PanelMethods);
                repaint.Invoke(panel, repaint.GetParameters().Length == 0
                    ? null : new object[] { new Event { type = EventType.Repaint } });
                t.GetMethod("Render", PanelMethods).Invoke(panel, null);
                RenderTexture.active = target;
                image.ReadPixels(new Rect(0, 0, image.width, image.height), 0, 0);
                image.Apply();
                var pixels = image.GetPixels32();
                Assert.Greater(pixels.Count(c => c.g > 190 && c.r < 150), 800, "mint dial");
                Assert.Greater(pixels.Count(c => c.r > 200 && c.b < 130), 800, "gold dial");
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllBytes("Builds/Tests/sky-" + name + ".png", image.EncodeToPNG());
            }
            finally
            {
                RenderTexture.active = previous;
                Object.Destroy(image);
            }
        }

        static void Send(SkyDial.Dial dial, float degrees)
        {
            var rad = degrees * Mathf.Deg2Rad;
            var xy = dial.worldBound.center + 120 * new Vector2(Mathf.Cos(rad), Mathf.Sin(rad));
            var e = new Event { type = EventType.MouseDown, mousePosition = xy, button = 0, clickCount = 1 };
            using (var down = PointerDownEvent.GetPooled(e))
            {
                down.target = dial;
                dial.SendEvent(down);
            }
            Assert.AreEqual(PointerId.mousePointerId, dial.owner);
            Assert.AreEqual(degrees, dial.angle, .1f);
            e.type = EventType.MouseUp;
            using (var up = PointerUpEvent.GetPooled(e))
            {
                up.target = dial;
                dial.SendEvent(up);
            }
            Assert.AreEqual(-1, dial.owner);
        }

        [UnityTest] public IEnumerator PairSignalsAndReset()
        {
            scene = EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Sky Dial/Sky Dial.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            var game = scene.GetRootGameObjects().Select(o => o.GetComponent<SkyDial>()).Single(o => o);
            document = game.GetComponent<UIDocument>();
            var obj = game.gameObject;
            obj.SetActive(false);
            settings = Object.Instantiate(document.panelSettings);
            target = new RenderTexture(960, 600, 24);
            settings.targetTexture = target;
            document.panelSettings = settings;
            obj.SetActive(true);
            yield return null;
            yield return null;
            var root = document.rootVisualElement;
            Assert.AreEqual(game.Left, root.Q<SkyDial.Dial>("West"));
            Assert.AreEqual(244, game.Left.worldBound.center.x, .01f);
            Assert.AreEqual(282, game.Left.worldBound.center.y, .01f);
            Assert.AreEqual(716, game.Right.worldBound.center.x, .01f);
            Render("unity");
            for (int i = 1; i <= 3; i++)
            {
                Send(game.Left, game.Left.goal);
                yield return null;
                Assert.AreEqual(i - 1, game.Score);
                Send(game.Right, game.Right.goal);
                float until = Time.realtimeSinceStartup + 4;
                while (game.Score < i && Time.realtimeSinceStartup < until) yield return null;
                Assert.AreEqual(i, game.Score);
                yield return null;
                Assert.AreEqual(i, root.Q<ProgressBar>().value);
            }
            Assert.AreEqual("All three links complete", root.Q<Label>("Hint").text);
            Render("won");
            var button = root.Q<Button>("Reset");
            using (var click = NavigationSubmitEvent.GetPooled())
            {
                click.target = button;
                button.SendEvent(click);
            }
            yield return null;
            Assert.AreEqual(1, game.Restarts);
            Assert.AreEqual(0, game.Score);
            Assert.IsFalse(game.Left.locked);
        }
    }
}
#endif
