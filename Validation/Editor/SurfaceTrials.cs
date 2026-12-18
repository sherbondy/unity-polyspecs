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
var dir=Path.GetFullPath("Builds/Tests/surfaces-"+Guid.NewGuid().ToString("N"));
var prior=Physics.queriesHitBackfaces;
var slab=new Mesh{name="Perforated ramp"};var wedge=new Mesh{name="Indented wedge"};
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.surfaces",includeAudio=false};

    MeshCollider Shape(string label,Mesh mesh,bool convex,Vector3 p,Quaternion rot,Vector3 scale){
        var go=new GameObject(label);go.layer=27;
        go.transform.SetPositionAndRotation(p,rot);go.transform.localScale=scale;
        var collider=go.AddComponent<MeshCollider>();
        collider.convex=convex;collider.sharedMesh=mesh;return collider;
    }
    const int side=10;
    var p=new List<Vector3>();var uv=new List<Vector2>();var one=new List<int>();var two=new List<int>();
    for(int j=0;j<=side;j++)for(int i=0;i<=side;i++){
        float x=(float)i/side*2-1,z=(float)j/side*2-1;
        p.Add(new Vector3(x,.19f*x+.13f*z+.04f*Mathf.Sin(6*z-3*x),z));
        uv.Add(new Vector2((x+1)*.5f,(z+1)*.5f));
        if(j==side||i==side||j>=3&&j<7&&i>=3&&i<7)continue;
        int a=j*(side+1)+i,b=a+side+1;
        (j<5?one:two).AddRange(new[]{a,b,a+1,b,b+1,a+1});
    }
    slab.SetVertices(p);slab.SetUVs(0,uv);slab.SetUVs(1,uv.Select(x=>new Vector2(x.y,1-x.x)).ToList());
    slab.subMeshCount=2;slab.SetTriangles(one,0);slab.SetTriangles(two,1);slab.RecalculateBounds();
    wedge.vertices=new[]{
        new Vector3(-1,-.65f,-.8f),new Vector3(1,-.65f,-.8f),new Vector3(-.25f,.85f,-.8f),
        new Vector3(-1,-.65f,.8f),new Vector3(1,-.65f,.8f),new Vector3(-.25f,.85f,.8f),
        Vector3.zero,new Vector3(-1,-.65f,-.8f)
    };
    wedge.triangles=new[]{0,2,1,3,4,5,7,1,3,1,4,3,0,3,2,3,5,2,1,2,6,2,5,6,5,4,6,4,1,6};
    wedge.RecalculateBounds();
    var floor=Shape("Rim",slab,false,Vector3.zero,Quaternion.identity,Vector3.one);
    var flipped=Shape("Mirrored",slab,false,new Vector3(4,1,-.7f),Quaternion.Euler(13,54,-17),new Vector3(-1.3f,.7f,.9f));
    var solid=Shape("Hull",wedge,true,new Vector3(-4,0,0),Quaternion.Euler(0,15,0),Vector3.one);
    var resized=Shape("Scaled",wedge,true,new Vector3(-7,1,5),Quaternion.Euler(8,53,23),new Vector3(.74f,1.25f,.8f));
    var ball=new GameObject("Test sphere").AddComponent<SphereCollider>();ball.radius=.1f;ball.transform.position=Vector3.up*7;
    var box=new GameObject("Test box").AddComponent<BoxCollider>();box.size=new Vector3(.24f,.14f,.18f);box.transform.position=Vector3.up*9;
    var probe=cam.gameObject.AddComponent<SurfaceProbe>();probe.floor=floor;probe.solid=solid;probe.ball=ball;probe.trace=true;
    Physics.SyncTransforms();
    int mask=1<<27;
    object V(Vector3 a)=>new[]{a.x,a.y,a.z};
    object Q(Quaternion a)=>new[]{a.x,a.y,a.z,a.w};
    object U(Vector2 a)=>new[]{a.x,a.y};
    var rows=new List<object>();var queries=new List<object>();
    var rot=Quaternion.Euler(21,32,19);
    foreach(var col in new[]{floor,flipped,solid,resized}){
        var t=col.transform;
        for(int j=0;j<9;j++)for(int i=0;i<11;i++){
            var x=i*.223f-1.108f;var z=j*.243f-.927f;
            var front=t.TransformPoint(x,2,z);var dir=-t.up;
            var near=t.TransformPoint(x,(j%3)*.12f+.19f*x+.13f*z-.041f,z);
            foreach(var reverse in new[]{false,true}){
                var ray=new Ray(reverse?t.TransformPoint(x,-2,z):front,reverse?-dir:dir);
                Physics.queriesHitBackfaces=reverse;
                bool yes=Physics.Raycast(ray,out var hit,5,mask);
                if(yes&&hit.collider!=col)throw new Exception("Overlapping mesh ray");
                rows.Add(new{label=col.name,reverse,o=V(ray.origin),d=V(ray.direction),yes,
                    hit=yes?(object)new{hit.distance,point=V(hit.point),normal=V(hit.normal),tri=hit.triangleIndex,
                        bary=V(hit.barycentricCoordinate),uv=U(hit.textureCoord),uv2=U(hit.textureCoord2)}:null});
            }
            Physics.queriesHitBackfaces=false;
            var s1=near+t.forward*.093f;var s2=near-t.forward*.093f;
            var corner=box.size*.5f;
            bool sphere=Physics.CheckSphere(near,ball.radius,mask);
            bool capsule=Physics.CheckCapsule(s1,s2,.08f,mask);
            bool obb=Physics.CheckBox(near,corner,rot,mask);
            bool contact=Physics.ComputePenetration(ball,near,Quaternion.identity,col,t.position,t.rotation,out var norm,out float gap);
            bool touch=Physics.ComputePenetration(box,near,rot,col,t.position,t.rotation,out var n2,out float g2);
            queries.Add(new{label=col.name,p=V(near),s1=V(s1),s2=V(s2),half=V(corner),rot=Q(rot),sphere,capsule,obb,
                contact,normal=V(norm),gap,touch,n2=V(n2),g2,closest=col.convex?V(col.ClosestPoint(near)):null});
        }
    }
    Physics.queriesHitBackfaces=prior;
    typeof(SurfaceProbe).GetMethod("Start",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(probe,null);
    int verified=probe.passed;
    probe.passed=probe.face=0;probe.separation=0;probe.direction=probe.point=probe.bary=Vector3.zero;probe.uv=probe.secondary=Vector2.zero;
    opts.extension=Path.GetFullPath("../Validation/Interop/SurfaceTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues,verified};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,verified,rows,queries}));
    File.WriteAllText("Builds/latest-surfaces.txt",dir);
    // Exercise rotated contacts in the translated behaviour as well as
    // the host comparison. Keep the large pose stream in the private build.
    var sweep=new GameObject("Rotated contact checks").AddComponent<DepthProbe>();
    sweep.targets=new[]{floor,flipped,solid,resized};
    sweep.box=box;sweep.perTarget=1024;
    int count=sweep.perTarget*sweep.targets.Length,hits=0;
    sweep.positions=new Vector3[count];sweep.rotations=new Quaternion[count];
    sweep.normals=new Vector3[count];sweep.depths=new float[count];
    var random=new System.Random(37971);
    float F(float low,float high)=>(float)(low+random.NextDouble()*(high-low));
    for(int i=0;i<count;i++){
        var target=sweep.targets[i/sweep.perTarget];var t=target.transform;
        float x=F(-1.15f,1.15f),z=F(-1.15f,1.15f);
        float h=target.convex?F(-.82f,.8f):.19f*x+.13f*z+F(-.04f,.23f);
        sweep.positions[i]=t.TransformPoint(x,h,z);
        sweep.rotations[i]=Quaternion.Euler(F(-90,90),F(-180,180),F(-90,90));
        bool touch=Physics.ComputePenetration(box,sweep.positions[i],sweep.rotations[i],target,
            t.position,t.rotation,out sweep.normals[i],out sweep.depths[i]);
        if(!touch)sweep.depths[i]=-1;
        else hits++;
    }
    var depthDir=Path.GetFullPath("Builds/Tests/depth-"+Guid.NewGuid().ToString("N"));
    opts.physics3D=PhysicsBackend3D.PhysX;
    opts.extension=Path.GetFullPath("../Validation/Interop/DepthTrace.js");
    var depthReport=LensBuild.Build(depthDir,opts);
    if(!depthReport.Failed)File.WriteAllText("Builds/latest-depth.txt",depthDir);
    return new{dir,depthDir,hits,report.Failed,report.methods,report.issues,depthReport.physX,depthReport.packageBytes,depthIssues=depthReport.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    Physics.queriesHitBackfaces=prior;
    UnityEngine.Object.DestroyImmediate(slab);UnityEngine.Object.DestroyImmediate(wedge);
}
