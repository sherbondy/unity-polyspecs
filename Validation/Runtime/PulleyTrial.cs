using System;
using System.Collections;
using System.IO;
using UnityEngine;

public sealed class PulleyTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[256];
    public bool complete;
    public string failure;
    void Need(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void Take(float v){samples[count++]=v;}
    void Inspect(GameObject solid,GameObject flat,PhysicsMaterial grip,PhysicsMaterial2D track){
        var body=solid.GetComponent<Rigidbody>();
        var ball=solid.GetComponent<SphereCollider>();
        var rod=solid.GetComponent<CapsuleCollider>();
        Need(body&&ball&&rod&&solid.CompareTag("Player")&&solid.layer==8,"3D prefab");
        Need(ball.sharedMaterial==grip&&rod.sharedMaterial==grip,"shared grip");
        Need(!body.useGravity&&!body.isKinematic&&rod.isTrigger&&ball.providesContacts,"3D flags");
        Need(body.collisionDetectionMode==CollisionDetectionMode.Continuous,"continuous");
        Take(body.mass);Take(body.linearDamping);Take(body.angularDamping);
        Take((int)body.constraints);Take(body.includeLayers.value);Take(body.excludeLayers.value);
        Take(ball.center.x);Take(ball.center.y);Take(ball.radius);
        Take(ball.excludeLayers.value);Take(ball.layerOverridePriority);
        Take(rod.center.y);Take(rod.height);Take(rod.radius);Take(rod.direction);
        Take(grip.bounciness);Take(grip.staticFriction);Take(grip.dynamicFriction);
        Take((int)grip.frictionCombine);Take((int)grip.bounceCombine);
        var plane=flat.GetComponent<Rigidbody2D>();
        var disk=flat.GetComponent<CircleCollider2D>();
        var bar=flat.GetComponent<BoxCollider2D>();
        var rounded=flat.GetComponent<CapsuleCollider2D>();
        var poly=flat.GetComponent<PolygonCollider2D>();
        var edge=flat.GetComponent<EdgeCollider2D>();
        Need(plane&&disk&&bar&&rounded&&poly&&edge,"2D prefab");
        Need(plane.sharedMaterial==track&&bar.sharedMaterial==track,"shared track");
        Need(!rounded.enabled&&plane.simulated&&bar.isTrigger&&disk.enabled,"2D flags");
        Need(plane.collisionDetectionMode==CollisionDetectionMode2D.Continuous,"continuous 2D");
        Need(edge.useAdjacentStartPoint&&!edge.useAdjacentEndPoint,"edge flags");
        Take(plane.mass);Take(plane.gravityScale);Take(plane.angularDamping);Take((int)plane.constraints);
        Take(disk.radius);Take(disk.offset.y);Take(disk.density);
        Take(disk.includeLayers.value);Take(disk.forceSendLayers.value);Take(disk.callbackLayers.value);
        Take(bar.size.x);Take(bar.size.y);Take(bar.edgeRadius);Take(bar.offset.x);
        Take(rounded.size.x);Take(rounded.size.y);Take((int)rounded.direction);
        Take(poly.pathCount);Take(poly.points.Length);Take(poly.points[2].x);Take(poly.points[2].y);
        Take(edge.edgeRadius);Take(edge.pointCount);Take(edge.points[1].y);Take(edge.adjacentStartPoint.x);
        Take(track.friction);Take(track.bounciness);Take((int)track.frictionCombine);Take((int)track.bounceCombine);
    }
    IEnumerator Run(){
        var archive=AssetBundle.LoadFromFile(Path.Combine(Application.streamingAssetsPath,"Pulley","pulley"));
        Need(archive,"archive");
        var solid=archive.LoadAsset<GameObject>("weight");
        var flat=archive.LoadAsset<GameObject>("wheel");
        var grip=archive.LoadAsset<PhysicsMaterial>("grip");
        var track=archive.LoadAsset<PhysicsMaterial2D>("track");
        Need(solid&&flat&&grip&&track,"names");
        Inspect(solid,flat,grip,track);
        var mode=Physics.simulationMode;
        var mode2=Physics2D.simulationMode;
        GameObject a=null,b=null;
        try{
            Physics.simulationMode=SimulationMode.Script;
            Physics2D.simulationMode=SimulationMode2D.Script;
            a=Instantiate(solid);b=Instantiate(flat);
            Inspect(a,b,grip,track);
            var body=a.GetComponent<Rigidbody>();
            var plane=b.GetComponent<Rigidbody2D>();
            Need(body!=solid.GetComponent<Rigidbody>()&&plane!=flat.GetComponent<Rigidbody2D>(),"clone identity");
            Need(a.GetComponent<SphereCollider>().attachedRigidbody==body,"attached body");
            Need(b.GetComponent<CircleCollider2D>().attachedRigidbody==plane,"attached 2D body");
            body.linearVelocity=new Vector3(2,1,0);
            plane.linearVelocity=new Vector2(-2,1);
            for(int i=0;i<8;i++){
                Physics.Simulate(1f/64);
                Need(Physics2D.Simulate(1f/64),"planar step");
                Take(body.position.x);Take(body.position.y);Take(plane.position.x);Take(plane.position.y);
            }
            Need(body.position.x>.24f&&plane.position.x<-.24f,"opposed motion");
            Physics.SyncTransforms();Physics2D.SyncTransforms();
            Need(Physics.CheckSphere(body.position+new Vector3(.125f,.25f,0),.03125f,256),"moving sphere");
            Need(Physics2D.OverlapPoint(plane.position+new Vector2(0,-.25f))==b.GetComponent<CircleCollider2D>(),"moving circle");
            b.GetComponent<CircleCollider2D>().radius=.625f;
            a.GetComponent<SphereCollider>().radius=.375f;
            Take(flat.GetComponent<CircleCollider2D>().radius);Take(solid.GetComponent<SphereCollider>().radius);
        }finally{
            Physics.simulationMode=mode;Physics2D.simulationMode=mode2;
            if(a)Destroy(a);
            if(b)Destroy(b);
            archive.Unload(true);
        }
        yield return null;
        Need(!a&&!b&&!solid&&!flat&&!grip&&!track,"destroy");
    }
    IEnumerator Start(){
        var steps=Run();
        while(true){
            bool next;
            try{next=steps.MoveNext();}catch(Exception e){failure=e.Message;yield break;}
            if(!next){complete=true;yield break;}
            yield return steps.Current;
        }
    }
}
