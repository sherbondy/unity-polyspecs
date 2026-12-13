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
using Newtonsoft.Json.Linq;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/planes-"+Guid.NewGuid().ToString("N"));
var preview=EditorSceneManager.NewPreviewScene();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.planes",includeAudio=false};
    var root=new GameObject("Depth probes");
    var probe=root.AddComponent<PlaneRayProbe>();
    GameObject Add(string name,float x,float y,float z,int layer=0){
        var go=new GameObject(name);
        go.transform.SetParent(root.transform);
        go.transform.position=new Vector3(x,y,z);
        go.layer=layer;
        return go;
    }
    probe.near=Add("Near",1,0,3,8).AddComponent<BoxCollider2D>();
    probe.far=Add("Far",1,0,5,9).AddComponent<BoxCollider2D>();
    var go=Add("Frame",8,0,2);
    go.transform.rotation=Quaternion.Euler(0,0,30);
    var b=probe.assembly=go.AddComponent<Rigidbody2D>();
    b.gravityScale=0;
    var c=go.AddComponent<BoxCollider2D>();c.offset=new Vector2(0,-.5f);c.edgeRadius=.06f;
    var e=probe.rail=go.AddComponent<EdgeCollider2D>();
    e.points=new[]{Vector2.left,Vector2.up*.35f,Vector2.right};
    e.edgeRadius=.1f;e.adjacentStartPoint=new Vector2(-2,0);e.useAdjacentStartPoint=true;
    var tip=Add("End cap",8,0,3);
    tip.transform.SetParent(go.transform,false);
    tip.transform.localPosition=new Vector3(1,.2f,1);
    tip.AddComponent<CircleCollider2D>().radius=.4f;
    var dish=Add("Disc",-1,.5f,4).AddComponent<CircleCollider2D>();
    dish.radius=.75f;
    var capsule=Add("Pill",-.5f,-.8f,2).AddComponent<CapsuleCollider2D>();
    capsule.size=new Vector2(.5f,1.5f);
    capsule.transform.rotation=Quaternion.Euler(0,0,35);
    Physics2D.SyncTransforms();
    probe.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/PlaneRayTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    SceneManager.MoveGameObjectToScene(root,preview);
    Physics2D.SyncTransforms();
    var scene=preview.GetPhysicsScene2D();
    if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Isolated physics scene required");
    var hits=new List<RaycastHit2D>();
    var rows=new JArray();
    void Cast(Vector3 p,Vector3 d,float max,int mask){
        var ray=new Ray(p,d);
        int count=scene.GetRayIntersection(ray,max,hits,mask);
        if(hits.Count!=count)throw new Exception("Query buffer mismatch.");
        var values=new JArray();
        foreach(var h in hits)values.Add(new JArray(h.collider.name,h.distance,h.fraction,
            h.normal.x,h.normal.y,h.point.x,h.point.y,h.centroid.x,h.centroid.y));
        rows.Add(new JObject{{"p",new JArray(p.x,p.y,p.z)},{"d",new JArray(d.x,d.y,d.z)},{"mask",mask},
            {"max",float.IsInfinity(max)?-1:max},{"hits",values}});
    }
    Cast(Vector3.right,Vector3.forward,20,-1);
    Cast(new Vector3(1,0,3),Vector3.forward,20,-1);
    Cast(Vector3.zero,new Vector3(.25f,0,1),float.PositiveInfinity,-1);
    Cast(new Vector3(0,0,3),Vector3.right,20,-1);
    Cast(new Vector3(1,0,6),Vector3.back,20,1<<9);
    var rng=new System.Random(1128);
    float U()=> (float)rng.NextDouble();
    for(int i=0;i<512;i++){
        var p=new Vector3(U()*5-2.5f,U()*3-1.5f,i%2==0?0:6);
        var d=new Vector3(i%6==0?0:U()-.5f,i%6==0?0:U()-.5f,i%2==0?1:-1);
        Cast(p,d,i%5==0?float.PositiveInfinity:1+7*U(),i%7==0?1<<8:-1);
    }
    var bounds=new List<Bounds>();var boxes=new JArray();
    foreach(var col in new Collider2D[]{c,e,tip.GetComponent<CircleCollider2D>(),dish,capsule})
        foreach(bool useRadii in new[]{false,true})foreach(bool world in new[]{false,true}){
            var frame=col.GetShapeBounds(bounds,useRadii,world);
            boxes.Add(new JArray(col.name,col.GetType().Name,useRadii,world,bounds.Count,
                frame.center.x,frame.center.y,frame.center.z,frame.size.x,frame.size.y,frame.size.z));
        }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{rays=rows,boxes}));
    File.WriteAllText("Builds/latest-planes.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    EditorSceneManager.ClosePreviewScene(preview);
}
