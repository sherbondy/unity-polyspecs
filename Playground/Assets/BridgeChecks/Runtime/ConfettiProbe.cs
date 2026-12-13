using UnityEngine;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Checks
{
    // The fixture starts with a stopped system. These calls edit the live
    // module handles, write two differently oriented pieces and read them
    // back through Unity's managed particle buffer.
    public sealed class ConfettiProbe : MonoBehaviour
    {
        public PS source;
        public int checks;
        public bool trace;

        public void Prepare()
        {
            checks=0;
            var main=source.main;
            if(main.startRotation3D&&main.startSize3D&&main.maxParticles==50)checks++;
            main.ringBufferMode=ParticleSystemRingBufferMode.LoopUntilReplaced;
            main.ringBufferLoopRange=new Vector2(.25f,.75f);
            if(main.ringBufferMode==ParticleSystemRingBufferMode.LoopUntilReplaced&&
                main.ringBufferLoopRange==new Vector2(.25f,.75f))checks++;
            main.ringBufferMode=ParticleSystemRingBufferMode.Disabled;
            var twist=source.rotationOverLifetime;
            twist.enabled=true;twist.separateAxes=true;
            twist.x=.1f;twist.y=.3f;twist.z=1;
            var size=source.sizeOverLifetime;
            size.enabled=true;size.separateAxes=true;
            size.x=1.1f;size.y=.75f;size.z=1.5f;
            if(twist.enabled&&twist.separateAxes&&twist.y.constant==.3f&&size.z.constant==1.5f)checks++;
            var changes=source.colorBySpeed;
            changes.enabled=true;changes.range=new Vector2(.2f,2);
            changes.color=new PS.MinMaxGradient(Color.white);
            if(changes.range.x==.2f&&changes.color.color.r==1)checks++;
            var clip=source.collision;
            if(clip.enabled&&clip.type==ParticleSystemCollisionType.World&&clip.radiusScale==.5f)checks++;
            clip.enabled=false;clip.bounce=.4f;clip.dampen=.2f;clip.lifetimeLoss=.1f;
            if(!clip.enabled&&clip.bounce.constant==.4f&&clip.dampen.constant==.2f&&clip.lifetimeLoss.constant==.1f)checks++;

            source.Simulate(0,false,true,false);
            var emit=new PS.EmitParams{
                position=new Vector3(-.22f,.12f,0),velocity=Vector3.zero,
                startSize3D=new Vector3(.27f,.14f,.09f),rotation3D=new Vector3(20,30,10),
                startColor=new Color32(255,165,75,255),startLifetime=3,randomSeed=105,meshIndex=0
            };
            source.Emit(emit,1);
            emit.position=new Vector3(.21f,.06f,0);
            emit.rotation3D=new Vector3(-15,10,28);
            emit.startColor=new Color32(60,250,200,255);
            emit.randomSeed=217;
            source.Emit(emit,1);
            source.Simulate(.1f,false,false,false);
            var rows=new PS.Particle[4];
            if(source.GetParticles(rows)==2&&source.particleCount==2)checks++;
            var p=rows[0];
            if(p.randomSeed==105&&p.GetMeshIndex(source)==0&&p.startColor.r==255)checks++;
            if(Vector3.Distance(p.GetCurrentSize3D(source),new Vector3(.297f,.105f,.135f))<.00001f)checks++;
            if(Vector3.Distance(p.angularVelocity3D,new Vector3(.1f,.3f,1)*Mathf.Rad2Deg)<.001f)checks++;
            if(Vector3.Distance(p.rotation3D,new Vector3(20,30,10)+new Vector3(.01f,.03f,.1f)*Mathf.Rad2Deg)<.001f)checks++;
            p.SetMeshIndex(0);
            p.rotation3D=new Vector3(42,-10,15);
            p.startSize3D=new Vector3(.31f,.25f,.12f);
            rows[0]=p;
            source.SetParticles(rows,2);
            if(source.GetParticles(rows)==2&&Vector3.Distance(rows[0].rotation3D,new Vector3(42,-10,15))<.001f&&
                Mathf.Abs(rows[0].GetCurrentSize3D(source).z-.18f)<.00001f)checks++;
            if(trace)LensBridge.Send("confetti.result",checks.ToString());
        }

        void Start()=>Prepare();
    }
}
