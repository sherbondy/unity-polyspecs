using PolySpecs.XR;
using UnityEngine;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Gestures;

namespace PolySpecs.Checks
{
    public sealed class GestureProbe : MonoBehaviour
    {
        public XRHandTrackingEvents tracker;
        public XRHandSkeletonDriver rig;
        public XRHandShape shape;
        public XRHandPose pose;
        public SpecsGesture dwell;
        public PoseProfile profile;
        public float[] values=new float[25];
        public Transform tip,target;
        public int count,frame;
        public bool matched,oriented,profileOk;
        void OnEnable()=>tracker.jointsUpdated.AddListener(Record);
        void OnDisable(){if(tracker)tracker.jointsUpdated.RemoveListener(Record);}
        void Start()
        {
            var copy=Instantiate(profile);
            profileOk=profile.other.other==profile&&profile.started&&copy!=profile&&copy.shape==pose.handShape&&
                copy.other==profile.other&&copy.Increment()==6&&profile.Total()==15&&copy.Total()==16;
            Destroy(copy);
            pose.relativeOrientation.targetTransform=target;
            rig.ApplyRootPoseOffset(new Vector3(0,.01f,0));
        }
        void Record(XRHandJointsUpdatedEventArgs args)
        {
            if(!args.hand.isTracked)return;
            count++;
            for(int i=0;i<5;i++){
                int k=i*5;
                var data=args.hand.CalculateFingerShapeUncached((XRHandFingerID)i,XRFingerShapeTypes.All);
                values[k]=data.TryGetFullCurl(out var full)?full:-1;
                values[k+1]=data.TryGetBaseCurl(out var bottom)?bottom:-1;
                values[k+2]=data.TryGetTipCurl(out var end)?end:-1;
                values[k+3]=data.TryGetPinch(out var pinch)?pinch:-1;
                values[k+4]=data.TryGetSpread(out var spread)?spread:-1;
            }
            matched=shape.CheckConditions(args);
            oriented=pose.CheckConditions(args);
        }
        void Update()
        {
            ++frame;
            if(tracker.handedness!=Handedness.Right)return;
            if(frame==4)LensBridge.Send("check.hands","frame");
            if(frame==36)LensBridge.Send("check.hands",
                profileOk&&count>8&&values[5]<.05f&&matched&&oriented&&dwell.Recognized&&tip.position.z>.08f?"PASS":"FAIL");
        }
    }
}
