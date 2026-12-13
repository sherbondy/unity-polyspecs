using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Movement;

namespace PolySpecs.Checks
{
    public sealed class ScaledMove : ContinuousMoveProvider
    {
        public float horizontal=.5f;
        public int decisions;
        public bool awake;
        protected override void Awake()
        {
            base.Awake();
            awake=true;
        }
        protected override Vector3 ComputeDesiredMove(Vector2 input)
        {
            decisions++;
            input.x*=horizontal;
            return base.ComputeDesiredMove(input);
        }
    }
}
