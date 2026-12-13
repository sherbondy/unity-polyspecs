using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Transformers;

namespace PolySpecs.Checks
{
    public sealed class TravelLock : XRBaseGrabTransformer
    {
        public int linked,grabs,processed;
        public float height;
        public override void OnLink(XRGrabInteractable target)
        {
            base.OnLink(target);
            linked++;
            height=target.transform.position.y;
        }
        public override void OnGrab(XRGrabInteractable target)
        {
            base.OnGrab(target);
            grabs++;
        }
        public override void Process(XRGrabInteractable target,XRInteractionUpdateOrder.UpdatePhase phase,
            ref Pose pose,ref Vector3 localScale)
        {
            pose.position.y=height;
            pose.rotation=Quaternion.identity;
            localScale.y=.25f;
            processed++;
        }
    }
}
