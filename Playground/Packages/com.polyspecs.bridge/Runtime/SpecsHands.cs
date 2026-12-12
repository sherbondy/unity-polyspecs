using System;
using UnityEngine;
namespace PolySpecs
{
    /// <summary>Joint order matches the dense indices used by Unity XR Hands.</summary>
    public enum HandJoint
    {
        Wrist,Palm,ThumbMetacarpal,ThumbProximal,ThumbDistal,ThumbTip,
        IndexMetacarpal,IndexProximal,IndexIntermediate,IndexDistal,IndexTip,
        MiddleMetacarpal,MiddleProximal,MiddleIntermediate,MiddleDistal,MiddleTip,
        RingMetacarpal,RingProximal,RingIntermediate,RingDistal,RingTip,
        LittleMetacarpal,LittleProximal,LittleIntermediate,LittleDistal,LittleTip
    }
    /// <summary>Bitmask for defining a custom hand shape. Unspecified fingers are ignored.</summary>
    [Flags] public enum Fingers { None=0, Thumb=1, Index=2, Middle=4, Ring=8, Little=16, All=31 }

    /// <summary>Joint positions, orientations, availability and custom finger-shape predicates.</summary>
    public static class SpecsHands
    {
        public const int JointCount=26;
        public const uint AllJoints=(1u<<JointCount)-1;
        static readonly Pose[][] joints={null,new Pose[JointCount],new Pose[JointCount]};
        static readonly uint[] valid=new uint[3],estimated=new uint[3];
        static readonly Fingers[] fingers={Fingers.Thumb,Fingers.Index,Fingers.Middle,Fingers.Ring,Fingers.Little};
        static readonly int[] tips={5,10,15,20,25};
        static bool Hand(SpatialSource source)=>source==SpatialSource.Left||source==SpatialSource.Right;

        /// <summary>Copy an entire hand sample in Unity scene coordinates. Mask bits identify supplied and inferred poses.</summary>
        public static void Submit(SpatialSource source,Pose[] poses,uint validMask=AllJoints,uint estimatedMask=0)
        {
            if(!Hand(source)||poses==null||poses.Length!=JointCount)throw new ArgumentException("Provide 26 poses for a left or right hand.");
            int index=(int)source;
            validMask&=AllJoints;
            for(int i=0;i<JointCount;i++)
            {
                Pose pose=poses[i];
                if(!SpatialInput.Valid(pose.position)||!SpatialInput.Valid(pose.rotation)){validMask&=~(1u<<i);continue;}
                joints[index][i]=new Pose(pose.position,Quaternion.Normalize(pose.rotation));
            }
            valid[index]=validMask;estimated[index]=estimatedMask&validMask;
        }
        /// <summary>Invalidate all joints for one hand.</summary>
        public static void Lost(SpatialSource source){if(Hand(source))valid[(int)source]=estimated[(int)source]=0;}
        /// <summary>True when a wrist and at least one complete tracking sample are available.</summary>
        public static bool IsTracked(SpatialSource source)=>Hand(source)&&(valid[(int)source]&1)!=0;
        /// <summary>Whether the current pose is inferred from other joints.</summary>
        public static bool IsEstimated(SpatialSource source,HandJoint joint)=>
            Hand(source)&&(uint)joint<JointCount&&(estimated[(int)source]&(1u<<(int)joint))!=0;
        /// <summary>Read a pose with validity. A missing joint returns identity and false.</summary>
        public static bool TryGetPose(SpatialSource source,HandJoint joint,out Pose pose)
        {
            pose=Pose.identity;
            if(!Hand(source)||(uint)joint>=JointCount||(valid[(int)source]&(1u<<(int)joint))==0)return false;
            pose=joints[(int)source][(int)joint];return true;
        }
        /// <summary>Normalized finger flexion, or −1 for an unavailable joint or invalid finger.</summary>
        public static float Curl(SpatialSource source,Fingers finger)
        {
            int i=Array.IndexOf(fingers,finger);
            if(i<0)return -1;
            int tip=tips[i];
            if(!TryGetPose(source,(HandJoint)(tip-3),out var start))return -1;
            Vector3 previous=start.position;
            float length=0;
            for(int j=tip-2;j<=tip;j++){
                if(!TryGetPose(source,(HandJoint)j,out var joint))return -1;
                length+=Vector3.Distance(previous,joint.position);previous=joint.position;
            }
            if(length<.00001f)return -1;
            return Mathf.InverseLerp(.96f,.52f,Vector3.Distance(previous,start.position)/length);
        }
        /// <summary>Finger flexion including the large knuckle. Measures the tip direction
        /// relative to its own wrist-to-knuckle axis, independent of hand size and orientation.
        /// Falls back to the measured reach when middle joints are occluded. Returns −1 if
        /// the wrist, knuckle or fingertip is absent, or if the palm has no measurable length.</summary>
        public static float Flexion(SpatialSource source,Fingers finger)
        {
            int i=Array.IndexOf(fingers,finger);
            if(i<0||!TryGetPose(source,HandJoint.Wrist,out var wrist)||
                !TryGetPose(source,(HandJoint)(tips[i]-3),out var baseJoint)||
                !TryGetPose(source,(HandJoint)tips[i],out var tip))return -1;
            var axis=baseJoint.position-wrist.position;
            var fingerVector=tip.position-baseJoint.position;
            if(axis.sqrMagnitude<1e-10f||fingerVector.sqrMagnitude<1e-10f)return -1;
            float forward=Vector3.Dot(axis.normalized,fingerVector.normalized);
            return Mathf.Max(Curl(source,finger),Mathf.InverseLerp(.88f,.03f,forward));
        }

