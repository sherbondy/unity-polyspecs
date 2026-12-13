using UnityEngine;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Checks
{
    public sealed class SheetProbe : MonoBehaviour
    {
        public PS[] emitters;
        public int step;

        public static void Pose(PS ps,int index)
        {
            int location=index/16;
            int vector=index/4%4;
            int turn=index%4;
            var point=location==0?Vector3.zero:location==1?new Vector3(.8f,0,0):new Vector3(-.35f,.6f,.2f);
            var velocity=vector==0?Vector3.up:vector==1?Vector3.right:vector==2?new Vector3(.7f,1.1f,0):new Vector3(-1,.5f,1);
            var angle=turn==0?Vector3.zero:turn==1?new Vector3(0,0,30):turn==2?new Vector3(30,0,0):new Vector3(10,35,25);
            ps.Simulate(0,false,true,false);
            var p=new PS.EmitParams{
                position=point-velocity*.01f,velocity=velocity,startSize3D=new Vector3(.2f,.4f,.3f),
                rotation3D=angle,startLifetime=1,applyShapeToPosition=false
            };
            ps.Emit(p,1);
            ps.Simulate(.01f,false,false,false);
        }

        void Update()
        {
            if(step>=48)return;
            foreach(var ps in emitters)Pose(ps,step);
            step++;
        }
    }
}
