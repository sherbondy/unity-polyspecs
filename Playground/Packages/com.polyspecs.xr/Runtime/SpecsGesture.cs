using UnityEngine;
using UnityEngine.Events;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Gestures;
using System.Collections.Generic;

namespace PolySpecs.XR
{
    /// <summary>Custom, timed hand shape. Use Entered and Exited or poll Recognized from C#.</summary>
    [AddComponentMenu("PolySpecs/Custom Gesture"),DefaultExecutionOrder(-300)]
    public sealed class SpecsGesture : MonoBehaviour
    {
        public SpatialSource source=SpatialSource.Right;
        [Tooltip("Optional XR Hand Shape or XR Hand Pose. Replaces the extended and curled masks. Pinch and distance limits still apply.")]
        public ScriptableObject shapeOrPose;
        [Tooltip("Override the reference for the pose's target conditions on this gesture only.")]
        public Transform poseTarget;
        readonly XRHandJointsUpdatedEventArgs sample=new XRHandJointsUpdatedEventArgs();
        readonly List<XRHandSubsystem> systems=new List<XRHandSubsystem>();
        XRHandSubsystem provider;
        public Fingers extended=Fingers.Index|Fingers.Middle;
        public Fingers curled=Fingers.Ring|Fingers.Little;
        [Tooltip("Include flexion at the knuckle when matching the finger masks. Useful for a V sign or a relaxed fist.")]
        public bool includeKnuckles;
        [Range(0,1)] public float minPinch;
        [Range(0,1)] public float maxPinch=1;
        [Range(0,.49f)] public float tolerance=.30f;
        [Tooltip("Optional spacing checks in Unity world units. Missing joints never satisfy a check.")]
        public JointDistance[] distances=System.Array.Empty<JointDistance>();
        [Min(0)] public float holdSeconds=.14f;
        [Tooltip("Pause a pending hold across brief classification misses. Loss of hand tracking always clears it.")]
        [Min(0)] public float dropoutSeconds;
        [Min(0)] public float releaseSeconds=.06f;
        public UnityEvent entered=new UnityEvent(),exited=new UnityEvent();
        public bool Recognized {get; private set;}
        /// <summary>Normalized time spent matching a candidate pose. Remains full until the release interval expires.</summary>
        public float HoldProgress=>Recognized?1:holdSeconds>0?Mathf.Clamp01(elapsed/holdSeconds):0;
        float elapsed,missed;
        bool pending;
        /// <summary>Match the current pose without waiting for the dwell interval.</summary>
        public bool MatchesNow()
        {
            if(!SpecsHands.Matches(source,shapeOrPose?0:extended,shapeOrPose?0:curled,minPinch,maxPinch,tolerance,includeKnuckles))return false;
            if(shapeOrPose)
            {
                if(provider==null||!provider.running)
                {
                    systems.Clear();SubsystemManager.GetSubsystems(systems);
                    provider=systems.Find(s=>s.running);
                    if(provider==null)return false;
                }
                sample.hand=source==SpatialSource.Left?provider.leftHand:provider.rightHand;
                if(shapeOrPose is XRHandShape shape){if(!shape.CheckConditions(sample))return false;}
                else if(shapeOrPose is XRHandPose pose&&pose.relativeOrientation!=null)
                {
                    var orientation=pose.relativeOrientation;
                    var previous=orientation.targetTransform;
                    // XRHandPose assets are shared. Never retain a scene reference.
                    try
                    {
                        if(poseTarget)orientation.targetTransform=poseTarget;
                        if(!pose.CheckConditions(sample))return false;
                    }
                    finally{if(poseTarget)orientation.targetTransform=previous;}
                }
                else return false;
            }
            if(distances!=null)foreach(var limit in distances)
                if(!limit.Matches(source))return false;
            return true;
        }
        void Update()
        {
            bool match=MatchesNow();
            // The interval before the first matching frame is not evidence
            // of a held pose. Mirror the runtime's 100 ms frame limit.
            float dt=Mathf.Min(Time.unscaledDeltaTime,.1f);
            if(!match&&!Recognized&&pending&&SpecsHands.IsTracked(source)){
                missed+=dt;
                if(missed<=dropoutSeconds)return;
            }
            if(match==Recognized){pending=false;elapsed=missed=0;return;}
            if(pending&&missed==0)elapsed+=dt;
            pending=true;
            missed=0;
            if(SpecsHands.IsTracked(source)&&elapsed<(match?holdSeconds:releaseSeconds))return;
            pending=false;elapsed=0;Recognized=match;
            if(match)entered.Invoke();else exited.Invoke();
        }
        void OnDisable()
        {
            pending=false;elapsed=missed=0;provider=null;systems.Clear();
            if(Recognized){Recognized=false;exited.Invoke();}
        }
    }

    /// <summary>Inclusive joint separation interval for custom gestures such as a thumb-to-middle pinch.</summary>
    [System.Serializable]
    public struct JointDistance
    {
        public HandJoint first,second;
        [Min(0)] public float minimum,maximum;
        public bool Matches(SpatialSource source)
        {
            if(!SpecsHands.TryGetPose(source,first,out var a)||!SpecsHands.TryGetPose(source,second,out var b))return false;
            float d=Vector3.Distance(a.position,b.position);
            return d>=minimum&&d<=maximum;
        }
    }
}