        /// <summary>Require extended and curled finger sets and a pinch-strength interval. Unknown poses never match.</summary>
        public static bool Matches(SpatialSource source,Fingers extended,Fingers curled,float minPinch=0,float maxPinch=1,float tolerance=.3f)
        {
            return Matches(source,extended,curled,minPinch,maxPinch,tolerance,false);
        }
        /// <summary>Optionally include flexion at the knuckle for fingers folded against the palm.</summary>
        public static bool Matches(SpatialSource source,Fingers extended,Fingers curled,float minPinch,float maxPinch,float tolerance,bool includeKnuckles)
        {
            if(!IsTracked(source)||(extended&curled)!=0||((extended|curled)&~Fingers.All)!=0||tolerance<0||tolerance>=.5f)return false;
            float strength=SpatialInput.Get(source).Strength;
            if(strength<minPinch||strength>maxPinch)return false;
            for(int i=0;i<5;i++)
            {
                var digit=(Fingers)(1<<i);
                if(((extended|curled)&digit)==0)continue;
                float curl=includeKnuckles?Flexion(source,digit):Curl(source,digit);
                if(curl<0||((extended&digit)!=0?curl>tolerance:curl<1-tolerance))return false;
            }
            return true;
        }
    }

    /// <summary>Latest valid real-world hit when surface queries are enabled. No hit is assumed when tracking is unavailable.</summary>
    public static class SpecsSurface
    {
        static float updated=-1;
        public static bool Available=>updated>=0&&Time.realtimeSinceStartup-updated<=.25f;
        public static Vector3 Point {get; private set;}
        public static Vector3 Normal {get; private set;}
        public static void Submit(Vector3 point,Vector3 normal)
        {
            if(!SpatialInput.Valid(point)||!SpatialInput.Valid(normal)||normal.sqrMagnitude<.000001f){Clear();return;}
            Point=point;Normal=normal.normalized;updated=Time.realtimeSinceStartup;
        }
        public static void Clear(){updated=-1;Point=Vector3.zero;Normal=Vector3.up;}
    }
}
