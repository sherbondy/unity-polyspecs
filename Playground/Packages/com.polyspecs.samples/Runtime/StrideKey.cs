using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Arcade
{
    /// <summary>Release a launch key with a pinch or direct poke. A canceled contact never starts a walker.</summary>
    public sealed class StrideKey:XRBaseInteractable
    {
        public StrideSync race;
        public int lane;
        public Transform cap,ring;
        public float lift,depth;
        int stamp=-1;

        protected override void OnSelectExited(SelectExitEventArgs args)
        {
            base.OnSelectExited(args);
            if(!race||args.isCanceled||stamp==Time.frameCount)return;
            stamp=Time.frameCount;
            race.Press(lane);
        }

        public override void ProcessInteractable(XRInteractionUpdateOrder.UpdatePhase phase)
        {
            base.ProcessInteractable(phase);
            if(phase!=XRInteractionUpdateOrder.UpdatePhase.Dynamic||!race)return;
            float dt=Mathf.Min(.1f,Time.unscaledDeltaTime);
            bool cue=lane==0&&!race.mintMoving||lane==1&&race.window.activeSelf||lane==2&&race.complete;
            lift=Mathf.MoveTowards(lift,isHovered||cue?1:0,12*dt);
            depth=Mathf.MoveTowards(depth,isSelected?1:0,18*dt);
            cap.localScale=Vector3.one*(1+.05f*lift-.105f*depth);
            cap.localPosition=Vector3.forward*(.025f*depth-.016f*lift);
            ring.gameObject.SetActive(lift>.02f||depth>.02f);
            ring.localScale=Vector3.one*(cue?1+.026f*Mathf.Sin(Time.time*9):1);
        }
    }
}
