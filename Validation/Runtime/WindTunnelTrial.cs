#if UNITY_6000_7_OR_NEWER
using System;
using UnityEngine;
using PS=UnityEngine.ParticleSystem;

// Both players use the same component. Only the external recorders read
// the public arrays after each stage has finished.
public sealed class WindTunnelTrial : MonoBehaviour
{
    public ParticleSystemForceField authored;
    public Light source;
    public int stage,checks,count;
    public string failure;
    public float[] samples=new float[6400];
    public int[] sections=new int[24];
    public bool complete;

    ParticleSystemForceField field,side;
    PS air;
    PS.Particle[] one=new PS.Particle[1];
    Vector3[] locations=new Vector3[]{
        Vector3.zero,new Vector3(1,0,0),new Vector3(-1,-1,0),new Vector3(1,0,-1),new Vector3(0,0,-2),
        new Vector3(0,0,2),new Vector3(0,-2,0),new Vector3(0,2,0),new Vector3(2,2,2),
        new Vector3(3,3,3),new Vector3(4,0,0),new Vector3(0,0,6)};

    void Number(float x){
        if(float.IsNaN(x)||float.IsInfinity(x))throw new InvalidOperationException("nonfinite measurement");
        samples[count++]=x;
    }
    void Flag(bool value){Number(value?1:0);}
    void Point(Vector3 a){Number(a.x);Number(a.y);Number(a.z);}
    void Need(bool value,string message){
        if(!value)throw new InvalidOperationException(message);
        ++checks;
    }
    PS Emitter(string name){
        var ps=new GameObject(name).AddComponent<PS>();
        ps.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
        var main=ps.main;
        main.playOnAwake=false;main.startSpeed=0;main.startLifetime=8;main.gravityModifier=0;
        var shape=ps.shape;shape.enabled=false;
        var emission=ps.emission;emission.enabled=false;
        return ps;
    }
    void Influence(){
        var x=air.externalForces;
        Flag(x.enabled);Number(x.influenceCount);Number((int)x.influenceFilter);Number(x.influenceMask.value);
        Flag(x.IsAffectedBy(field));Flag(x.IsAffectedBy(side));
        for(int i=0;i<x.influenceCount;i++){
            var f=x.GetInfluence(i);
            Need(f==field||f==side,"foreign force field");
            Number(f==field?1:2);
        }
    }
    void Setup(){
        Need(authored&&source,"authored references");
        field=authored;
        Number(field.startRange);Number(field.endRange);Number(field.length);
        Number(field.directionX.constant);Number(field.gravity.constant);Number(field.rotationAttraction.constant);
        var other=new GameObject("Side wind");
        other.layer=24;
        side=other.AddComponent<ParticleSystemForceField>();
        side.directionY=3;
        air=Emitter("Flight");
        var main=air.main;main.simulationSpace=ParticleSystemSimulationSpace.World;
        var ext=air.externalForces;
        ext.influenceMask=1<<25;Influence();
        ext.enabled=true;Influence();
        ext.AddInfluence(side);Influence();
        ext.influenceFilter=ParticleSystemGameObjectFilter.List;Influence();
        side.enabled=false;Influence();
        side.enabled=true;
        ext.influenceFilter=ParticleSystemGameObjectFilter.LayerMaskAndList;Influence();
        ext.SetInfluence(0,field);Influence();
        ext.RemoveInfluence(0);Influence();
        ext.AddInfluence(field);ext.AddInfluence(side);
        ext.RemoveInfluence(field);Influence();
        ext.RemoveAllInfluences();Influence();
        ext.multiplierCurve=new PS.MinMaxCurve(1f,4f);ext.multiplier=3f;
        Number(ext.multiplierCurve.constantMin);Number(ext.multiplierCurve.constantMax);
        ext.influenceFilter=ParticleSystemGameObjectFilter.LayerMask;
        ext.multiplierCurve=1f;
        field.startRange=0;field.endRange=4;field.length=2;
        field.directionX=2;field.directionY=0;field.directionZ=0;
        field.rotationAttraction=0;field.gravity=1;field.rotationSpeed=0;field.drag=0;
    }
    void Shot(Vector3 position,Vector3 speed,float size,float dt){
        air.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
        air.randomSeed=41;
        air.Simulate(0,false,true,false);
        air.Emit(new PS.EmitParams {position=position,velocity=speed,startLifetime=8,startSize=size,randomSeed=691},1);
        air.Simulate(dt,false,false,false);
        Need(air.GetParticles(one)==1,"missing tracer");
        Point(one[0].position);Point(one[0].velocity);Point(one[0].totalVelocity);Number(one[0].remainingLifetime);
    }
    void Measure(int row){
        if(row<=3)field.shape=(ParticleSystemForceFieldShape)row;
        if(row==4){field.shape=ParticleSystemForceFieldShape.Sphere;field.startRange=1.5f;}
        if(row==5){
            field.startRange=0;
            field.directionX=new PS.MinMaxCurve(4,AnimationCurve.Linear(0,0,1,1));
        }
        if(row==6){
            field.transform.rotation=Quaternion.Euler(0,90,0);
            field.transform.localScale=new Vector3(2,2,2);
        }
        if(row==7){
            field.transform.rotation=Quaternion.identity;
            field.transform.localScale=Vector3.one;
            field.directionX=0;
            field.gravity=4;
        }
        if(row>=7&&row<=9)field.gravityFocus=(row-7)*.5f;
        if(row==10){
            field.gravity=0;field.drag=2;
            for(int i=0;i<4;i++){
                field.multiplyDragByParticleSize=(i&1)!=0;
                field.multiplyDragByParticleVelocity=(i&2)!=0;
                var v=new Vector3(3,4,0);
                Shot(Vector3.zero,v,2,.01f);
                Shot(Vector3.zero,v,2,.05f);
                Shot(Vector3.zero,v,2,.125f);
            }
            return;
        }
        if(row>10){
            field.drag=0;
            field.rotationSpeed=row==12?0:2;
            field.rotationAttraction=row==11?0:3;
        }
        foreach(var at in locations)Shot(at,Vector3.zero,1,.125f);
    }
    void Lighting(){
        var lights=air.lights;
        lights.light=source;lights.enabled=true;
        lights.ratio=.75f;lights.maxLights=5;
        lights.useRandomDistribution=false;lights.useParticleColor=true;lights.sizeAffectsRange=true;lights.alphaAffectsIntensity=true;
        lights.range=new PS.MinMaxCurve(1.5f,AnimationCurve.Linear(0,1,1,2));
        lights.intensity=new PS.MinMaxCurve(2.5f,AnimationCurve.Linear(0,1,1,0));
        Need(lights.light==source&&lights.enabled,"light references");
        Number(lights.ratio);Number(lights.maxLights);
        Flag(lights.useRandomDistribution);Flag(lights.useParticleColor);
        Flag(lights.sizeAffectsRange);Flag(lights.alphaAffectsIntensity);
        Number(lights.rangeMultiplier);Number(lights.intensityMultiplier);
        lights.rangeMultiplier=3;lights.intensityMultiplier=2;
        Number(lights.range.Evaluate(.25f));Number(lights.intensity.Evaluate(.75f));
        field.gravity=0;field.drag=0;field.rotationAttraction=0;field.rotationSpeed=0;
        air.Emit(new PS.EmitParams {position=Vector3.one,startLifetime=5,startSize=.1f,startColor=Color.yellow},6);
        air.Simulate(.125f,false,false,false);
        Need(air.particleCount==7,"illuminated particle count");
        lights.enabled=false;
    }
    void Playback(){
        var timer=Emitter("Clock");
        var main=timer.main;
        var emission=timer.emission;
        var size=timer.sizeOverLifetime;
        var rotation=timer.rotationOverLifetime;
        main.duration=.5f;main.startDelay=.25f;main.startLifetime=3;
        emission.enabled=true;emission.rateOverTime=16;
        timer.randomSeed=4711;
        Flag(timer.has3DParticleRotations);Flag(timer.hasNonUniformParticleSizes);
        main.startRotation3D=true;main.startSize3D=true;
        Flag(timer.has3DParticleRotations);Flag(timer.hasNonUniformParticleSizes);
        main.startRotation3D=false;main.startSize3D=false;
        size.separateAxes=true;size.enabled=true;rotation.separateAxes=true;rotation.enabled=true;
        Flag(timer.has3DParticleRotations);Flag(timer.hasNonUniformParticleSizes);
        size.enabled=false;rotation.enabled=false;
        for(int k=0;k<10;k++){
            timer.Simulate(.125f,false,k==0,false);
            Number(timer.time);Number(timer.totalTime);Number(timer.particleCount);
        }
        var saved=timer.GetPlaybackState();
        var before=new PS.Particle[64];var after=new PS.Particle[64];var again=new PS.Particle[64];
        int stored=timer.GetParticles(before);
        timer.Simulate(.375f,false,false,false);
        int countAfter=timer.GetParticles(after);
        timer.SetPlaybackState(saved);
        Number(timer.particleCount);Number(timer.time);Number(timer.totalTime);
        timer.SetParticles(before,stored);
        timer.Simulate(.375f,false,false,false);
        Need(timer.GetParticles(again)==countAfter&&countAfter>stored,"emission replay");
        Need(again[countAfter-1].randomSeed==after[countAfter-1].randomSeed,"random state");
        Number(timer.particleCount);Number(timer.time);Number(timer.totalTime);
        timer.AllocateAxisOfRotationAttribute();
        timer.AllocateCustomDataAttribute(ParticleSystemCustomData.Custom1);
    }
    void CustomFrame(){
        var stars=Emitter("Stars");
        var pole=new GameObject("Pole").transform;
        pole.position=new Vector3(2,0,-1);pole.rotation=Quaternion.Euler(0,90,0);pole.localScale=Vector3.one*2;
        var owner=stars.transform;
        owner.position=new Vector3(3,1,5);
        owner.rotation=Quaternion.Euler(0,0,90);
        owner.localScale=Vector3.one*3;
        var main=stars.main;
        main.startSpeed=4;
        main.scalingMode=ParticleSystemScalingMode.Hierarchy;
        main.simulationSpace=ParticleSystemSimulationSpace.Custom;main.customSimulationSpace=pole;
        Need(main.customSimulationSpace==pole&&main.simulationSpace==ParticleSystemSimulationSpace.Custom,"simulation frame");
        stars.Simulate(0,false,true,false);
        stars.Emit(1);
        stars.Emit(new PS.EmitParams{position=Vector3.right,velocity=Vector3.up,startSize=1},1);
        var pair=new PS.Particle[2];
        for(int i=0;i<3;i++){
            if(i==2)pole.position+=Vector3.forward;
            if(i!=0)stars.Simulate(.05f,false,false,false);
            Need(stars.GetParticles(pair)==2,"particles in frame");
            Point(pair[0].position);Point(pair[1].position);
            Point(pair[0].velocity);Point(pair[1].velocity);
        }
    }
    Mesh Triangle(float x){
        var m=new Mesh();
        m.vertices=new[]{new Vector3(x,0,0),Vector3.up,Vector3.forward};
        m.normals=new[]{Vector3.right,Vector3.up,Vector3.forward};
        m.uv=new[]{Vector2.zero,Vector2.right,Vector2.up};
        m.triangles=new[]{0,1,2};
        return m;
    }
    void Models(){
        var cloud=Emitter("Pebbles");
        var r=cloud.GetComponent<ParticleSystemRenderer>();
        var a=Triangle(.7f);var b=Triangle(.8f);
        r.SetMeshes(new[]{a,b,b},2);
        r.renderMode=ParticleSystemRenderMode.Mesh;
        r.alignment=ParticleSystemRenderSpace.Local;
        r.meshDistribution=ParticleSystemMeshDistribution.NonUniformRandom;
        r.SetMeshWeightings(new[]{1f,3f,7f},2);
        var m=new Mesh[3];var w=new float[3];
        Need(r.meshCount==2&&r.GetMeshes(m)==2&&m[0]==a&&m[1]==b,"mesh array");
        Need(r.GetMeshWeightings(w)==3&&w[2]==0,"mesh weights");
        Number(w[0]);Number(w[1]);
        Number((int)r.meshDistribution);
        r.mesh=a;
        Need(r.mesh==a&&r.meshCount==2&&r.GetMeshes(m)==2&&m[1]==b,"assigned mesh");
        Number(r.meshCount);
        var hull=cloud.shape;
        hull.shapeType=ParticleSystemShapeType.BoxShell;
        hull.boxThickness=new Vector3(.25f,.5f,.75f);
        Point(hull.boxThickness);
        r.SetMeshes(new[]{a});
        cloud.Simulate(0,false,true,false);
        cloud.Emit(new PS.EmitParams{startSize=1,position=Vector3.zero,velocity=Vector3.zero,randomSeed=43},1);
        var baked=new Mesh();
        r.BakeMesh(baked,Camera.main,ParticleSystemBakeMeshOptions.Default);
        Need(baked.vertexCount==3,"original triangle");
        Number(baked.bounds.size.x);
        a.vertices=new[]{Vector3.right,Vector3.up,Vector3.forward};
        a.RecalculateBounds();
        r.BakeMesh(baked,Camera.main,ParticleSystemBakeMeshOptions.Default);
        Need(baked.vertexCount==3,"changed triangle");
        Number(baked.bounds.size.x);
    }
    void Hits(bool two){
        var stage=new GameObject(two?"2D":"3D");
        stage.layer=17;
        stage.transform.position=new Vector3(0,-.5f,0);
        if(two)stage.AddComponent<BoxCollider2D>().size=new Vector2(10,1);
        else stage.AddComponent<BoxCollider>().size=new Vector3(10,1,10);
        Physics.SyncTransforms();Physics2D.SyncTransforms();
        var smoke=Emitter("Sparks");
        var main=smoke.main;
        main.simulationSpace=ParticleSystemSimulationSpace.World;
        var hit=smoke.collision;
        hit.enabled=true;hit.type=ParticleSystemCollisionType.World;
        hit.mode=two?ParticleSystemCollisionMode.Collision2D:ParticleSystemCollisionMode.Collision3D;
        hit.enableDynamicColliders=true;hit.radiusScale=1;hit.maxCollisionShapes=128;
        hit.bounce=1;hit.dampen=0;hit.lifetimeLoss=0;hit.collidesWith=1<<17;
        hit.multiplyColliderForceByCollisionAngle=false;hit.multiplyColliderForceByParticleSize=true;
        hit.multiplyColliderForceByParticleSpeed=true;hit.colliderForce=2;
        Number((int)hit.mode);Number(hit.maxCollisionShapes);Number(hit.colliderForce);
        Flag(hit.multiplyColliderForceByCollisionAngle);Flag(hit.multiplyColliderForceByParticleSize);Flag(hit.multiplyColliderForceByParticleSpeed);
        smoke.randomSeed=899;
        smoke.Simulate(0,false,true,false);
        smoke.Emit(new PS.EmitParams{position=new Vector3(.1f,.425f,0),velocity=new Vector3(3,-4,0),startSize=.25f,startLifetime=6,randomSeed=7},1);
        smoke.Simulate(.1f,false,false,false);
        Need(smoke.GetParticles(one)==1,"collision survivor");
        Point(one[0].position);Point(one[0].velocity);
        stage.SetActive(false);
    }
    void Update(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            if(stage==0)Setup();
            else if(stage<=14)Measure(stage-1);
            else if(stage==15)Lighting();
            else if(stage==16)Playback();
            else if(stage==17)CustomFrame();
            else if(stage==18)Models();
            else if(stage<21)Hits(stage==20);
            sections[stage]=count;
            if(++stage==21)complete=true;
        }catch(Exception ex){failure="step "+stage+" after "+count+" measurements "+ex.Message;}
    }
}
#endif
