using Courtyard.VFX;
using UnityEngine;

namespace PolySpecs.Lab
{
    // Private test harness. This assembly is deliberately outside the SDK.
    public sealed class PathSequence : MonoBehaviour
    {
        public VfxFollowPath controller;
        public Transform follower;
        public ParticleSystem emitter;
        public int frames;
        public Vector3 launch;
        public float elapsed;
        void Start()
        {
            launch=follower.position;
            controller.gameObject.SetActive(true);
            controller.StartFollowers();
            if (emitter)
            {
                emitter.Play();
                var particles=new ParticleSystem.Particle[3];
                for(int i=0; i<3; ++i)
                {
                    particles[i]=new ParticleSystem.Particle{
                        randomSeed=(uint)(15+i), startSize=.042f,
                        startLifetime=2.5f, remainingLifetime=2.5f,
                        startColor=new Color32((byte)(40+i*95),225,(byte)(238-i*85),255),
                        position=launch+Vector3.up*(i-1)*.12f, velocity=Vector3.zero
                    };
                }
                emitter.SetParticles(particles);
            }
        }
        void LateUpdate()
        {
            elapsed+=Time.deltaTime;
            frames++;
        }
    }
}
