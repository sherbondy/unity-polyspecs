using UnityEngine;
using UnityEngine.XR.Hands;

namespace PolySpecs.XR
{
    /// <summary>Draws an XR Hands skeleton. Missing joints suppress their incident bones.
    /// Each joint is read from XRHandSubsystem in tracking space, then transformed into the scene once.</summary>
    [DisallowMultipleComponent,AddComponentMenu("PolySpecs/XR/Hand Skeleton")]
    public sealed class SpecsHandVisual : MonoBehaviour
    {
        public PolyHands provider;
        public Handedness handedness;
        public Transform trackingOrigin;
        public Transform[] joints,bones;
        public Renderer[] markers;
        public Material measured,inferred;
        public bool showJoints=true,showBones=true,showEstimates=true;
        [Range(.25f,3)] public float thickness=1;
        /// <summary>Number of valid joint poses in the current hand frame, including estimates.</summary>
        public int TrackedCount {get;private set;}
        /// <summary>Number of valid poses reconstructed from nearby landmarks.</summary>
        public int EstimatedCount {get;private set;}
        int available,estimated;
        static void Display(Transform item,bool visible)
        {
            if(item&&item.gameObject.activeSelf!=visible)item.gameObject.SetActive(visible);
        }
        void Clear()
        {
            if(joints!=null)for(int j=0;j<joints.Length;j++)Display(joints[j],false);
            if(bones!=null)for(int j=0;j<bones.Length;j++)Display(bones[j],false);
            TrackedCount=EstimatedCount=available=estimated=0;
        }
        void OnEnable()=>Clear();
        void OnDisable()=>Clear();
        void Link(int index,int a,int b,float width)
        {
            var bone=bones[index];
            bool valid=showBones&&(available&(1<<a))!=0&&(available&(1<<b))!=0;
            if(!valid){Display(bone,false);return;}
            var start=joints[a].position;
            var delta=joints[b].position-start;
            float length=delta.magnitude;
            if(length<.00001f){Display(bone,false);return;}
            Display(bone,true);
            bone.SetPositionAndRotation(start,Quaternion.LookRotation(delta/length));
            bone.localScale=new Vector3(width,width,length);
        }
        void Update()
        {
            var system=provider?provider.Subsystem:null;
            if(system==null||!system.running||!system.TryGetHand(handedness,out var hand)||!hand.isTracked){
                if(TrackedCount!=0)Clear();
                return;
            }
            if(joints==null||bones==null||markers==null||joints.Length!=26||markers.Length!=26||bones.Length!=28)return;
            var source=handedness==Handedness.Left?SpatialSource.Left:SpatialSource.Right;
            var view=Camera.main;
            Quaternion facing=view?view.transform.rotation:Quaternion.identity;
            int previously=estimated,previouslyVisible=available;
            available=estimated=TrackedCount=EstimatedCount=0;
            for(int i=0;i<26;i++)
            {
                var joint=hand.GetJoint(XRHandJointIDUtility.FromIndex(i));
                if((joint.trackingState&XRHandJointTrackingState.Pose)==0||!joint.TryGetPose(out var pose)){
                    Display(joints[i],false);continue;
                }
                TrackedCount++;
                bool estimate=SpecsHands.IsEstimated(source,(HandJoint)i);
                if(estimate){estimated|=1<<i;EstimatedCount++;}
                if((previouslyVisible&(1<<i))==0||((previously^estimated)&(1<<i))!=0)
                    markers[i].sharedMaterial=estimate?inferred:measured;
                bool present=!estimate||showEstimates;
                if(present)available|=1<<i;
                Display(joints[i],present&&showJoints);
                var world=trackingOrigin?trackingOrigin.TransformPoint(pose.position):pose.position;
                joints[i].SetPositionAndRotation(world,facing);
            }
            // Scale with the actual palm, even for tabletop games authored in non-metre units.
            float palm=(available&4097)==4097?Vector3.Distance(joints[0].position,joints[12].position):.09f;
            float width=Mathf.Max(.0002f,palm*.032f)*thickness;
            for(int i=0;i<26;i++)
            {
                if((available&(1<<i))!=0&&showJoints)
                    joints[i].localScale=Vector3.one*(width*(i>0&&i%5==0?2.9f:1.95f));
                if(i==0)continue;
                int parent=i==1||i==2||i%5==1?0:i-1;
                Link(i-1,parent,i,width);
            }
            Link(25,7,12,width*.8f);Link(26,12,17,width*.8f);Link(27,17,22,width*.8f);
        }
    }
}
