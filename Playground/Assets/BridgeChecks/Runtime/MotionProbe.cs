using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Turning;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Gravity;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Jump;

namespace PolySpecs.Checks
{
    public sealed class MotionProbe : MonoBehaviour
    {
        public ScaledMove step;
        public SnapTurnProvider snap;
        public GravityProvider gravity;
        public JumpProvider jump;
        public TravelLock constraint;
        public int starts,ends;
        public bool jumped;
        void Start()
        {
            step.locomotionStarted+=Begin;
            step.locomotionEnded+=End;
        }
        void Begin(LocomotionProvider p)=>starts++;
        void End(LocomotionProvider p)=>ends++;
        void Update(){jumped|=jump.isJumping;}
        public void Walk(Vector2 input)=>step.leftHandMoveInput.manualValue=input;
        public void Turn(Vector2 input)=>snap.rightHandTurnInput.manualValue=input;
        public void Hop()=>jump.jumpInput.QueueManualState(true,1f);
    }
}
