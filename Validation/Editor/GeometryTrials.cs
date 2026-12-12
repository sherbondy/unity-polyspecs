// Reproducible rays and point queries against actual PhysX and Physics 2D shapes.
using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
var original=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var rng=new System.Random(203976);
var output=Path.GetFullPath("Builds/Geometry-"+Guid.NewGuid().ToString("N"));
float RandomValue(float lo,float hi)=>Mathf.Lerp(lo,hi,(float)rng.NextDouble());
JArray V(Vector3 p)=>new JArray(p.x,p.y,p.z);
var probes=new JArray();
var pairs=new JArray();
var subjects=new List<GameObject>();
float offset=Physics2D.defaultContactOffset;
try
{
    if(File.Exists("Builds/test-contact-offset"))Physics2D.defaultContactOffset=.024f;
    for(int i=0;i<60;i++)
    {
        int k=i%6;
        var target=new GameObject("Shape "+i);
        target.SetActive(false);
        subjects.Add(target);
        target.layer=28;
        target.transform.position=new Vector3((i%10-5)*7,(i/10-3)*7,0);
        target.transform.rotation=Quaternion.Euler(k>=3?0:RandomValue(-67,67),k>=3?0:RandomValue(-50,50),RandomValue(-86,86));
        float x=RandomValue(.5f,1.5f),y=RandomValue(.6f,1.4f),z=RandomValue(.7f,1.4f);
        target.transform.localScale=new Vector3(x,y,z);
        Vector3 center=new Vector3(RandomValue(-.08f,.08f),.034f,-.023f);
        if(k==0){var box=target.AddComponent<BoxCollider>();box.center=center;box.size=new Vector3(.42f,1.38f,.7f);}
        if(k==1){var ball=target.AddComponent<SphereCollider>();ball.center=center;ball.radius=.53f;}
        if(k==2){var pill=target.AddComponent<CapsuleCollider>();pill.direction=(i/6)%3;pill.center=center;pill.radius=.22f;pill.height=1.69f;}
        if(k==3){var box=target.AddComponent<BoxCollider2D>();box.offset=center;box.size=new Vector2(1.55f,.4f);}
        if(k==4){var ball=target.AddComponent<CircleCollider2D>();ball.offset=center;ball.radius=.44f;}
        if(k==5){
            var cap=target.AddComponent<CapsuleCollider2D>();cap.offset=center;
            cap.direction=(i/6)%2==0?CapsuleDirection2D.Horizontal:CapsuleDirection2D.Vertical;
            cap.size=cap.direction==CapsuleDirection2D.Horizontal?new Vector2(1.44f,.41f):new Vector2(.41f,1.44f);
        }
        target.SetActive(true);
    }
    Physics.SyncTransforms();Physics2D.SyncTransforms();
    for(int i=0;i<subjects.Count;i++)
    {
        var go=subjects[i];
        var c=go.GetComponent<Collider>();var c2=go.GetComponent<Collider2D>();
        for(int j=0;j<24;j++)
        {
            float a=RandomValue(-Mathf.PI,Mathf.PI);
            Vector3 dir=new Vector3(Mathf.Sin(a),Mathf.Cos(a),c2?0:RandomValue(-1,1)).normalized;
            Vector3 offset=Vector3.Cross(dir,Vector3.forward).normalized*RandomValue(-1.15f,1.15f);
            var origin=go.transform.position+offset-dir*2;
            Vector3 closest;
            float distance=-1;
            Vector3 normal=Vector3.zero;
            if(c)
            {
                closest=c.ClosestPoint(origin);
                if(c.Raycast(new Ray(origin,dir),out var hit,4f)){distance=hit.distance;normal=hit.normal;}
            }
            else
            {
                closest=c2.ClosestPoint(origin);
                var hit=Physics2D.Raycast(origin,dir,4f,1<<28);
                if(hit&&hit.collider==c2){distance=hit.distance;normal=hit.normal;}
            }
            probes.Add(new JArray(i,V(origin),V(dir),distance,V(normal),V(closest)));
        }
        if(c)for(int j=0;j<36;j++)
        {
            int k=(rng.Next(10)*6)+j%3;
            if(i==k)continue;
            var other=subjects[k];
            var delta=new Vector3(RandomValue(-1.05f,1.05f),RandomValue(-1.05f,1.05f),RandomValue(-1.05f,1.05f));
            bool contact=Physics.ComputePenetration(c,go.transform.position,go.transform.rotation,
                other.GetComponent<Collider>(),go.transform.position+delta,other.transform.rotation,out var normal,out var depth);
            pairs.Add(new JArray(i,k,V(delta),contact,contact?depth:0));
        }
    }
    var report=LensBuild.Build(output,new BuildOptions(),false);
    File.WriteAllText(output+"/rays.json",new JObject{{"rays",probes},{"pairs",pairs}}.ToString(Formatting.None));
    File.WriteAllText("Builds/current-geometry.txt",output);
    return new{output,settings=Physics2D.defaultContactOffset,rays=probes.Count,pairs=pairs.Count,report.objects,report.issues};
}
finally
{
    Physics2D.defaultContactOffset=offset;
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(scene,true);
}
