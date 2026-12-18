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
    public sealed class FerryDeskChecks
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
            var image = new Texture2D(1080, 660, TextureFormat.RGBA32, false);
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
                Assert.Greater(pixels.Count(c => c.b > 150 && c.g > 150), 1200, "ticket text or background");
                Assert.Greater(pixels.Count(c => c.r > 200 && c.b < 140), 90, "sun and sail");
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllBytes("Builds/Tests/ferry-" + name + ".png", image.EncodeToPNG());
            }
            finally
            {
                RenderTexture.active = previous;
                Object.Destroy(image);
            }
        }

        static void VerifyInput(VisualElement field)
        {
            var inner = field.Q(className: "unity-base-text-field__input");
            Assert.IsNotNull(inner, field.name);
            var ink = inner.Q<TextElement>().resolvedStyle.color.linear;
            var surface = inner.resolvedStyle.backgroundColor.linear;
            float Luma(Color c) => .2126f * c.r + .7152f * c.g + .0722f * c.b;
            float a = Luma(ink), b = Luma(surface);
            Assert.Greater((Mathf.Max(a, b) + .05f) / (Mathf.Min(a, b) + .05f), 4.5f, field.name);
        }

        static void Press(Button button)
        {
            Assert.IsTrue(button.enabledInHierarchy, button.name);
            using (var click = NavigationSubmitEvent.GetPooled())
            {
                click.target = button;
                button.SendEvent(click);
            }
        }

        [UnityTest] public IEnumerator BookThreeFerriesAndReset()
        {
            scene = EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Ferry Desk/Ferry Desk.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            var game = scene.GetRootGameObjects().Select(o => o.GetComponent<FerryDesk>()).Single(o => o);
            document = game.GetComponent<UIDocument>();
            var obj = game.gameObject;
            obj.SetActive(false);
            settings = Object.Instantiate(document.panelSettings);
            target = new RenderTexture(1080, 660, 24);
            settings.targetTexture = target;
            document.panelSettings = settings;
            obj.SetActive(true);
            yield return new WaitForSecondsRealtime(.35f);

            var panel = document.rootVisualElement.Q("Desk");
            var routes = panel.Q<ListView>("Routes");
            var issue = panel.Q<Button>("Issue");
            var later = panel.Q<Button>("Later");
            var theme = panel.Q<Button>("Theme");
            var passenger = panel.Q<TextField>("Passenger");
            var party = panel.Q<IntegerField>("Party");
            var message = panel.Q<Label>("Message");
            Assert.AreEqual(24, routes.itemsSource.Count);
            Assert.IsFalse(issue.enabledSelf);
            Assert.IsNotNull(routes.GetRootElementForIndex(1));
            Assert.IsNull(routes.GetRootElementForIndex(13));
            Assert.IsTrue(game.Daylight);
            VerifyInput(party);
            Render("unity");
            var earlier = panel.Q<Button>("Earlier");
            var scroll = routes.Q<ScrollView>();
            Assert.IsFalse(earlier.enabledSelf);
            scroll.verticalScroller.ScrollPageDown();
            yield return null;
            Assert.AreEqual(74, scroll.scrollOffset.y, .25f);
            Assert.IsTrue(earlier.enabledSelf);
            scroll.verticalScroller.value = scroll.verticalScroller.highValue;
            yield return null;
            Assert.IsFalse(later.enabledSelf);
            Press(earlier);
            yield return null;
            Assert.AreEqual(scroll.verticalScroller.highValue - 370, scroll.scrollOffset.y, .25f);
            scroll.scrollOffset = Vector2.zero;
            yield return null;
            Assert.IsFalse(earlier.enabledSelf);
            Assert.IsTrue(later.enabledSelf);
            Press(theme);
            yield return null;
            Assert.IsTrue(panel.styleSheets.Contains(game.Daylight));
            Assert.AreEqual("Night", theme.text);
            passenger.value = "Mia";
            yield return null;
            VerifyInput(party);
            VerifyInput(passenger);
            routes.selectedIndex = 0;
            Press(issue);
            Assert.AreEqual("Check the party size", message.text);
            party.value = 2;
            Press(issue);
            Assert.AreEqual("Check the time and stop", message.text);
            Assert.AreEqual(0, game.Score);
            routes.selectedIndex = 1;
            Press(issue);
            Assert.AreEqual(1, game.Score);
            Assert.AreEqual("", passenger.value);
            Assert.AreEqual(1, party.value);
            Press(later);
            yield return null;
            yield return null;
            Assert.IsNotNull(routes.GetRootElementForIndex(8));
            passenger.value = "rio";
            routes.selectedIndex = 8;
            Press(issue);
            Assert.AreEqual(2, game.Score);
            Press(later);
            yield return null;
            yield return null;
            Assert.IsNotNull(routes.GetRootElementForIndex(13));
            Assert.IsNull(routes.GetRootElementForIndex(0));
            passenger.value = "Sol";
            party.value = 3;
            routes.selectedIndex = 13;
            Press(issue);
            yield return new WaitForSecondsRealtime(.35f);
            Assert.IsTrue(game.Complete);
            Assert.AreEqual(3, game.Score);
            Assert.AreEqual("All aboard", message.text);
            Assert.IsFalse(routes.enabledSelf);
            Render("won");
            Press(theme);
            Press(issue);
            yield return null;
            yield return null;
            Assert.AreEqual(0, game.Score);
            Assert.AreEqual(1, game.Restarts);
            Assert.AreEqual(-1, routes.selectedIndex);
            Assert.IsNotNull(routes.GetRootElementForIndex(0));
            Assert.IsFalse(panel.styleSheets.Contains(game.Daylight));
            Assert.IsFalse(issue.enabledSelf);
            Assert.IsTrue(routes.enabledSelf);
        }
    }
}
#endif
