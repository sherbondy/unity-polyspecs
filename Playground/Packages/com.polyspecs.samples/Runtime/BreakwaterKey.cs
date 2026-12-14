using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

namespace PolySpecs.Arcade
{
    /// <summary>Move the key on hover and press. An amber bar lasts as long
    /// as this key has XRI focus, even after the hand has moved on.</summary>
    public sealed class BreakwaterKey:XRBaseInteractable
    {
        public Breakwater harbor;
        public int key;
        public Transform cap;
        public GameObject outline,ring,ready,focusBar;
        public float pressure,hover;
        public int gains,losses;
        int stamp=-1;
        public override bool IsSelectableBy(IXRSelectInteractor hand)
        {
            return base.IsSelectableBy(hand)&&harbor&&(key==5||!harbor.sailing&&(!harbor.won||key==4));
        }
        protected override void OnSelectExited(SelectExitEventArgs args)
        {
            base.OnSelectExited(args);
            if(args.isCanceled||!harbor||stamp==Time.frameCount)return;
            stamp=Time.frameCount;
            harbor.Press(key);
        }
        protected override void OnFocusEntered(FocusEnterEventArgs args)
        {
            base.OnFocusEntered(args);
            gains++;focusBar.SetActive(true);
        }
        protected override void OnFocusExited(FocusExitEventArgs args)
        {
            base.OnFocusExited(args);
            losses++;focusBar.SetActive(isFocused);
        }
        public override void ProcessInteractable(XRInteractionUpdateOrder.UpdatePhase phase)
        {
            base.ProcessInteractable(phase);
            if(phase!=XRInteractionUpdateOrder.UpdatePhase.Dynamic)return;
            bool cue=harbor.hint==key;
            float dt=Mathf.Min(.1f,Time.unscaledDeltaTime);
            pressure=Mathf.MoveTowards(pressure,isSelected?1:0,dt*13);
            hover=Mathf.MoveTowards(hover,isHovered||cue?1:0,dt*9);
            cap.localScale=Vector3.one*(1+hover*.05f-pressure*.09f);
            cap.localPosition=new Vector3(0,0,.018f*pressure-.013f*hover);
            bool lit=hover>.05f||pressure>.05f;
            if(ring.activeSelf!=lit)ring.SetActive(lit);
            if(lit)ring.transform.localScale=Vector3.one*(cue?1+.045f*Mathf.Sin(Time.time*6):1);
        }
    }
}
