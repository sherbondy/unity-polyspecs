// Compare an actual six-joint skin with Unity BakeMesh at the same pose.
// Exports a side-by-side visual check and a set of numeric reference poses.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;
using Object=UnityEngine.Object;
var original=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var folder=Path.GetFullPath("Builds/Skin-"+Guid.NewGuid().ToString("N"));
var material=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=new Color(.27f,.96f,.83f)};
var mesh=new Mesh{name="Ribbon"};
var baked=new Mesh{name="Unity reference"};
var labelMeshes=new List<Mesh>();
try{
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";camera.fieldOfView=36;camera.transform.position=new Vector3(0,0,-3.3f);
    var root=new GameObject("Deformed").transform;
    root.position=new Vector3(-.43f,-.06f,0);
    var skin=root.gameObject.AddComponent<SkinnedMeshRenderer>();
    var bones=new Transform[6];
    for(int i=0;i<bones.Length;i++){
        bones[i]=new GameObject("Joint "+i).transform;
        bones[i].SetParent(i==0?root:bones[i-1],false);
        bones[i].localPosition=new Vector3(i==0?-.36f:.144f,0,i==0?-.04f:.013f);
    }
    var p=new List<Vector3>();var uv=new List<Vector2>();var ix=new List<int>();var weights=new List<BoneWeight>();
    for(int i=0;i<=50;i++){
        float u=i*.02f;
        int first=Mathf.Clamp(Mathf.FloorToInt(5*u),0,4);
        for(int j=0;j<=6;j++){
            float v=j/6f-.5f;
            p.Add(new Vector3(u*.72f-.36f,v*(.076f+.065f*u),.04f*v*v));
            float f=5*u-first;
            uv.Add(new Vector2((p.Count-1)/356f,j/6f));
            weights.Add(new BoneWeight{boneIndex0=first,boneIndex1=first+1,weight0=1-f,weight1=f});
            if(j>0&&i>0){
                int k=p.Count-1;
                ix.AddRange(new[]{k-8,k-7,k,k-8,k,k-1});
            }
        }
    }
    mesh.SetVertices(p);mesh.SetUVs(0,uv);mesh.SetTriangles(ix,0);
    mesh.RecalculateNormals();mesh.RecalculateBounds();
    mesh.bindposes=bones.Select(b=>b.worldToLocalMatrix*root.localToWorldMatrix).ToArray();
    mesh.boneWeights=weights.ToArray();
    skin.sharedMesh=mesh;skin.bones=bones;skin.rootBone=bones[0];
    skin.sharedMaterial=material;skin.updateWhenOffscreen=true;
    var comparison=new GameObject("Unity BakeMesh");
    comparison.transform.position=new Vector3(.43f,-.06f,0);
    comparison.AddComponent<MeshFilter>().sharedMesh=baked;
    comparison.AddComponent<MeshRenderer>().sharedMaterial=material;
    var rows=new JArray();
    var angles=new[]{22f,37f,-58f,-39f,27f,54f};
    for(int frame=0;frame<25;frame++){
        var joints=new JArray();
        for(int j=0;j<bones.Length;j++){
            float angle=frame==24?angles[j]:Mathf.Sin(j*1.76f+frame*.19f)*42;
            var q=Quaternion.Euler(j*7-12,frame==24?0:angle*.35f,angle);
            bones[j].localRotation=q;
            joints.Add(new JArray(q.x,q.y,q.z,q.w));
        }
        skin.BakeMesh(baked);
        var positions=new JArray();
        foreach(var point in baked.vertices)positions.Add(new JArray(point.x,point.y,point.z));
        rows.Add(new JObject{{"bones",joints},{"points",positions}});
    }
    void Label(float x,string text){
        var label=new GameObject(text).AddComponent<TextMesh>();
        label.transform.position=new Vector3(x,-.32f,0);
        label.text=text;label.fontSize=90;label.characterSize=.0065f;label.anchor=TextAnchor.MiddleCenter;
    }
    Label(-.43f,"Lens Skin");Label(.43f,"Unity BakeMesh");
    var report=LensBuild.Build(folder,new BuildOptions{packageId="dev.polyspecs.tests.skin"});
    File.WriteAllText("Builds/latest-skin.txt",folder);
    File.WriteAllText(folder+"/reference.json",rows.ToString(Formatting.None));
    return new {folder,report.accepted,report.meshes,report.objects,report.issues,report.packageBytes};
}finally{
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(scene,true);
    Object.DestroyImmediate(material);Object.DestroyImmediate(mesh);Object.DestroyImmediate(baked);
}
