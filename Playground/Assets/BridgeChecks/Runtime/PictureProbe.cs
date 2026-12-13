using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    // Deliberately confined to Unity APIs until the optional test report.
    public sealed class PictureProbe : MonoBehaviour
    {
        public Image panel, frame;
        public RawImage raw;
        public Button button;
        public Sprite badge, trim;
        public bool trace;
        public int checks;
        float elapsed;
        bool done;

        void Start()
        {
            if (panel.type == Image.Type.Filled && panel.sprite == badge && panel.overrideSprite == badge) checks++;
            panel.fillMethod = Image.FillMethod.Radial180;
            panel.fillOrigin = (int)Image.Origin180.Top;
            panel.fillAmount = .37f;
            panel.fillClockwise = false;
            if (panel.fillOrigin == 2 && !panel.fillClockwise && panel.fillAmount == .37f) checks++;
            panel.fillMethod = Image.FillMethod.Radial90;
            if (panel.fillOrigin == 0) checks++;
            panel.preserveAspect = true;
            panel.useSpriteMesh = true;
            if (panel.preserveAspect && panel.useSpriteMesh && !panel.hasBorder) checks++;
            panel.useSpriteMesh = false;
            panel.alphaHitTestMinimumThreshold = .43f;
            if (panel.alphaHitTestMinimumThreshold == .43f) checks++;
            panel.overrideSprite = trim;
            if (panel.hasBorder && panel.sprite == badge && panel.overrideSprite == trim) checks++;
            if (panel.pixelsPerUnit == 1.25f && Mathf.Abs(panel.preferredWidth - 19.2f) < .001f) checks++;
            panel.SetNativeSize();
            if (Mathf.Abs(panel.rectTransform.rect.height - 12.8f) < .001f) checks++;
            panel.overrideSprite = null;
            panel.rectTransform.sizeDelta = new Vector2(64,64);

            if (!frame.fillCenter && frame.hasBorder && frame.type == Image.Type.Sliced) checks++;
            frame.pixelsPerUnitMultiplier = -.1f;
            if (frame.pixelsPerUnitMultiplier == .01f) checks++;
            frame.pixelsPerUnitMultiplier = 1.3f;
            frame.type = Image.Type.Tiled;
            frame.fillCenter = true;
            if (frame.fillCenter && Mathf.Abs(frame.preferredHeight - 5.6f) < .001f) checks++;

            var texture = raw.texture;
            if (texture == badge.texture && raw.mainTexture == texture && panel.mainTexture == texture) checks++;
            raw.texture = null;
            if (!raw.texture && raw.mainTexture == Texture2D.whiteTexture) checks++;
            raw.texture = texture;
            raw.uvRect = new Rect(.3f,.6f,.5f,.25f);
            raw.SetNativeSize();
            if (raw.uvRect.y == .6f && raw.rectTransform.rect.size == new Vector2(32,8)) checks++;

            if (button.image == frame && button.targetGraphic == frame && button.transition == Selectable.Transition.SpriteSwap) checks++;
            var sprites = button.spriteState;
            if (sprites.highlightedSprite == badge && sprites.pressedSprite == trim) checks++;
            sprites.disabledSprite = badge;
            if (!button.spriteState.disabledSprite) checks++;
            button.spriteState = sprites;
            button.interactable = false;
            if (frame.overrideSprite == badge && button.spriteState.Equals(sprites)) checks++;
            button.interactable = true;
            if (frame.overrideSprite == trim) checks++;
            var triggers = new AnimationTriggers();
            triggers.selectedTrigger = "Chosen";
            button.animationTriggers = triggers;
            triggers.normalTrigger = "Idle";
            if (button.animationTriggers.normalTrigger == "Idle" && button.animationTriggers.selectedTrigger == "Chosen" &&
                button.animationTriggers.pressedTrigger == "Pressed") checks++;
            button.transition = Selectable.Transition.ColorTint;
            var colors = button.colors;
            colors.fadeDuration = 0;
            colors.disabledColor = new Color(.125f,.3f,.8f,1);
            button.colors = colors;
            button.interactable = false;
            if (frame.canvasRenderer.GetColor().r == .125f) checks++;
            button.interactable = true;
            button.transition = Selectable.Transition.SpriteSwap;
            button.targetGraphic = panel;
            if (button.image == panel) checks++;
            button.image = frame;
        }

        void Update()
        {
            if (done) return;
            elapsed += Time.unscaledDeltaTime;
            panel.fillMethod = Image.FillMethod.Radial360;
            panel.fillAmount = Mathf.Clamp01(elapsed * 1.5f);
            if (elapsed < .4f) return;
            done = true;
            if (button.image == frame && panel.overrideSprite == badge && frame.sprite == trim) checks++;
            panel.fillAmount = .6f;
            if (trace) LensBridge.Send("pictures.result", checks.ToString());
        }
    }
}
