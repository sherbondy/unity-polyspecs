using UnityEngine;

namespace PolySpecs.Checks
{
    // The Editor reference and the translated FixedUpdate call the same method.
    public sealed class RigidProbe : MonoBehaviour
    {
        public Rigidbody drift,impulse,offCentre,locked,spin,drop,impact,platform,traveller;
        public Collider wall,sensor;
        public Rigidbody[] rotors;
        public PhysicsMaterial pad;
        public int steps,checks,landings,rests,enters,stays,exits,contacts;
        public float upward,normal,largestImpulse;
        public bool trace;

        public void Drive()
        {
            if(steps==0){
                rotors[0].AddTorque(Vector3.one,ForceMode.Force);
                rotors[1].AddTorque(Vector3.one,ForceMode.Impulse);
                rotors[2].AddTorque(Vector3.one,ForceMode.VelocityChange);
                rotors[3].AddTorque(Vector3.one,ForceMode.Acceleration);
                rotors[4].angularVelocity=Vector3.one;
                rotors[4].linearVelocity=Vector3.one;
                if(rotors[4].linearVelocity.y==0&&Mathf.Abs(rotors[4].angularVelocity.x)<.0001f)checks++;
                if(rotors[1].inertiaTensor.x==0&&rotors[1].inertiaTensor.y==3)checks++;
                var t=rotors[2].GetAccumulatedTorque(.02f);
                if(Mathf.Abs(t.x-50f/3)<.001f&&Mathf.Abs(t.y)<.001f&&Mathf.Abs(t.z-12.5f)<.001f)checks++;
                drift.linearVelocity=new Vector3(.5f,.5f,-.25f);
                impulse.AddForce(new Vector3(.6f,.3f,.1f),ForceMode.Impulse);
                offCentre.AddForceAtPosition(Vector3.right*.05f,offCentre.position+Vector3.down*.25f,ForceMode.Impulse);
                locked.AddForce(new Vector3(3,.25f,4),ForceMode.VelocityChange);
                spin.AddRelativeTorque(0,.18f,0,ForceMode.Impulse);
                impact.linearVelocity=Vector3.right*46;
                traveller.linearVelocity=Vector3.right*1.5f;
                if(Mathf.Abs(impulse.GetAccumulatedForce(.02f).x-30)<.001f)checks++;
                if(locked.freezeRotation&&(locked.constraints&RigidbodyConstraints.FreezePositionZ)!=0)checks++;
                if(impact.collisionDetectionMode==CollisionDetectionMode.ContinuousDynamic)checks++;
                if(offCentre.centerOfMass.x>0&&offCentre.inertiaTensor.z>0)checks++;
                if(pad&&Mathf.Abs(pad.dynamicFriction-.37f)<.001f&&wall.sharedMaterial==pad)checks++;
                if(sensor.isTrigger&&sensor.contactOffset>.001f)checks++;
            }
            if(steps==1){
                if(Mathf.Abs(rotors[3].angularVelocity.x-Time.fixedDeltaTime/3)<.0001f)checks++;
                if((rotors[2].angularVelocity-rotors[1].angularVelocity).sqrMagnitude<.000001f)checks++;
            }
            if(steps==30){
                rotors[1].constraints=RigidbodyConstraints.None;
                if(rotors[1].inertiaTensor.x==2)checks++;
                rotors[1].AddTorque(new Vector3(1,1,1),ForceMode.VelocityChange);
            }
            if(steps==2){
                if(spin.GetRelativePointVelocity(Vector3.right).magnitude>0)checks++;
                if(drift.GetPointVelocity(drift.worldCenterOfMass)==drift.linearVelocity)checks++;
            }
            if(steps<40){
                drift.AddForce(Vector3.forward*.5f,ForceMode.Acceleration);
                impulse.AddForce(Vector3.down*.3f,ForceMode.Force);
            }
            if(steps<60)platform.MovePosition(new Vector3(24+steps*.01f,.4f,0));
            if(steps==60){
                impulse.Sleep();
                if(impulse.IsSleeping())checks++;
            }
            if(steps==64){
                impulse.WakeUp();
                impulse.AddRelativeForce(Vector3.up*.8f,ForceMode.VelocityChange);
            }
            if(steps==100)drop.AddForce(Vector3.up*2,ForceMode.VelocityChange);
            steps++;
        }
        void FixedUpdate()
        {
            if(steps==120&&trace){
                if(impact.position.x<29&&impact.linearVelocity.x<.1f)checks++;
                if(landings>=2&&contacts>0&&normal>.999f&&largestImpulse>1)checks++;
                if(enters==1&&exits==1&&stays>1)checks++;
                LensBridge.Send("rigid.results",checks+" "+landings+" "+enters+" "+exits);
            }
            Drive();
        }
        void OnTriggerEnter(Collider other){if(other==sensor)enters++;}
        void OnTriggerStay(Collider other){if(other==sensor)stays++;}
        void OnTriggerExit(Collider other){if(other==sensor)exits++;}
        void OnCollisionStay(Collision hit){rests++;}
        void OnCollisionEnter(Collision hit)
        {
            landings++;
            upward=hit.relativeVelocity.y;
            largestImpulse=Mathf.Max(largestImpulse,hit.impulse.magnitude);
            if(hit.contactCount>0){
                var contact=hit.GetContact(0);
                if(contact.thisCollider&&contact.otherCollider==hit.collider){
                    contacts++;
                    normal=Mathf.Max(normal,contact.normal.y);
                }
            }
        }
    }
}
