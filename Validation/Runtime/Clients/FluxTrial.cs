using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.ParticleSystemJobs;
using PS=UnityEngine.ParticleSystem;

// Shift just one group across two overlapping volumes, read the collision
// details and make a second change through SetTriggerParticles.
public sealed class FluxTrial : HallTrial
{
    public PS field;
    public BoxCollider a,b;
    readonly List<PS.Particle> events=new List<PS.Particle>();
    readonly List<Vector4> values=new List<Vector4>();
    readonly PS.Particle[] particles=new PS.Particle[8];
    public struct Deflect : IJobParticleSystemParallelForBatch
    {
        public float distance;
        public void Execute(ParticleSystemJobData data,int start,int count){
            var points=data.positions;
            var velocity=data.velocities;
            var scratch=data.customData1;
            for(int i=start;i<start+count;i++){
                var p=points[i];p.x+=distance*(i%2);points[i]=p;
                var speed=velocity[i];speed.y=.1f*(i+1);velocity[i]=speed;
                scratch[i]=new Vector4(i,data.aliveTimePercent[i],data.inverseStartLifetimes[i],p.x);
            }
        }
    }
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        field=gameObject.AddComponent<PS>();
        var main=field.main;
        main.playOnAwake=false;main.startSize=.05f;main.startLifetime=4;
        main.startSpeed=0;main.maxParticles=16;main.simulationSpace=ParticleSystemSimulationSpace.World;
        field.useAutoRandomSeed=false;field.randomSeed=145;
        var emission=field.emission;emission.rateOverTime=0;
        var shape=field.shape;shape.enabled=false;
        BoxCollider Gate(string label,float x){
            var go=new GameObject(label);go.transform.position=new Vector3(x,0,0);
            var box=go.AddComponent<BoxCollider>();box.size=new Vector3(.4f,1,1);box.isTrigger=true;
            return box;
        }
        a=Gate("Front",1);b=Gate("Back",1.04f);
        var volume=field.trigger;volume.enabled=true;volume.radiusScale=1;
        volume.inside=volume.outside=volume.enter=volume.exit=ParticleSystemOverlapAction.Callback;
        volume.AddCollider(a);volume.AddCollider(b);
        volume.colliderQueryMode=ParticleSystemColliderQueryMode.All;
    }
#endif
    void Record(){
        int n=field.GetParticles(particles);Check(n==5);
        Add(n);
        for(int i=0;i<n;i++){
            var p=particles[i];Add(p.position);Add(p.velocity);
            Add(p.remainingLifetime);Add(p.startSize);
        }
    }
    void Observe(){
        int n=field.GetTriggerParticles(ParticleSystemTriggerEventType.Inside,events,out var hits);
        Add(n);
        for(int i=0;i<n;i++){
            int count=hits.GetColliderCount(i);Add(count);
            for(int k=0;k<count;k++)Add(hits.GetCollider(i,k)==a);
        }
        Add(field.GetTriggerParticles(ParticleSystemTriggerEventType.Outside,events));
        Add(field.GetTriggerParticles(ParticleSystemTriggerEventType.Enter,events));
        Add(field.GetTriggerParticles(ParticleSystemTriggerEventType.Exit,events));
    }
    bool requested,processed,moved,exited;
    void OnParticleTrigger(){
        if(!processed||exited||failure!=null)return;
        try{
            if(moved){
                if(field.GetTriggerParticles(ParticleSystemTriggerEventType.Exit,events)==0)return;
                Check(events.Count==2);
                Observe();
                exited=true;
                return;
            }
            if(field.GetTriggerParticles(ParticleSystemTriggerEventType.Inside,events)==0)return;
            Record();Observe();
            int hits=field.GetTriggerParticles(ParticleSystemTriggerEventType.Inside,events);
            Check(hits==2);
            for(int i=0;i<hits;i++){
                var p=events[i];
                p.startSize=.2f;p.startColor=Color.yellow;p.position+=Vector3.right;
                events[i]=p;
            }
            field.SetTriggerParticles(ParticleSystemTriggerEventType.Inside,events);
            moved=true;
        }catch(Exception ex){Fail(ex);}
    }
    void OnParticleUpdateJobScheduled(){
        if(!requested)return;
        requested=false;
        try{
            new Deflect{distance=1}.ScheduleBatch(field,2);
            processed=true;
        }catch(Exception ex){Fail(ex);}
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            var volume=field.trigger;
            switch(phase){
                case 0:
                    Check(volume.enabled&&volume.colliderCount==2);
                    Check(volume.GetCollider(0)==a&&volume.GetCollider(1)==b);
                    field.Play(false);field.Emit(5);
                    for(int i=0;i<5;i++)values.Add(Vector4.zero);
                    field.SetCustomParticleData(values,ParticleSystemCustomData.Custom1);
                    Record();
                    requested=true;break;
                case 1:
                    if(!processed)return;
                    Check(processed);
                    int n=field.GetCustomParticleData(values,ParticleSystemCustomData.Custom1);
                    Add(n);Check(n==5);
                    for(int i=0;i<n;i++)Add(values[i]);
                    Record();break;
                case 2:
                    if(!exited)return;
                    Check(moved);
                    field.Pause(false);
                    Record();break;
                case 3:
                    volume.RemoveCollider(b);Check(volume.colliderCount==1);
                    volume.SetCollider(0,b);Check(volume.GetCollider(0)==b);
                    volume.AddCollider(a);volume.RemoveCollider(0);
                    Check(volume.colliderCount==1&&volume.GetCollider(0)==a);
                    volume.colliderQueryMode=ParticleSystemColliderQueryMode.One;
                    volume.enabled=false;Check(!volume.enabled);
                    field.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
                    Check(!field.IsAlive());Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
