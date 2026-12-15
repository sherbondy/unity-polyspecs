using UnityEngine;

namespace PolySpecs.Arcade
{
    /// <summary>The green walker controls its motion in code. The other uses the Animator default.</summary>
    public sealed class StrideDriver:MonoBehaviour
    {
        public Animator motor;
        public int frames;
        public float distance;

        void OnAnimatorMove()
        {
            frames++;
            var step=motor.deltaPosition;
            distance+=step.magnitude;
            transform.position+=step;
            transform.rotation*=motor.deltaRotation;
        }
    }
}
