using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Lab
{
    // Added to the copy used for Unity Play Mode only.
    [DefaultExecutionOrder(900)]
    public sealed class PathRecording : MonoBehaviour
    {
        public PathSequence subject;
        public readonly List<Vector3> positions = new List<Vector3>();
        public readonly List<float> elapsed = new List<float>();
        public readonly List<float> steps = new List<float>();
        public readonly List<float[]> motes = new List<float[]>();
        readonly ParticleSystem.Particle[] particles=new ParticleSystem.Particle[3];
        float previous;
        void Awake()
        {
            previous=Time.captureDeltaTime;
            Time.captureDeltaTime=1f/60;
        }
        void LateUpdate()
        {
            if(positions.Count>=128)return;
            positions.Add(subject.follower.position);
            elapsed.Add(subject.elapsed);
            steps.Add(Time.deltaTime);
            if(subject.emitter){
                int count=subject.emitter.GetParticles(particles);
                if(count!=3)throw new System.InvalidOperationException("Expected three reference particles");
                foreach(var p in particles){
                    var point=p.position;
                    var speed=p.velocity;
                    motes.Add(new[]{p.randomSeed,1f-p.remainingLifetime/p.startLifetime,
                        point.x,point.y,point.z,speed.x,speed.y,speed.z});
                }
            }
        }
        void OnDestroy(){Time.captureDeltaTime=previous;}
    }
}
