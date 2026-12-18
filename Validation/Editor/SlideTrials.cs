using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;
using System.Collections.Generic;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/slides-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.slides",includeAudio=false};
    var group=new GameObject("Query group");
    const int mask=1<<27;
    GameObject Go(string label,float x,float y,float angle=0){
        var go=new GameObject(label);go.transform.SetParent(group.transform);
        go.transform.SetPositionAndRotation(new Vector3(x,y,0),Quaternion.Euler(0,0,angle));
        go.layer=27;return go;
    }
    var mover=Go("Mover",0,30).AddComponent<Rigidbody2D>();mover.gravityScale=0;
    mover.gameObject.layer=26;mover.gameObject.AddComponent<BoxCollider2D>();
    var gate=Go("Wall",2,30).AddComponent<BoxCollider2D>();
    Go("Circle",2,35).AddComponent<CircleCollider2D>().radius=.55f;
    Go("Block",2,40,32).AddComponent<BoxCollider2D>().size=new Vector2(1.25f,.52f);
    Go("Capsule",2,45,-21).AddComponent<CapsuleCollider2D>().size=new Vector2(.57f,1.36f);
    Go("Line",2,50,15).AddComponent<EdgeCollider2D>().points=new[]{new Vector2(0,-1),new Vector2(-.3f,0),new Vector2(0,1)};
    Go("Polygon",2,55,-11).AddComponent<PolygonCollider2D>().points=new[]{
        new Vector2(-.6f,-.5f),new Vector2(.5f,-.8f),new Vector2(.65f,.7f),new Vector2(-.2f,.35f),new Vector2(-.5f,.75f)};
    var probe=mover.gameObject.AddComponent<SlideProbe>();probe.mover=mover;probe.gate=gate;
    var filter=ContactFilter2D.noFilter;filter.SetLayerMask(mask);probe.filter=filter;
    Physics2D.SyncTransforms();
    typeof(SlideProbe).GetMethod("Start",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(probe,null);
    var verified=probe.passed;probe.passed=0;probe.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/SlideTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{verified,report.issues};
    var scene=preview.GetPhysicsScene2D();
    if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Use a separate physics world");
    SceneManager.MoveGameObjectToScene(group,preview);
    float[] V(Vector2 p)=>new[]{p.x,p.y};
    object Hit(RaycastHit2D h)=>h.collider?(object)new{label=h.collider.name,h.distance,point=V(h.point),normal=V(h.normal),center=V(h.centroid)}:null;
    var rows=new List<object>();
    for(int k=0;k<6;k++)for(int j=0;j<12;j++)for(int i=0;i<5;i++){
        var p=new Vector2(-.7f+i*.187f,30+k*5+(j-5.5f)*.223f);
        var direction=new Vector2(1,(i-2)*.06f).normalized;
        float radius=.06f+.048f*i;
        var size=new Vector2(radius*2,radius*3.1f);
        float angle=13*i+j*2;
        var circle=scene.CircleCast(p,radius,direction,5,mask);
        var box=scene.BoxCast(p,size,angle,direction,5,mask);
        var capsule=scene.CapsuleCast(p,size,CapsuleDirection2D.Vertical,angle,direction,5,mask);
        rows.Add(new{p=V(p),direction=V(direction),radius,size=V(size),angle,circle=Hit(circle),box=Hit(box),capsule=Hit(capsule)});
    }
    var slides=new List<object>();
    for(int i=0;i<8;i++)for(int j=0;j<7;j++){
        var velocity=new Vector2(1+i*.35f,(j-3)*.39f);
        var movement=new Rigidbody2D.SlideMovement{gravity=Vector2.zero,surfaceAnchor=Vector2.zero,
            useNoMove=true,surfaceSlideAngle=i==1?30:90};
        var slide=mover.Slide(velocity,1,movement);
        slides.Add(new{velocity=V(velocity),movement.surfaceSlideAngle,pos=V(slide.position),slide.iterationsUsed,hit=Hit(slide.slideHit)});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,verified,rows,slides}));
    File.WriteAllText("Builds/latest-slides.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
