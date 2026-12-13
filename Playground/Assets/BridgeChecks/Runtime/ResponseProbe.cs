using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.State;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Checks
{
#pragma warning disable CS0618
    public sealed class ResponseProbe: MonoBehaviour
    {
        public XRInteractableAffordanceStateProvider source;
        public XRInteractorAffordanceStateProvider pointer;
        public XRSimpleInteractable other;
        public int targetState,pointerState,events,changes;
        public float amount;
        public bool rebound;

        public void ScaleChanged(float value)
        {
            events++;
            amount=value;
        }

        public void Toggle()
        {
            if(source.interactableSource is IXRInteractable)
                rebound=source.SetBoundInteractionReceiver(other);
        }

        void Update()
        {
            int next=source.currentAffordanceStateData.Value.stateIndex;
            if(next!=targetState)changes++;
            targetState=next;
            pointerState=pointer.currentAffordanceStateData.Value.stateIndex;
        }
    }
#pragma warning restore CS0618
}
