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
var dir=Path.GetFullPath("Builds/Tests/sweeps-"+Guid.NewGuid().ToString("N"));
var mesh=new Mesh{name="Stepped opening"};
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.sweeps",includeAudio=false};

    const int mask=1<<26;
    var offset=Vector3.up*47;
    GameObject G(string label,Vector3 p){
        var go=new GameObject(label);go.layer=26;go.transform.position=offset+p;return go;
    }
    var gate=G("First gate",Vector3.forward*2).AddComponent<BoxCollider>();gate.size=new Vector3(2,2,.2f);
    var sphere=G("Ball",Vector3.forward*4).AddComponent<SphereCollider>();sphere.radius=.67f;
    var capsule=G("Post",new Vector3(4,0,2)).AddComponent<CapsuleCollider>();
    capsule.height=2.1f;capsule.radius=.35f;capsule.transform.rotation=Quaternion.Euler(13,22,-26);
    var angled=G("Block",new Vector3(8,0,2)).AddComponent<BoxCollider>();
    angled.size=new Vector3(1.6f,1.1f,.63f);angled.transform.rotation=Quaternion.Euler(17,27,31);
    var plank=G("Window",new Vector3(12,0,2)).AddComponent<MeshCollider>();
    var points=new List<Vector3>();var indices=new List<int>();
    void Plane(float x,float y,float w,float h,float z){
        int k=points.Count;
        points.AddRange(new[]{new Vector3(x,y,z),new Vector3(x,y+h,z),new Vector3(x+w,y,z),new Vector3(x+w,y+h,z)});
        indices.AddRange(new[]{k,k+1,k+2,k+1,k+3,k+2});
    }
    Plane(-1,-1,.7f,2,0);Plane(.3f,-1,.7f,2,0);Plane(-.3f,.3f,.6f,.7f,0);Plane(-.3f,-1,.6f,.7f,0);
    Plane(-.56f,-.56f,1.12f,1.12f,.76f);
    mesh.SetVertices(points);mesh.SetTriangles(indices,0);mesh.RecalculateBounds();plank.sharedMesh=mesh;
    plank.transform.rotation=Quaternion.Euler(7,9,0);
    var hull=G("Hull",new Vector3(16,0,2)).AddComponent<MeshCollider>();
    hull.convex=true;hull.sharedMesh=mesh;hull.transform.rotation=Quaternion.Euler(22,-17,11);
    var body=G("Moving body",Vector3.zero).AddComponent<Rigidbody>();
    body.isKinematic=true;body.gameObject.layer=25;
    body.gameObject.AddComponent<SphereCollider>().radius=.1f;
    var probe=body.gameObject.AddComponent<SweepProbe>();
    probe.body=body;probe.gate=gate;probe.trace=true;
    Physics.SyncTransforms();
    var rows=new List<object>();
    float[] V(Vector3 p)=>new[]{p.x,p.y,p.z};
    float[] Q(Quaternion u)=>new[]{u.x,u.y,u.z,u.w};
    object Data(bool yes,RaycastHit hit)=>yes?(object)new{label=hit.collider.name,point=V(hit.point),normal=V(hit.normal),hit.distance,triangle=hit.triangleIndex}:null;
    for(int k=0;k<6;k++)for(int j=0;j<9;j++)for(int i=0;i<10;i++){
        var center=offset+new Vector3((k>1?(k-1)*4:0)+(i-4.5f)*.24f,(j-4.1f)*.258f,k==1?2.43f:0);
        var direction=new Vector3((j-4)*.019f,(i-5)*.012f,1).normalized;
        var radius=.064f+.029f*(i%4);
        var delta=new Vector3(.054f,.14f,.025f);
        var rot=Quaternion.Euler(2*i,j*7,13);
        var half=new Vector3(.11f,.12f,.05f);
        bool a=Physics.SphereCast(center,radius,direction,out var sa,4,mask);
        bool b=Physics.CapsuleCast(center-delta,center+delta,radius,direction,out var sb,4,mask);
        bool c=Physics.BoxCast(center,half,direction,out var sc,rot,4,mask);
        rows.Add(new{target=k,o=V(center),d=V(direction),radius,delta=V(delta),half=V(half),q=Q(rot),
            sphere=Data(a,sa),capsule=Data(b,sb),box=Data(c,sc)});
    }
    typeof(SweepProbe).GetMethod("Start",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(probe,null);
    var verified=probe.passed;
    probe.passed=0;probe.first=0;
    opts.extension=Path.GetFullPath("../Validation/Interop/SweepTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues,verified};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,verified,rows}));
    File.WriteAllText("Builds/latest-sweeps.txt",dir);
    // A disjoint, fixed-seed stress set. Store only aggregate results in
    // version control. The original queries stay in the local export.
    var v=new GameObject("Cast volume checks").AddComponent<CastVolumeProbe>();
    const int count=3072;
    v.origins=new Vector3[count];v.directions=new Vector3[count];v.radii=new float[count];
    v.delta=new Vector3[count];v.half=new Vector3[count];v.rotations=new Quaternion[count];
    v.expected=new Vector4[count*3];v.triangles=new int[count*3];
    var random=new System.Random(93821);
    float F(float low,float high)=>(float)(low+random.NextDouble()*(high-low));
    int positives=0;
    void Remember(int i,bool found,RaycastHit hit){
        var n=hit.normal;
        v.expected[i]=new Vector4(n.x,n.y,n.z,found?hit.distance:-1f);
        v.triangles[i]=found?hit.triangleIndex:-1;
        if(found)positives++;
    }
    for(int i=0;i<count;i++){
        int k=i%6;
        var p=v.origins[i]=offset+new Vector3((k>1?(k-1)*4:0)+F(-1.24f,1.24f),F(-1.22f,1.22f),k==1?2.54f:F(-.3f,.2f));
        var d=v.directions[i]=new Vector3(F(-.11f,.11f),F(-.1f,.1f),1).normalized;
        var r=v.radii[i]=F(.04f,.18f);
        var t=v.delta[i]=new Vector3(F(-.12f,.12f),F(.02f,.27f),F(-.16f,.16f));
        var rot=v.rotations[i]=Quaternion.Euler(F(-80,80),F(-90,90),F(-55,55));
        var h=v.half[i]=new Vector3(F(.03f,.17f),F(.03f,.18f),F(.04f,.14f));
        bool a=Physics.SphereCast(p,r,d,out var sa,4,mask);
        bool b=Physics.CapsuleCast(p-t,p+t,r,d,out var sb,4,mask);
        bool c=Physics.BoxCast(p,h,d,out var sc,rot,4,mask);
        Remember(3*i,a,sa);Remember(3*i+1,b,sb);Remember(3*i+2,c,sc);
    }
    var volumeDir=Path.GetFullPath("Builds/Tests/volume-"+Guid.NewGuid().ToString("N"));
    opts.physics3D=PhysicsBackend3D.PhysX;
    opts.extension=Path.GetFullPath("../Validation/Interop/VolumeTrace.js");
    var volume=LensBuild.Build(volumeDir,opts);
    if(!volume.Failed)File.WriteAllText("Builds/latest-volume.txt",volumeDir);
    return new{dir,volumeDir,report.Failed,report.methods,report.issues,positives,volumeIssues=volume.issues,volume.packageBytes};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    UnityEngine.Object.DestroyImmediate(mesh);
}
