using UnityEngine;

namespace PolySpecs.Lab
{
    // Send a fixed number of actions to the unchanged 2D character controller.
    // Leave movement integration, collision queries and facing changes to it.
    [DefaultExecutionOrder(150)]
    public sealed class MotionInput : MonoBehaviour
    {
        public CharacterController2D player;
        public Transform pathObject;
        public int step;
        public int landings;
        public int crouches;
        public int releases;

        void FixedUpdate()
        {
            if(step>=180)return;
            step++;
            float input=step<10?0f:step<68?.045f:step<84?0f:step<137?-.055f:0f;
            player.Move(input,step>=14&&step<24,step==38||step==103);
        }

        public void Land()=>landings++;
        public void Crouch(bool active){if(active)crouches++;else releases++;}
    }
}
