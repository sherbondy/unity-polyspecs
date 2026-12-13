using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class HingeProbe : MonoBehaviour
    {
        public bool trace;
        public int checks,breaks,steps;
        public float threshold,angle,speed;
        public HingeJoint rotor,servo,stop;
        public ConfigurableJoint rail,steer;
        public FixedJoint fixedLink,fuse;
        public CharacterJoint ball;
        public SpringJoint tether;
        public Rigidbody pendulum,dynamicLink;
        public Joint dynamicJoint;

        public void Drive()
        {
            if(steps==0){
                if(fixedLink.GetComponent<Joint>()==fixedLink&&fixedLink.connectedBody)checks++;
                if(rotor.GetComponents<HingeJoint>().Length==1&&rotor.useMotor&&rotor.motor.force>0)checks++;
                if(servo.useSpring&&servo.spring.targetPosition>0&&stop.useLimits)checks++;
                if(rail.xMotion==ConfigurableJointMotion.Free&&rail.yMotion==ConfigurableJointMotion.Locked)checks++;
                if(tether.spring>10&&tether.damper>0&&tether.maxDistance>0)checks++;
                if(ball.lowTwistLimit.limit<0&&ball.swing2Limit.limit>0)checks++;
                dynamicJoint=dynamicLink.gameObject.AddComponent<FixedJoint>();
                dynamicJoint.massScale=.8f;
                if(dynamicJoint.autoConfigureConnectedAnchor&&dynamicJoint is FixedJoint&&dynamicJoint.massScale>.7f)checks++;
                pendulum.AddForce(Vector3.right*.8f,ForceMode.VelocityChange);
                fixedLink.connectedBody.AddForce(new Vector3(.8f,1.6f,.12f),ForceMode.Impulse);
                fixedLink.connectedBody.AddTorque(Vector3.forward*.05f,ForceMode.Impulse);
                stop.GetComponent<Rigidbody>().angularVelocity=Vector3.right*4;
                ball.GetComponent<Rigidbody>().angularVelocity=new Vector3(-3,4,-1.5f);
                tether.GetComponent<Rigidbody>().AddForce(Vector3.right*.25f,ForceMode.VelocityChange);
                fuse.GetComponent<Rigidbody>().AddForce(Vector3.up*2,ForceMode.VelocityChange);
            }
            if(steps==30){
                angle=rotor.angle;speed=rotor.velocity;
                if(Mathf.Abs(angle)>20&&Mathf.Abs(speed)>20)checks++;
                if(rail.transform.position.x>0&&pendulum.position.y>0)checks++;
            }
            if(steps==44){
                JointMotor motor=rotor.motor;
                motor.targetVelocity=-60;rotor.motor=motor;
                JointSpring target=servo.spring;
                target.targetPosition=-15;servo.spring=target;
                JointDrive drive=rail.xDrive;
                drive.positionSpring=16;drive.positionDamper=5;rail.xDrive=drive;
                rail.targetPosition=new Vector3(.25f,0,0);
                steer.targetRotation=Quaternion.Euler(0,-28,0);
            }
            if(steps==60){
                if(rotor.motor.targetVelocity<0&&servo.spring.targetPosition<0)checks++;
                if(rail.xDrive.positionDamper==5&&dynamicJoint.currentForce.magnitude>1)checks++;
            }
            steps++;
        }
        void FixedUpdate()
        {
            if(steps==120&&trace){
                if(breaks==1&&!fuse)checks++;
                LensBridge.Send("hinges.results",checks+" "+breaks+" "+threshold+" "+angle+" "+speed);
            }
            Drive();
        }
        void OnJointBreak(float force){breaks++;threshold=force;}
    }
}
