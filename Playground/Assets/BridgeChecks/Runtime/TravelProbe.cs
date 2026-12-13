using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;

namespace PolySpecs.Checks
{
    public sealed class TravelProbe : MonoBehaviour
    {
        public TeleportationAnchor anchor;
        public TeleportationArea area;
        public TeleportationProvider provider;
        public int requested,started,ended;
        public Vector3 last;
        public bool accepted;
        void Start()
        {
            anchor.teleporting.AddListener(OnRequest);
            area.teleporting.AddListener(OnRequest);
            provider.locomotionStarted+=OnStarted;
            provider.locomotionEnded+=OnEnded;
        }
        void OnRequest(TeleportingEventArgs args)
        {
            requested++;last=args.teleportRequest.destinationPosition;
        }
        void OnStarted(LocomotionProvider current)
        {
            if(current.isLocomotionActive)started++;
        }
        void OnEnded(LocomotionProvider current)
        {
            if(current.locomotionState==LocomotionState.Ended)ended++;
            if(started==1&&requested==1&&ended==1)Debug.Log("PolySpecs XRI teleport events PASS");
        }
        public void Queue()
        {
            accepted=provider.QueueTeleportRequest(new TeleportRequest{
                destinationPosition=new Vector3(-3,1,2),destinationRotation=Quaternion.identity,
                requestTime=Time.time,matchOrientation=MatchOrientation.WorldSpaceUp
            });
        }
        void OnDestroy()
        {
            provider.locomotionStarted-=OnStarted;
            provider.locomotionEnded-=OnEnded;
        }
    }
}
