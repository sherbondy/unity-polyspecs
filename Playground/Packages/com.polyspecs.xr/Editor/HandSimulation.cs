using System;
using UnityEngine;

namespace PolySpecs.XR.Editor
{
    /// <summary>One synthetic hand for Play Mode input and repeatable XRI integration tests.</summary>
    [Serializable]
    public sealed class HandSimulation
    {
        public SpatialSource side=SpatialSource.Right;
        public bool tracked, direct=true;
        public Vector2 viewport=new Vector2(.5f,.5f);
        [Min(.01f)] public float depth=2.1f;
        [Range(0,1)] public float pinch;
        public Fingers curled;
        public Vector3 euler;
        /// <summary>Mask individual joints to test partial tracking loss.</summary>
        public uint joints=SpecsHands.AllJoints;
        [NonSerialized] Pose[] frame;
        [NonSerialized] bool valid,held;
        [NonSerialized] SpatialSource owner;

        /// <summary>Aim at this world-space point and set the near depth to its plane.</summary>
        public void AimAt(Camera camera,Vector3 worldPoint)
        {
            Vector3 projected=camera.WorldToViewportPoint(worldPoint);
            viewport=new Vector2(Mathf.Clamp01(projected.x),Mathf.Clamp01(projected.y));
            depth=Mathf.Max(camera.nearClipPlane+.001f,projected.z);
        }

        /// <summary>End hover, cancel held items and clear this hand's joint state.</summary>
        public void Release()
        {
            if(valid)SpatialInput.Cancel(owner);
            valid=held=false;
        }

        /// <summary>Feed the current pose before XRI updates. A unit normally represents one meter.</summary>
        public void Submit(Camera camera,float unitsPerMeter=1)
        {
            if(owner!=side)Release();
            if(!camera||!tracked||side==SpatialSource.Touch){Release();return;}
            owner=side;valid=true;
            if(frame==null)frame=new Pose[SpecsHands.JointCount];
            var view=camera.transform;
            int mirror=side==SpatialSource.Right?1:-1;
            var origin=camera.ViewportToWorldPoint(new Vector3(viewport.x,viewport.y,Mathf.Max(camera.nearClipPlane+.001f,depth)));
            var ray=camera.ViewportPointToRay(viewport);
            // The distant ray and fingertip are independent. Keep the resting
            // hand close to the viewer when testing indirect targeting.
            if(!direct)origin=view.position+view.TransformVector(new Vector3(.075f*mirror,-.058f,.30f)*unitsPerMeter);
            var orientation=view.rotation*Quaternion.Euler(euler);
            float flex=Mathf.Clamp01(pinch);
            held=flex>=(held?.55f:.8f);
            void Put(int j,Vector3 pos,Quaternion rot)=>frame[j]=new Pose(pos,rot);
            Put(0,Vector3.zero,Quaternion.identity);
            Put(1,new Vector3(0,.04f,0),Quaternion.identity);
            for(int f=1;f<=4;f++)
            {
                int k=f*5+1;
                bool bend=(curled&(Fingers)(1<<f))!=0;
                float spread=f==1?-7:f==2?-1:f==3?5:13;
                var knuckle=new Vector3((f-2.5f)*.018f*mirror,.079f-(f==4?.012f:f==2?0:.004f),0);
                Put(k,knuckle*.45f,Quaternion.identity);
                var current=knuckle;
                var arc=Quaternion.AngleAxis(-spread*mirror,Vector3.forward);
                float length=f==4?.059f:f==3?.072f:f==2?.082f:.077f;
                for(int j=0;j<4;j++)
                {
                    var rotation=arc*Quaternion.AngleAxis(bend?(j==0?48:j==1?138:213):0,Vector3.right);
                    Put(k+1+j,current,rotation);
                    current+=rotation*Vector3.up*(length*(j==0?.49f:j==1?.29f:.22f));
                }
            }
            var thumb=new Vector3(-.019f*mirror,.024f,0);
            bool bent=(curled&Fingers.Thumb)!=0;
            for(int i=0;i<4;i++)
            {
                float a=(bent?(i==0?-78f:i==1?14f:i==2?104f:112f):-46f+6f*i)*mirror;
                var rotation=Quaternion.AngleAxis(-a,Vector3.forward);
                var meet=Vector3.Lerp(new Vector3(-.019f*mirror,.024f,0),frame[10].position,i/3f);
                meet+=new Vector3(-.024f*mirror,0,.02f)*Mathf.Sin(i*Mathf.PI/3);
                Put(i+2,Vector3.Lerp(thumb,meet,flex),rotation);
                thumb+=rotation*Vector3.up*(i==0?.036f:.026f);
            }
            var offset=frame[10].position;
            for(int i=0;i<frame.Length;i++)
                frame[i]=new Pose(origin+orientation*((frame[i].position-offset)*unitsPerMeter),orientation*frame[i].rotation);
            SpecsHands.Submit(side,frame,joints,2u|(1u<<6)|(1u<<11)|(1u<<16)|(1u<<21));
            bool hit=Physics.Raycast(ray,out var info,Mathf.Infinity,Physics.DefaultRaycastLayers,QueryTriggerInteraction.Collide);
            SpatialInput.Submit(side,direct?SpatialMode.Direct:SpatialMode.Ray,viewport,ray,hit?info.point:ray.GetPoint(2),
                Quaternion.LookRotation(ray.direction,view.up),hit?info.collider.gameObject:null,held,flex);
        }
    }
}
