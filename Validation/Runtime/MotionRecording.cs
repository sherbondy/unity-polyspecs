using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Lab
{
    [DefaultExecutionOrder(-950)]
    public sealed class MotionRecording : MonoBehaviour
    {
        public MotionInput input;
        public readonly List<float[]> frames=new List<float[]>();
        public readonly List<float[]> physics=new List<float[]>();
        float saved;

        void Awake(){saved=Time.captureDeltaTime;Time.captureDeltaTime=1f/60f;}
        void OnDisable(){Time.captureDeltaTime=saved;}
        void FixedUpdate()
        {
            if(physics.Count>=181)return;
            var p=input.player.transform;
            var pos=p.position;
            physics.Add(new[]{(float)input.step,pos.x,pos.y,p.localScale.x,(float)input.landings,input.crouches,input.releases});
        }
        void LateUpdate()
        {
            if(frames.Count>=240)return;
            var t=input.pathObject;
            var p=t.position;var r=t.rotation;
            frames.Add(new[]{Time.deltaTime,p.x,p.y,p.z,r.x,r.y,r.z,r.w});
        }
    }
}
