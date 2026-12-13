using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class EffectorProbe : MonoBehaviour
    {
        public AreaEffector2D wind;
        public PointEffector2D pull;
        public BuoyancyEffector2D fluid;
        public SurfaceEffector2D belt;
        public PlatformEffector2D bridge;
        public Rigidbody2D carrier, attracted, floatBox, dryBox, parcel, jumper, falling;
        public bool trace;
        public int step, checks;

        public void Drive()
        {
            if(step==0){
                if(wind.GetComponent<Collider2D>().usedByEffector&&wind.useColliderMask&&wind.colliderMask==-1)checks++;
                if(wind.GetComponent<Effector2D>()==wind)checks++;
                wind.forceMagnitude=5;
                pull.forceMode=EffectorForceMode2D.InverseSquared;
                fluid.surfaceLevel=.15f;
                belt.speed=2;
                bridge.surfaceArc=160;
            }
            if(step==4){
                if(carrier.linearVelocity.x>0&&carrier.linearVelocity.y>0)checks++;
                if(attracted.linearVelocity.x<0)checks++;
                if(floatBox.linearVelocity.y>dryBox.linearVelocity.y)checks++;
                if(parcel.linearVelocity.x>.3f)checks++;
            }
            if(step==20){
                if(jumper.position.y>.7f&&jumper.linearVelocity.y>1)checks++;
                if(falling.position.y>.36f&&Mathf.Abs(falling.linearVelocity.y)<.1f)checks++;
                wind.forceAngle=-5;wind.useGlobalAngle=true;
                pull.distanceScale=1.1f;
                belt.speed=-1;fluid.flowAngle=25;
                bridge.useSideFriction=true;
            }
            if(step==39){
                if(parcel.linearVelocity.x<0&&parcel.position.y>.3f)checks++;
                if(!wind.GetComponent<Collider2D>().isTrigger||!bridge.useOneWay)checks--;
                wind.enabled=false;
                if(!wind.enabled)checks++;
                if(trace)LensBridge.Send("effector.result",checks.ToString());
            }
            step++;
        }
        void FixedUpdate()=>Drive();
    }
}
