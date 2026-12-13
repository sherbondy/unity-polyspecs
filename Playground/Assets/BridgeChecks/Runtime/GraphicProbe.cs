using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class GraphicProbe : MonoBehaviour
    {
        public Canvas surface;
        public CanvasGroup outer, inner;
        public Image image;
        public bool trace;
        public int checks;
        float elapsed;
        bool sent;

        void Start()
        {
            var graphic = image.GetComponent<MaskableGraphic>();
            var tint = image.canvasRenderer;
            if (graphic == image && graphic.canvas == surface && tint == image.GetComponent<CanvasRenderer>()) checks++;
            var pad = image.raycastPadding;
            if (pad == new Vector4(10, 20, 15, 25) && image.raycastTarget) checks++;
            image.raycastTarget = false;
            image.raycastPadding = new Vector4(2, -4, -8, 10);
            if (!image.raycastTarget && image.raycastPadding.y == -4 && image.raycastPadding.z == -8) checks++;
            image.raycastTarget = true;
            image.raycastPadding = pad;
            graphic.maskable = false;
            if (!graphic.maskable) checks++;
            graphic.maskable = true;
            var rect = graphic.GetPixelAdjustedRect();
            if (rect.x == -50 && rect.y == -50 && rect.width == 100 && rect.height == 100) checks++;
            image.color = new Color(.1f, .2f, .3f, .4f);
            tint.SetColor(new Color(.8f, .7f, .6f, .3f));
            tint.SetAlpha(.5f);
            Canvas.ForceUpdateCanvases();
            if (tint.GetColor().r == .8f && tint.GetAlpha() == .5f && image.color.a == .4f) checks++;
            if (Mathf.Abs(tint.GetInheritedAlpha() - .15f) < .0001f) checks++;
            inner.ignoreParentGroups = true;
            outer.alpha = 0;
            Canvas.ForceUpdateCanvases();
            if (tint.GetInheritedAlpha() == .25f) checks++;
            outer.alpha = .6f;
            inner.ignoreParentGroups = false;
            inner.enabled = false;
            Canvas.ForceUpdateCanvases();
            if (tint.GetInheritedAlpha() == .6f) checks++;
            inner.enabled = true;
            tint.cull = true;
            if (tint.cull) checks++;
            tint.cull = false;
            graphic.CrossFadeColor(new Color(.4f,.5f,.9f,.1f), 0, true, false);
            if (tint.GetColor().b == .9f && tint.GetAlpha() == .5f) checks++;
            graphic.CrossFadeAlpha(.75f, 0, true);
            if (tint.GetColor().r == .4f && tint.GetAlpha() == .75f) checks++;
            graphic.CrossFadeColor(Color.clear, 0, true, false, false);
            if (tint.GetColor().g == .5f && tint.GetAlpha() == .75f) checks++;
            graphic.CrossFadeColor(new Color(.9f,.8f,.7f,.6f), .08f, true, true);
        }

        void Update()
        {
            if (sent) return;
            elapsed += Time.unscaledDeltaTime;
            if (elapsed < .25f) return;
            sent = true;
            var tint = image.canvasRenderer.GetColor();
            if (tint.r == .9f && tint.a == .6f && image.color.r == .1f) checks++;
            if (trace) LensBridge.Send("graphics.result", checks.ToString());
        }
    }
}
