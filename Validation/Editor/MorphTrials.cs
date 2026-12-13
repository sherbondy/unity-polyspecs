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
var dir=Path.GetFullPath("Builds/Tests/morphs-"+Guid.NewGuid().ToString("N"));
var assets=new List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.morphs",includeAudio=false};
    var probe=new GameObject("Morphs").AddComponent<MorphProbe>();
    var mesh=new Mesh{name="Fold"};
    assets.Add(mesh);
    mesh.vertices=new[]{new Vector3(-.2f,-.2f,0),new Vector3(-.2f,.2f,0),new Vector3(0,-.2f,0),
        new Vector3(0,.2f,0),new Vector3(.2f,-.2f,0),new Vector3(.2f,.2f,0)};
    mesh.normals=Enumerable.Repeat(Vector3.back,6).ToArray();
    mesh.uv=mesh.vertices.Select(v=>new Vector2((v.x+.2f)/.4f,(v.y+.2f)/.4f)).ToArray();
    mesh.subMeshCount=2;
    mesh.SetTriangles(new[]{0,1,2,2,1,3},0);
    mesh.SetTriangles(new[]{2,3,4,4,3,5},1);
    var up=new Vector3[6];
    up[2]=new Vector3(-.02f,.05f,.02f);up[3]=new Vector3(0,.12f,.03f);
    var dn=new Vector3[6];dn[2]=new Vector3(-.1f,.05f,.004f);
    mesh.AddBlendShapeFrame("Press",40,up,dn,null);
    up[2]=new Vector3(.01f,.1f,-.12f);up[3]=new Vector3(.04f,.35f,-.15f);
    dn[2]=new Vector3(-.2f,.05f,.01f);
    mesh.AddBlendShapeFrame("Press",100,up,dn,null);
    var side=new Vector3[6];side[4]=new Vector3(.12f,-.06f,-.1f);side[0]=new Vector3(-.1f,0,0);
    mesh.AddBlendShapeFrame("Twist",100,side,null,null);
    var mint=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=new Color(.17f,.86f,.7f)};
    var gold=new Material(mint){color=new Color(1,.73f,.15f)};
    assets.Add(mint);assets.Add(gold);
    var boneMesh=UnityEngine.Object.Instantiate(mesh);
    assets.Add(boneMesh);
    boneMesh.bindposes=new[]{Matrix4x4.identity};
    boneMesh.boneWeights=Enumerable.Repeat(new BoneWeight{boneIndex0=0,weight0=1},6).ToArray();
    SkinnedMeshRenderer Fold(string name,float x,bool rigged){
        var obj=new GameObject(name);
        obj.transform.localPosition=new Vector3(x,0,0);
        var r=obj.AddComponent<SkinnedMeshRenderer>();
        if(rigged){
            var joint=new GameObject("Bend").transform;
            joint.SetParent(obj.transform,false);joint.localEulerAngles=new Vector3(0,0,12);
            r.rootBone=joint;r.bones=new[]{joint};
        }
        r.sharedMesh=rigged?boneMesh:mesh;
        r.sharedMaterials=new[]{mint,gold};r.updateWhenOffscreen=true;
        return r;
    }
    probe.pad=Fold("Fold A",-.55f,false);
    probe.skinned=Fold("Fold B",0,true);
    probe.driven=Fold("Clip",.55f,false);
    var animation=probe.driven.gameObject.AddComponent<Animation>();
    var clip=new AnimationClip{legacy=true,name="Curve",wrapMode=WrapMode.Loop};
    assets.Add(clip);
    clip.SetCurve("",typeof(SkinnedMeshRenderer),"blendShape.Press",AnimationCurve.Linear(0,0,1,100));
    animation.AddClip(clip,"Curve");animation.clip=clip;
    animation.playAutomatically=true;
    var traces=new List<object>();
    var baked=new Mesh();
    assets.Add(baked);
    foreach(var r in new[]{probe.pad,probe.skinned}){
        foreach(float w in new[]{-20,0,10,40,65,100,115}){
            r.SetBlendShapeWeight(0,w);r.SetBlendShapeWeight(1,30);
            r.BakeMesh(baked);
            traces.Add(new{name=r.name,w,vertices=baked.vertices.Select(v=>new[]{v.x,v.y,v.z}).ToArray()});
        }
        r.SetBlendShapeWeight(0,0);r.SetBlendShapeWeight(1,0);
    }
    opts.extension=Path.GetFullPath("../Validation/Interop/MorphTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.Failed,report.issues};
    File.WriteAllText(Path.Combine(dir,"reference.json"),JsonConvert.SerializeObject(traces));
    File.WriteAllText("Builds/latest-morphs.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in assets)UnityEngine.Object.DestroyImmediate(item);
}
