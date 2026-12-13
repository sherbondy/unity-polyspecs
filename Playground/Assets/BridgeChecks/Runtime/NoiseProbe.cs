using UnityEngine;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Checks
{
    // Remapping to constants isolates the integration and module settings
    // from a particular implementation of the random field.
    public sealed class NoiseProbe : MonoBehaviour
    {
        public PS source;
        public Vector3 position,velocity,motion;
        public float angle,size,level,frequency;
        public int count,octaves;
        public bool mapped;
        void Start()=>Run();
        public void Run()
        {
            source.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
            var n=source.noise;
            n.enabled=true;n.separateAxes=true;
            n.quality=ParticleSystemNoiseQuality.Medium;
            n.frequency=.5f;n.damping=true;n.scrollSpeed=.17f;
            n.octaveCount=2;n.octaveMultiplier=.55f;n.octaveScale=1.72f;
            n.strengthX=1;n.strengthY=.6f;n.strengthZ=.4f;
            n.remapEnabled=true;n.remapX=.25f;n.remapY=-.25f;n.remapZ=.5f;
            n.positionAmount=1;n.rotationAmount=180;n.sizeAmount=2;
            level=n.strengthYMultiplier;octaves=n.octaveCount;
            frequency=n.frequency;mapped=n.remapEnabled;
            source.Play(false);
            var args=new PS.EmitParams{position=Vector3.zero,velocity=new Vector3(.1f,.2f,0),
                startColor=new Color32(70,231,184,255),startSize=.14f,startLifetime=8};
            source.Emit(args,1);
            source.Simulate(.1f,false,false,false);
            var particles=new PS.Particle[1];
            count=source.GetParticles(particles);
            if(count<1)return;
            var p=particles[0];position=p.position;velocity=p.velocity;
            motion=p.animatedVelocity;angle=p.rotation;size=p.GetCurrentSize(source);
        }
    }
}
