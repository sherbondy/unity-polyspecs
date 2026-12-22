using System;
using System.Collections.Generic;
using UnityEngine;
using PS=UnityEngine.ParticleSystem;

// Spark shells carry an independent flash and release a short plume on
// expiry. The game also fires selected charges from managed particles.
public sealed class SkyburstTrial : HallTrial
{
    public PS shell,flash,plume,remote;
    readonly PS.Particle[] buffer=new PS.Particle[64];
#if UNITY_EDITOR
    static PS Emitter(Transform parent,string label,bool local,float life,short count){
        var go=new GameObject(label);go.transform.SetParent(parent,false);
        var ps=go.AddComponent<PS>();
        var main=ps.main;main.duration=1;main.loop=false;main.playOnAwake=false;
        main.simulationSpace=local?ParticleSystemSimulationSpace.Local:ParticleSystemSimulationSpace.World;
        main.startLifetime=life;main.startSize=.5f;main.startSpeed=0;main.startRotation=0;
        main.startColor=new Color(1,1,1,1);main.maxParticles=64;
        ps.useAutoRandomSeed=false;ps.randomSeed=123;
        var shape=ps.shape;shape.enabled=false;
        var emission=ps.emission;emission.rateOverTime=0;
        emission.SetBursts(new[]{new PS.Burst(0,count)});
        return ps;
    }
    public override void Prepare(string assets,Camera camera){
        shell=Emitter(transform,"Rocket",true,.25f,2);
        shell.transform.localPosition=new Vector3(.5f,.25f,1);
        flash=Emitter(shell.transform,"Flash",false,1,3);
        plume=Emitter(shell.transform,"Plume",false,1,4);
        remote=Emitter(shell.transform,"Flares",false,1,2);
        var chain=shell.subEmitters;
        chain.enabled=true;
        chain.AddSubEmitter(flash,ParticleSystemSubEmitterType.Birth,ParticleSystemSubEmitterProperties.InheritNothing,1);
        chain.AddSubEmitter(plume,ParticleSystemSubEmitterType.Death,ParticleSystemSubEmitterProperties.InheritNothing,1);
        chain.AddSubEmitter(remote,ParticleSystemSubEmitterType.Manual,ParticleSystemSubEmitterProperties.InheritNothing,1);
    }
#endif
    void Read(PS emitter){
        int n=emitter.GetParticles(buffer);
        Check(n==emitter.particleCount);
        Add(n);
        var sum=Vector3.zero;float radius=0;
        for(int j=0;j<n;j++){sum+=buffer[j].position;radius+=buffer[j].startSize;}
        Add(sum);Add(radius);
    }
    void Observe(){Read(shell);Read(flash);Read(plume);Read(remote);}
    void Update(){
        if(complete||failure!=null)return;
        try{
            var links=shell.subEmitters;
            var type=ParticleSystemSubEmitterType.Manual;
            switch(phase){
                case 0:
                    Check(links.enabled&&links.subEmittersCount==3);
                    Check(links.GetSubEmitterSystem(0)==flash&&links.GetSubEmitterSystem(1)==plume);
                    Check(links.GetSubEmitterType(2)==type);
                    Add(links.GetSubEmitterEmitProbability(0));
                    shell.Simulate(.125f,true,true,false);
                    Check(shell.particleCount==2&&flash.particleCount==6);
                    Observe();break;
                case 1:
                    shell.Simulate(.25f,true,false,false);
                    Check(shell.particleCount==0&&plume.particleCount==8);
                    Observe();break;
                case 2:
                    shell.Simulate(.125f,true,true,false);
                    int n=shell.GetParticles(buffer);Check(n==2);
                    var p=buffer[1];p.position=Vector3.left;p.startSize=2;
                    links.SetSubEmitterProperties(2,ParticleSystemSubEmitterProperties.InheritSize);
                    Check(links.GetSubEmitterProperties(2)==ParticleSystemSubEmitterProperties.InheritSize);
                    shell.TriggerSubEmitter(2,ref p);
                    shell.TriggerSubEmitter(2,new List<PS.Particle>{buffer[0],p});
                    shell.TriggerSubEmitter(2);
                    Add(p.position);Observe();break;
                case 3:
                    shell.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
                    links.RemoveSubEmitter(2);Check(links.subEmittersCount==2);
                    links.AddSubEmitter(remote,type,ParticleSystemSubEmitterProperties.InheritNothing);
                    links.SetSubEmitterType(2,ParticleSystemSubEmitterType.Death);
                    Check(links.GetSubEmitterType(2)==ParticleSystemSubEmitterType.Death);
                    links.SetSubEmitterType(2,type);
                    links.SetSubEmitterEmitProbability(2,0);
                    shell.Simulate(.0625f,true,true,false);shell.TriggerSubEmitter(2);
                    Check(links.GetSubEmitterEmitProbability(2)==0&&remote.particleCount==0);
                    Observe();break;
                default:
                    shell.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
                    links.RemoveSubEmitter(remote);
                    Check(links.subEmittersCount==2);
                    links.enabled=false;Check(!links.enabled);
                    Observe();Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
