using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class KeyButton : Button
    {
        public int pressed,clicked;
        public string caption="·";
        public Sprite selected;
        protected override void Start()
        {
            base.Start();
            var block=colors;
            block.normalColor=new Color(.7f,.8f,.9f,1f);
            block.colorMultiplier=.8f;
            block.fadeDuration=.12f;
            colors=block;
        }

        public override void OnPointerDown(PointerEventData data)
        {
            base.OnPointerDown(data);
            if(IsInteractable())pressed++;
        }

        public override void OnPointerClick(PointerEventData data)
        {
            if(!IsInteractable())return;
            clicked++;
            image.sprite=selected;
            base.OnPointerClick(data);
        }
    }
}
