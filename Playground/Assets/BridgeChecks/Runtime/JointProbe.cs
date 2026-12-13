using UnityEngine;

namespace PolySpecs.Checks
{
    // Drive a mix of serialised and runtime joints from ordinary Unity code.
    // The editor reference invokes the same step before each isolated solve.
    public sealed class JointProbe : MonoBehaviour
    {
        public HingeJoint2D hinge;
        public SliderJoint2D slider;
        public WheelJoint2D wheel;
        public TargetJoint2D target;
        public FixedJoint2D brace;
        public DistanceJoint2D rope;
        public Rigidbody2D mover;
        public int steps,checks,breaks;
        public bool trace;
        public void Drive()
        {
            if(steps==0){
                var links=hinge.GetComponents<Joint2D>();
                if(links.Length==2&&links[0]==hinge&&links[1]==brace&&!brace.enabled)checks++;
                if(hinge.attachedRigidbody==hinge.GetComponent<Rigidbody2D>()&&!hinge.connectedBody)checks++;
                if(rope.maxDistanceOnly&&Mathf.Abs(rope.distance-1.5f)<.001f)checks++;
                var motor=hinge.motor;motor.motorSpeed=60;hinge.motor=motor;
                hinge.useMotor=true;
                var limits=slider.limits;limits.min=-.75f;limits.max=.75f;slider.limits=limits;
                var suspension=wheel.suspension;suspension.frequency=2.5f;wheel.suspension=suspension;
                if(Mathf.Abs(wheel.suspension.frequency-2.5f)<.001f)checks++;
                var anchor=gameObject.AddComponent<FixedJoint2D>();
                anchor.breakAction=JointBreakAction2D.Disable;
                anchor.breakForce=.01f;
            }
            if(steps==5){
                if(hinge.jointAngle>5&&hinge.jointSpeed>59)checks++;
                if(slider.jointTranslation>.1f&&slider.GetMotorForce(.02f)>=-.1f)checks++;
                if(target.GetReactionForce(.02f).sqrMagnitude>.001f)checks++;
                if(mover.GetPoint(mover.GetRelativePoint(new Vector2(.1f,.2f))).sqrMagnitude<.051f)checks++;
            }
            if(steps==12){
                var motor=hinge.motor;motor.motorSpeed=-40;hinge.motor=motor;
                mover.AddForceAtPosition(new Vector2(0,1.5f),mover.position+Vector2.right*.1f,ForceMode2D.Impulse);
            }
            if(steps==30){
                if(hinge.jointAngle<4&&hinge.jointSpeed<0)checks++;
                if(Mathf.Abs(slider.jointTranslation-.75f)<.04f)checks++;
                if(mover.angularVelocity>0)checks++;
                if(trace)LensBridge.Send("joint.result",checks.ToString()+"/"+breaks.ToString());
            }
            target.target=new Vector2(32+Mathf.Sin(steps*.13f),.5f+Mathf.Cos(steps*.09f));
            steps++;
        }
        void FixedUpdate()=>Drive();
        void OnJointBreak2D(Joint2D joint)
        {
            if(joint.breakAction==JointBreakAction2D.Disable)breaks++;
        }
    }
}
