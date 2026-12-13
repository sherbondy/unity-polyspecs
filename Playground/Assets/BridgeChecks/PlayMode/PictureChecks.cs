using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class PictureChecks
    {
        [UnityTest]
        public IEnumerator SpriteOverridesAndControlTransitions()
        {
            var root = new GameObject("Patterns",typeof(RectTransform),typeof(Canvas));
            var atlas = new Texture2D(64,32);
            var badge = Sprite.Create(atlas,new Rect(4,8,24,16),new Vector2(.3f,.7f),100,0,SpriteMeshType.FullRect);
            var trim = Sprite.Create(atlas,new Rect(36,8,24,16),new Vector2(.3f,.7f),125,0,SpriteMeshType.FullRect,new Vector4(5,3,7,4));
            try
            {
                var trial = root.AddComponent<PictureProbe>();
                root.GetComponent<Canvas>().renderMode = RenderMode.WorldSpace;
                trial.panel = new GameObject("Fill",typeof(RectTransform),typeof(Image)).GetComponent<Image>();
                trial.panel.transform.SetParent(root.transform,false);
                trial.panel.type = Image.Type.Filled;
                trial.panel.sprite = trial.badge = badge;
                trial.frame = new GameObject("Border",typeof(RectTransform),typeof(Image)).GetComponent<Image>();
                trial.frame.transform.SetParent(root.transform,false);
                trial.frame.type = Image.Type.Sliced;
                trial.frame.sprite = trial.trim = trim;
                trial.frame.fillCenter = false;
                trial.raw = new GameObject("Pixels",typeof(RectTransform),typeof(RawImage)).GetComponent<RawImage>();
                trial.raw.transform.SetParent(root.transform,false);
                trial.raw.texture = atlas;
                trial.button = trial.frame.gameObject.AddComponent<Button>();
                trial.button.targetGraphic = trial.frame;
                trial.button.transition = Selectable.Transition.SpriteSwap;
                trial.button.spriteState = new SpriteState { highlightedSprite = badge, pressedSprite = trim };
                yield return null;
                Assert.That(trial.checks, Is.GreaterThanOrEqualTo(22));
                yield return new WaitForSecondsRealtime(.6f);
                Assert.That(trial.checks, Is.EqualTo(23));
            }
            finally
            {
                Object.Destroy(root);
                Object.Destroy(badge);
                Object.Destroy(trim);
                Object.Destroy(atlas);
            }
        }
    }
}
