using UnityEngine;
using System.Collections.Generic;

namespace PolySpecs.Checks
{
    public sealed class ParticleHitProbe : MonoBehaviour
    {
        public ParticleSystem source;
        public int messages, hits;
        public GameObject target;
        public Component surface;
        public Vector3 point, normal, velocity;
        readonly List<ParticleCollisionEvent> events = new List<ParticleCollisionEvent>();

        void OnParticleCollision(GameObject other)
        {
            messages++;
            target = other;
            var count = source.GetCollisionEvents(other, events);
            if (count == 0 || count != events.Count || count > source.GetSafeCollisionEventSize()) return;
            hits += count;
            var first = events[0];
            surface = first.colliderComponent;
            point = first.intersection;
            normal = first.normal;
            velocity = first.velocity;
        }
    }
}
