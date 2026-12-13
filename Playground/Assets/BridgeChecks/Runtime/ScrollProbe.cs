using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class ScrollProbe : MonoBehaviour
    {
        public const int Cases = 48;
        public ScrollRect scroll;
        public Slider slider;
        public Scrollbar loose;
        public RectTransform panel;
        public int frame, step, checks;
        public bool trace;

        void Configure(int index)
        {
            int item = index % 8, group = index / 8;
            float width = 172 + group * 3, height = 122 + group;
            panel.sizeDelta = new Vector2(width, height);
            scroll.horizontal = group != 5;
            scroll.vertical = group != 4;
            scroll.horizontalScrollbarVisibility = group == 1 ? ScrollRect.ScrollbarVisibility.AutoHide :
                group == 3 || group == 5 ? ScrollRect.ScrollbarVisibility.Permanent : ScrollRect.ScrollbarVisibility.AutoHideAndExpandViewport;
            scroll.verticalScrollbarVisibility = group == 2 ? ScrollRect.ScrollbarVisibility.AutoHide :
                group == 3 || group == 4 ? ScrollRect.ScrollbarVisibility.Permanent : ScrollRect.ScrollbarVisibility.AutoHideAndExpandViewport;
            scroll.horizontalScrollbarSpacing = group == 4 ? -2 : 4;
            scroll.verticalScrollbarSpacing = group == 0 ? 3 : 1;
            float w = item == 0 || item == 2 ? 90 : item == 4 ? width - 4 : item == 6 ? width : width + 74;
            float h = item < 2 ? 74 : item == 5 ? height - 5 : item == 6 ? height : height + 64;
            var content = scroll.content;
            content.anchorMax = item == 7 ? Vector2.one : Vector2.up;
            content.sizeDelta = new Vector2(item == 7 ? 0 : w, h);
            content.anchoredPosition = Vector2.zero;
            scroll.StopMovement();
            var bar = scroll.verticalScrollbar;
            bar.direction = item % 2 == 1 ? Scrollbar.Direction.TopToBottom : Scrollbar.Direction.BottomToTop;
            slider.SetDirection((Slider.Direction)(item % 4), false);
            slider.SetValueWithoutNotify(item * .125f);
            loose.SetDirection((Scrollbar.Direction)(item % 4), false);
            loose.size = .1f + .1f * (item % 5);
            loose.numberOfSteps = (item % 3) == 1 ? 5 : 0;
            loose.SetValueWithoutNotify(item * .125f);
            Canvas.ForceUpdateCanvases();
            scroll.normalizedPosition = new Vector2(.25f,.75f);
            if (scroll.viewport && scroll.horizontalScrollbar && bar && slider.handleRect && slider.fillRect &&
                loose.handleRect && scroll.verticalScrollbarSpacing == (group == 0 ? 3 : 1)) checks++;
        }

        void Update()
        {
            if (frame >= Cases * 4) return;
            if (frame % 4 == 0) Configure(frame / 4);
            frame++;
            if (frame % 4 == 0)
            {
                step = frame / 4;
                if (trace && step == Cases) LensBridge.Send("scroll.result",checks.ToString());
            }
        }
    }

    // Identical authored hierarchy for the Play Mode and signed Lens trials.
    public static class ScrollSetup
    {
        public static ScrollProbe Make(GameObject root)
        {
            var canvas = root.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.WorldSpace;
            var board = root.GetComponent<RectTransform>();
            board.sizeDelta = new Vector2(250,195);
            board.localScale = Vector3.one * .004f;
            RectTransform Item(Transform parent,string name,Vector2 min,Vector2 max,Vector2 pivot,Vector2 size)
            {
                var rt = new GameObject(name,typeof(RectTransform)).GetComponent<RectTransform>();
                rt.SetParent(parent,false);
                rt.anchorMin = min; rt.anchorMax = max;
                rt.pivot = pivot; rt.sizeDelta = size; rt.anchoredPosition = Vector2.zero;
                return rt;
            }
            Image Paint(RectTransform rt,Color color)
            {
                var image = rt.gameObject.AddComponent<Image>();
                image.color = color;
                return image;
            }
            var zero = Vector2.zero;
            var half = Vector2.one * .5f;
            var one = Vector2.one;
            var top = Vector2.up;
            var probe = root.AddComponent<ScrollProbe>();
            var panel = probe.panel = Item(board,"Panel",half,half,half,new Vector2(172,122));
            var view = Item(panel,"Viewport",zero,one,top,zero);
            var content = Item(view,"Content",top,top,top,new Vector2(186,140));
            Paint(view,new Color(.03f,.08f,.16f,1));
            view.gameObject.AddComponent<RectMask2D>();
            for (int i = 0; i < 8; ++i)
            {
                var row = Item(content,"Card "+i,top,top,top,new Vector2(86,15));
                row.anchoredPosition = new Vector2(8 + i * 9,-6 - i * 23);
                Paint(row,new Color(.15f,.3f + i * .08f,.95f - i * .07f,1));
            }
            var scroll = probe.scroll = panel.gameObject.AddComponent<ScrollRect>();
            scroll.viewport = view; scroll.content = content;
            scroll.movementType = ScrollRect.MovementType.Clamped;
            scroll.inertia = false;
            Scrollbar Bar(RectTransform t,Scrollbar.Direction dir)
            {
                Paint(t,new Color(.1f,.14f,.23f,1));
                var thumb = Item(t,t.name+" thumb",zero,one,new Vector2(.4f,.65f),new Vector2(-2,-2));
                var ink = Paint(thumb,new Color(.3f,.95f,.8f,1));
                var bar = t.gameObject.AddComponent<Scrollbar>();
                bar.targetGraphic = ink; bar.handleRect = thumb; bar.direction = dir;
                return bar;
            }
            scroll.horizontalScrollbar = Bar(Item(panel,"Across",zero,Vector2.right,zero,new Vector2(0,12)),Scrollbar.Direction.LeftToRight);
            scroll.verticalScrollbar = Bar(Item(panel,"Down",Vector2.right,one,one,new Vector2(11,0)),Scrollbar.Direction.BottomToTop);
            scroll.horizontalScrollbarVisibility = scroll.verticalScrollbarVisibility = ScrollRect.ScrollbarVisibility.AutoHideAndExpandViewport;
            var meter = Item(board,"Meter",half,half,half,new Vector2(84,14));
            meter.anchoredPosition = new Vector2(-49,-78);
            var fill = Item(meter,"Fill",zero,one,half,new Vector2(0,-4));
            Paint(fill,new Color(1,.55f,.05f,1));
            var knob = Item(meter,"Knob",zero,one,half,new Vector2(8,0));
            var dot = Paint(knob,Color.white);
            probe.slider = meter.gameObject.AddComponent<Slider>();
            probe.slider.targetGraphic = dot; probe.slider.handleRect = knob; probe.slider.fillRect = fill;
            var free = Item(board,"Free",half,half,half,new Vector2(84,14));
            free.anchoredPosition = new Vector2(49,-78);
            probe.loose = Bar(free,Scrollbar.Direction.LeftToRight);
            Canvas.ForceUpdateCanvases();
            return probe;
        }
    }
}
