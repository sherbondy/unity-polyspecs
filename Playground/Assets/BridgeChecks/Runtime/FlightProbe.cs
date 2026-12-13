using UnityEngine;
using PS=UnityEngine.ParticleSystem;

namespace PolySpecs.Checks
{
    public sealed class FlightProbe : MonoBehaviour
    {
        public PS source;
        public int checks, step;
        public Vector3 point, velocity, animated, total;
        public float remaining;
        public PS dormant;

        public void Setup()
        {
            checks=0;
            if(dormant!=null){
                var off=dormant.velocityOverLifetime;
                var force=dormant.forceOverLifetime;
                if(!off.enabled&&off.orbitalY.constant==.25f&&off.speedModifier.constant==2)checks++;
                if(!force.enabled&&force.x.constant==1.25f&&dormant.main.startRotationX.constant==.25f)checks++;
            }
            var go=new GameObject("Tracer");
            source=go.AddComponent<PS>();
            source.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
            var renderer=go.GetComponent<ParticleSystemRenderer>();
            if(renderer!=null&&renderer.renderMode==ParticleSystemRenderMode.Billboard)checks++;
            renderer.alignment=ParticleSystemRenderSpace.View;
            renderer.sortMode=ParticleSystemSortMode.OldestInFront;
            renderer.lengthScale=2.5f;
            renderer.velocityScale=.2f;
            renderer.freeformStretching=true;
            renderer.rotateWithStretchDirection=false;
            renderer.renderMode=ParticleSystemRenderMode.Stretch;
            if(renderer.renderMode==ParticleSystemRenderMode.Stretch&&renderer.lengthScale==2.5f&&
               renderer.freeformStretching&&!renderer.rotateWithStretchDirection&&renderer.meshCount==0)checks++;
            renderer.renderMode=ParticleSystemRenderMode.Billboard;
            var m=source.main;
            m.loop=true;m.playOnAwake=false;m.duration=4;m.startSpeed=0;m.maxParticles=14;
            m.startLifetime=1;m.startSize=.125f;m.startColor=Color.white;
            m.scalingMode=ParticleSystemScalingMode.Hierarchy;m.useUnscaledTime=true;
            if(m.duration==4&&m.maxParticles==14&&m.startSize.constant==.125f&&m.useUnscaledTime)checks++;
            var shape=source.shape;
            shape.shapeType=ParticleSystemShapeType.Circle;
            shape.radius=.3f;shape.arc=180;shape.radiusThickness=.4f;
            shape.position=new Vector3(.5f,.25f,0);shape.scale=new Vector3(.3f,.4f,1);
            if(shape.shapeType==ParticleSystemShapeType.Circle&&Mathf.Abs(shape.arc-180)<.0001f&&
                Mathf.Abs(shape.position.y-.25f)<.0001f&&shape.scale.z==1)checks++;
            shape.enabled=false;
            var em=source.emission;
            em.rateOverTime=0;
            var list=new[]{new PS.Burst(.01f,3),new PS.Burst(.09f,new PS.MinMaxCurve(2),3,.04f)};
            em.SetBursts(list);
            var second=em.GetBurst(1);
            if(em.burstCount==2&&second.cycleCount==3&&second.count.constant==2&&second.probability==1)checks++;
            second.time=.08f;em.SetBurst(1,second);
            var copy=new PS.Burst[2];
            if(em.GetBursts(copy)==2&&copy[1].time==.08f&&copy[0].count.constant==3)checks++;
            source.Simulate(.19f,false,true,false);
            if(source.particleCount==9)checks++;
            em.enabled=false;
            var flip=source.textureSheetAnimation;
            flip.enabled=true;
            flip.mode=ParticleSystemAnimationMode.Grid;
            flip.numTilesX=4;flip.numTilesY=3;
            flip.animation=ParticleSystemAnimationType.SingleRow;
            flip.rowMode=ParticleSystemAnimationRowMode.Custom;
            flip.rowIndex=1;flip.fps=20;
            flip.timeMode=ParticleSystemAnimationTimeMode.FPS;
            if(flip.numTilesX==4&&flip.rowIndex==1&&flip.fps==20&&flip.timeMode==ParticleSystemAnimationTimeMode.FPS)checks++;
        }

        // Eight motion settings, two simulation frames, two sets of axes,
        // three elapsed times. Each call starts from an identical seed.
        public void Sample(int key)
        {
            var t=source.transform;
            var m=source.main;
            var world=key%32>=16;
            var absolute=key%16>=8;
            int mode=key%8;
            source.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
            t.position=new Vector3(.1f,-.2f,.3f);
            t.rotation=Quaternion.Euler(12,70,15);
            m.simulationSpace=world?ParticleSystemSimulationSpace.World:ParticleSystemSimulationSpace.Local;
            var motion=source.velocityOverLifetime;
            motion.enabled=true;
            motion.space=absolute?ParticleSystemSimulationSpace.World:ParticleSystemSimulationSpace.Local;
            motion.x=.2f;motion.y=.15f;motion.z=-.1f;
            motion.orbitalX=mode>=2?.3f:0;
            motion.orbitalY=mode>=3?-.7f:0;
            motion.orbitalZ=mode>=1?1:0;
            motion.orbitalOffsetX=mode>=4?.25f:0;
            motion.orbitalOffsetZ=mode>=4?-.1f:0;
            motion.radial=mode>=3?.75f:0;
            motion.speedModifier=mode==5?2:mode==6?-1:mode==7?0:1;
            var force=source.forceOverLifetime;
            force.enabled=true;force.space=motion.space;
            force.x=.6f;force.y=-.3f;force.z=.4f;
            source.Simulate(0,false,true,false);
            var start=(world?t.position:Vector3.zero)+new Vector3(.65f,.15f,-.2f);
            source.Emit(new PS.EmitParams{position=start,velocity=new Vector3(.2f,.35f,0),randomSeed=872},1);
            source.Simulate(key<32?.025f:key<64?.105f:.31f,false,false,false);
            var hits=new PS.Particle[1];
            source.GetParticles(hits);
            var row=hits[0];
            point=row.position;velocity=row.velocity;animated=row.animatedVelocity;total=row.totalVelocity;remaining=row.remainingLifetime;
        }

        void Start()=>Setup();
        void Update()
        {
            if(step>=96)return;
            Sample(step);
            step++;
        }
    }
}
