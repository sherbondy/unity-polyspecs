using UnityEngine;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Checks
{
    public sealed class DragProbe : MonoBehaviour
    {
        public PS[] emitters;
        public int count,frames;
        public Vector3[] positions,velocity,total;
        public float diameter,limit;
        public Color32 tint;
        public bool manual;
        PS.Particle[] buffer=new PS.Particle[4];

        public void ResetCloud()
        {
            frames=count=0;
            positions=new Vector3[emitters.Length];
            velocity=new Vector3[emitters.Length];
            total=new Vector3[emitters.Length];
            for(int i=0;i<emitters.Length;i++)
            {
                var ps=emitters[i];
                ps.Simulate(0,false,true,false);
                if(i==1){
                    var cap=ps.limitVelocityOverLifetime;
                    cap.enabled=true;
                    cap.dampen=.25f;
                    cap.limit=1;
                    cap.drag=2;
                    cap.multiplyDragByParticleSize=false;
                    cap.multiplyDragByParticleVelocity=true;
                    limit=cap.limit.Evaluate(.4f);
                }
                var p=new PS.EmitParams{
                    startLifetime=5,position=Vector3.zero,
                    startColor=new Color32(50,210,255,255),startSize=.08f,
                    velocity=i==2?new Vector3(.3f,-.4f,0):new Vector3(4,0,0),
                    randomSeed=934u
                };
                ps.Emit(p,1);
                count+=ps.GetParticles(buffer);
                if(i==0){
                    var item=buffer[0];
                    item.startColor=new Color32(255,173,12,255);
                    item.startSize=.12f;
                    buffer[0]=item;
                    ps.SetParticles(buffer,1);
                }
            }
        }

        public void Advance(float delta)
        {
            frames++;
            for(int i=0;i<emitters.Length;i++)
            {
                var ps=emitters[i];
                ps.Simulate(delta,false,false,false);
                int n=ps.GetParticles(buffer,1,0);
                if(n==0)continue;
                var item=buffer[0];
                positions[i]=item.position;
                velocity[i]=item.velocity;
                total[i]=item.totalVelocity;
                if(i==0){
                    diameter=item.GetCurrentSize(ps);
                    tint=item.GetCurrentColor(ps);
                }
            }
        }
        void Start(){if(!manual)ResetCloud();}
        void Update(){if(!manual&&frames<40)Advance(.02f);}
    }
}
