using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class RoadProbe : MonoBehaviour
    {
        public Rigidbody2D roller;
        public HingeJoint2D locked, free;
        public EdgeCollider2D track;
        public WheelJoint2D front;
        public bool trace;
        public int steps, checks;

        public void Drive()
        {
            if (steps == 0)
            {
                if (track.useAdjacentStartPoint && !track.useAdjacentEndPoint) checks++;
                if (track.adjacentStartPoint == new Vector2(-4, 0) && track.adjacentEndPoint == new Vector2(4, 0)) checks++;
                track.useAdjacentStartPoint = false;
                track.adjacentEndPoint = new Vector2(5, 1);
                track.useAdjacentEndPoint = true;
                if (!track.useAdjacentStartPoint && track.useAdjacentEndPoint && track.adjacentEndPoint.y == 1) checks++;
                if (locked.useConnectedAnchor && !free.useConnectedAnchor) checks++;
            }
            if (steps == 10)
            {
                if (locked.attachedRigidbody.linearVelocity == Vector2.zero && locked.attachedRigidbody.position.y > .01f) checks++;
                if (locked.GetMotorTorque(.02f) > 99 && free.reactionForce == Vector2.zero) checks++;
                if (free.jointSpeed > 44 && free.jointSpeed < 46) checks++;
            }
            if (steps == 30)
            {
                locked.attachedRigidbody.constraints = RigidbodyConstraints2D.None;
                var motor = free.motor;
                motor.motorSpeed = -32;
                free.motor = motor;
            }
            if (steps == 60)
            {
                if (locked.jointAngle > 30 && free.jointSpeed < -31) checks++;
                if (Mathf.Abs(roller.position.x - 10) < .001f && Mathf.Abs(roller.position.y + .235f) < .01f) checks++;
                if (Mathf.Abs(front.jointTranslation) < .1f && front.attachedRigidbody.position.y < 0) checks++;
                if (trace) LensBridge.Send("road.result", checks.ToString());
            }
            steps++;
        }

        void FixedUpdate() => Drive();
    }
}
