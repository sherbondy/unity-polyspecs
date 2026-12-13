using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class GraphicChecks
    {
        [UnityTest]
        public IEnumerator GraphicRendererAndCanvasGroupOpacity()
        {
            var root = new GameObject("Nested opacity", typeof(RectTransform), typeof(Canvas), typeof(CanvasGroup));
            try
            {
                var trial = root.AddComponent<GraphicProbe>();
                trial.surface = root.GetComponent<Canvas>();
                trial.surface.renderMode = RenderMode.WorldSpace;
                trial.outer = root.GetComponent<CanvasGroup>();
                trial.outer.alpha = .6f;
                var panel = new GameObject("Nested", typeof(RectTransform), typeof(CanvasGroup));
                panel.transform.SetParent(root.transform, false);
                trial.inner = panel.GetComponent<CanvasGroup>();
                trial.inner.alpha = .25f;
                trial.image = new GameObject("Paint", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
                trial.image.transform.SetParent(panel.transform, false);
                trial.image.raycastPadding = new Vector4(10, 20, 15, 25);
                yield return null;
                Assert.That(trial.checks, Is.GreaterThanOrEqualTo(13));
                yield return new WaitForSecondsRealtime(.4f);
                Assert.That(trial.checks, Is.EqualTo(14));
            }
            finally
            {
                Object.Destroy(root);
            }
        }
    }
}
