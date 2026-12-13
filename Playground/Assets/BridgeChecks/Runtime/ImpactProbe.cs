using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class ImpactProbe : MonoBehaviour
    {
        public int enters, exits, points;
        public float impulse, friction, bounce, separation;
        public Vector2 incoming, atPoint, normal, point;

        void OnCollisionEnter2D(Collision2D hit)
        {
            enters++;
            incoming = hit.relativeVelocity;
            points = hit.contactCount;
            var first = hit.GetContact(0);
            atPoint = first.relativeVelocity;
            normal = first.normal;
            point = first.point;
            friction = first.friction;
            bounce = first.bounciness;
            separation = first.separation;
            impulse = 0;
            for (int i = 0; i < points; ++i)
                impulse += hit.GetContact(i).normalImpulse;
        }

        void OnCollisionExit2D(Collision2D hit) => exits++;
    }
}
