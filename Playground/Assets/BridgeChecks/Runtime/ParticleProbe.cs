using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class ParticleProbe : MonoBehaviour
    {
        public ParticleSystem source;
        public bool loop, playing;
        public int count, callbacks;
        public void Activate()
        {
            source.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
            source.Play(false);
            loop=source.main.loop;
        }
        void Update()
        {
            count=source.particleCount;
            playing=source.isPlaying;
        }
        void OnParticleSystemStopped()=>callbacks++;
    }
}
