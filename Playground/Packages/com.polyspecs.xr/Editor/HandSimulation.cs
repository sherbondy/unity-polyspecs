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
            var orientation=view.rotation*Quaternion.Euler(euler)*Quaternion.Euler(-90,0,0);
            float flex=Mathf.Clamp01(pinch);
            held=flex>=(held?.55f:.8f);
            HandFrames.Sample(frame,side==SpatialSource.Left,curled,flex);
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
