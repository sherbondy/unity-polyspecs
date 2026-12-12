using PolySpecs.XR;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Checks
{
    public sealed class HandEventsProbe : MonoBehaviour
    {
        public PolyHands driver;
        public XRHandTrackingEvents tracker;
        public XRGrabInteractable grab;
        public SpecsGesture trackingGrip,trackingAction;
        public int acquired,lost,updates,before,events,poses,acquisitions,losses,changes,activations,deactivations;
        public bool tracked;
        public Vector3 wrist,tip;
        void OnEnable()
        {
            var system=driver.Subsystem;
            system.updatedHands+=Hands;
            system.trackingAcquired+=OnAcquire;
            system.trackingLost+=OnLoss;
            tracker.trackingAcquired.AddListener(Found);
            tracker.trackingLost.AddListener(Left);
            tracker.trackingChanged.AddListener(Changed);
            tracker.jointsUpdated.AddListener(Joints);
            tracker.poseUpdated.AddListener(PoseChanged);
            grab.activated.AddListener(Activate);
            grab.deactivated.AddListener(Deactivate);
        }
        void OnDisable()
        {
            if(driver&&driver.Subsystem!=null)
            {
                var system=driver.Subsystem;
                system.updatedHands-=Hands;
                system.trackingAcquired-=OnAcquire;
                system.trackingLost-=OnLoss;
            }
            if(tracker)
            {
                tracker.trackingAcquired.RemoveListener(Found);
                tracker.trackingLost.RemoveListener(Left);
                tracker.trackingChanged.RemoveListener(Changed);
                tracker.jointsUpdated.RemoveListener(Joints);
                tracker.poseUpdated.RemoveListener(PoseChanged);
            }
            if(grab)
            {
                grab.activated.RemoveListener(Activate);
                grab.deactivated.RemoveListener(Deactivate);
            }
        }
        void Hands(XRHandSubsystem subsystem,XRHandSubsystem.UpdateSuccessFlags success,XRHandSubsystem.UpdateType phase)
        {
            if((success&XRHandSubsystem.UpdateSuccessFlags.RightHandJoints)==0)return;
            if(phase==XRHandSubsystem.UpdateType.Dynamic)updates++;else before++;
        }
        void OnAcquire(XRHand hand){if(hand.handedness==Handedness.Right)acquired++;}
        void OnLoss(XRHand hand){if(hand.handedness==Handedness.Right)lost++;}
        void Found(){acquisitions++;}
        void Left(){losses++;}
        void Changed(bool valid){tracked=valid;changes++;}
        void Joints(XRHandJointsUpdatedEventArgs args)
        {
            if(args.subsystem==driver.Subsystem&&args.hand.GetJoint(XRHandJointID.IndexTip).TryGetPose(out var pose)){
                tip=pose.position;events++;
            }
        }
        void PoseChanged(Pose pose){wrist=pose.position;poses++;}
        void Activate(ActivateEventArgs e)
        {
            if(e.interactableObject==grab&&e.interactorObject!=null&&trackingAction.Recognized&&trackingGrip.MatchesNow())activations++;
        }
        void Deactivate(DeactivateEventArgs e){if(e.interactableObject==grab)deactivations++;}
    }
}
