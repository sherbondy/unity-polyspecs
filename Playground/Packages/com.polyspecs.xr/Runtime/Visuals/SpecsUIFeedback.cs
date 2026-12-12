using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.XR
{
    /// <summary>Animated hover and contact feedback for a native Unity UI control.
    /// Listen to pointer events on the control, leaving its layout and hit rectangle unchanged.</summary>
    [DisallowMultipleComponent,AddComponentMenu("PolySpecs/XR/Canvas Feedback")]
    public sealed class SpecsUIFeedback : MonoBehaviour,IPointerEnterHandler,IPointerExitHandler,
        IPointerDownHandler,IPointerUpHandler
    {
        public Selectable target;
        public RectTransform outline;
        public Graphic[] accents;
        public Color focusColor=Color.white,pressColor=new Color(1,.82f,.34f);
        public float minimumPress=.115f;
        int hovers,presses;
        float feedback,focus,depth;
        public bool Hovered=>hovers>0;
        public bool Pressed=>presses>0;
        public float FocusAmount=>focus;
        public float PressAmount=>depth;
        public void OnPointerEnter(PointerEventData data)=>hovers++;
        public void OnPointerExit(PointerEventData data)=>hovers=Mathf.Max(0,hovers-1);
        public void OnPointerDown(PointerEventData data)
        {
            if(data.button!=PointerEventData.InputButton.Left||!target||!target.IsInteractable())return;
            presses++;feedback=minimumPress;
        }
        public void OnPointerUp(PointerEventData data)
        {
            if(data.button==PointerEventData.InputButton.Left)presses=Mathf.Max(0,presses-1);
        }
        void OnDisable()
        {
            hovers=presses=0;feedback=focus=depth=0;
            if(outline)outline.gameObject.SetActive(false);
        }
        void LateUpdate()
        {
            if(!outline)return;
            bool available=target&&target.isActiveAndEnabled&&target.IsInteractable();
            float dt=Time.unscaledDeltaTime;
            if(!available){presses=0;feedback=0;}
            bool down=available&&(presses>0||feedback>0);
            bool active=down||available&&hovers>0;
            feedback=Mathf.Max(0,feedback-dt);
            focus=Mathf.MoveTowards(focus,active?1:0,dt*10);
            depth=Mathf.MoveTowards(depth,down?1:0,dt*14);
            if(outline.gameObject.activeSelf!=(focus>0))outline.gameObject.SetActive(focus>0);
            if(focus<=0)return;
            outline.localScale=new Vector3(.89f+.11f*focus-.043f*depth,.75f+.25f*focus-.12f*depth,1);
            var tint=Color.Lerp(focusColor,pressColor,depth);tint.a*=focus;
            for(int i=0;i<accents.Length;i++)accents[i].color=tint;
        }
    }
}
