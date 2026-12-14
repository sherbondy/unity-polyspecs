using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;

namespace PolySpecs.Arcade
{
    /// <summary>A five-stop instrument or spring-loaded switch. XRI supplies
    /// the same moving attachment for a pinch, ray drag or index contact.</summary>
    public sealed class UpdraftControl:XRBaseInteractable
    {
        public enum Instrument { Heading, Lift, Launch, Reset }
        public Instrument kind;
        public Updraft station;
        public Transform moving,goal,halo;
        public GameObject matched;
        public int value;
        public float travel=.18f;
        public int target;
        public float hover,pressure;
        int start;
        float shown;
        bool slider=>kind==Instrument.Lift;
        bool gauge=>kind==Instrument.Lift||kind==Instrument.Heading;

        /// <summary>Set the desired notch. Gold shows the goal and mint confirms a match.</summary>
        public void SetGoal(int stop)
        {
            target=stop;
            if(gauge)Pose(goal,stop);
        }

        /// <summary>Reset a gauge, including the visible needle and cancel position.</summary>
        public void SetValue(int stop)
        {
            value=start=Mathf.Clamp(stop,0,4);
            shown=value;
            if(gauge)Pose(moving,shown);
        }

        void Pose(Transform piece,float stop)
        {
            if(slider)piece.localPosition=new Vector3((stop-2)*travel*.5f,0,0);
            else piece.localRotation=Quaternion.Euler(0,0,(2-stop)*31);
        }

        /// <summary>Keep Reset available even while the balloon is flying.</summary>
        public override bool IsSelectableBy(IXRSelectInteractor interactor)
        {
            if(!base.IsSelectableBy(interactor))return false;
            if(kind==Instrument.Reset)return true;
            if(!station||station.flying||station.complete)return false;
            return kind!=Instrument.Launch||station.Ready;
        }

        protected override void OnSelectEntered(SelectEnterEventArgs args)
        {
            start=value;
            base.OnSelectEntered(args);
        }

        protected override void OnSelectExited(SelectExitEventArgs args)
        {
            base.OnSelectExited(args);
            if(!station)return;
            if(args.isCanceled){
                if(gauge)value=start;
                return;
            }
            if(kind==Instrument.Reset)station.Restart();
            if(kind==Instrument.Launch)station.Launch();
        }

        /// <summary>Read only the active interactor during the Dynamic phase.</summary>
        public override void ProcessInteractable(XRInteractionUpdateOrder.UpdatePhase updatePhase)
        {
            base.ProcessInteractable(updatePhase);
            if(updatePhase!=XRInteractionUpdateOrder.UpdatePhase.Dynamic)return;
            var dt=Mathf.Min(Time.unscaledDeltaTime,.1f);
            if(gauge&&isSelected&&firstInteractorSelecting!=null){
                var attach=firstInteractorSelecting.GetAttachTransform(this);
                var local=transform.InverseTransformPoint(attach.position);
                float next;
                if(slider)next=2+2*local.x/travel;
                else if(local.x*local.x+local.y*local.y<.0004f)next=value;
                else next=2+Mathf.Atan2(local.x,Mathf.Max(.005f,local.y))*Mathf.Rad2Deg/31;
                // A small detent avoids flicker when a hand straddles two stops.
                if(Mathf.Abs(next-value)>.56f)value=Mathf.Clamp(Mathf.RoundToInt(next),0,4);
            }
            hover=Mathf.MoveTowards(hover,isHovered||isSelected?1:0,dt*9);
            pressure=Mathf.MoveTowards(pressure,isSelected?1:0,dt*14);
            halo.gameObject.SetActive(hover>0);
            halo.localScale=Vector3.one*(.94f+.06f*hover+.04f*pressure);
            if(gauge){
                shown=Mathf.Lerp(shown,value,1-Mathf.Exp(-dt*24));
                Pose(moving,shown);
                matched.SetActive(value==target);
            }else moving.localPosition=new Vector3(0,0,.022f*pressure);
        }

        void OnDrawGizmosSelected()
        {
            if(!station)return;
            Gizmos.matrix=transform.localToWorldMatrix;
            Gizmos.color=Color.cyan;
            if(slider)Gizmos.DrawLine(Vector3.left*travel,Vector3.right*travel);
            else Gizmos.DrawWireSphere(Vector3.zero,.14f);
        }
    }
}
