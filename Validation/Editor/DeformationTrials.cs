using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
   !(Application.dataPath.EndsWith("/.work/Unity67/Rigs/Assets",StringComparison.Ordinal)||
     Application.dataPath.EndsWith("/.work/Unity67/Warriors/Assets",StringComparison.Ordinal))||
   EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Expected a clean private test project.");
var path=previous.path;
var strip=PlayerSettings.stripUnusedMeshComponents;
const string source="Assets/SkinCases/SkinClient.unity";
const string asset="Assets/SkinCases/Body.asset";
string dir=Path.GetFullPath("Builds/SkinCase-"+Guid.NewGuid().ToString("N"));
if(File.Exists(source)||File.Exists(asset)||Directory.Exists(dir))throw new IOException("Use an empty output location.");
Directory.CreateDirectory(dir);
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,0,-18);
    var owner=new GameObject("Client");
    var trial=owner.AddComponent<DeformationTrial>();
    Vector3 p(float x,float y,float z)=>new Vector3(x,y,z);
    Transform Child(string name,Transform parent,Vector3 at){
        var t=new GameObject(name).transform;
        t.SetParent(parent,false);t.localPosition=at;return t;
    }
    var visual=Child("Skin",owner.transform,p(2,0,1));
    var a=Child("First",owner.transform,p(-1,2,0));
    var b=Child("Second",a,p(0,2,0));
    var rend=visual.gameObject.AddComponent<SkinnedMeshRenderer>();
    var skin=new Mesh{name="Body"};
    skin.vertices=new[]{p(1,1,0),p(0,1,-1),p(1,-1,0),p(-2,0,2)};
    skin.normals=Enumerable.Repeat(new Vector3(1,2,2).normalized,4).ToArray();
    skin.tangents=Enumerable.Repeat(new Vector4(0,.70710678f,-.70710678f,-1),4).ToArray();
    skin.uv=new[]{Vector2.right,Vector2.up,Vector2.zero,Vector2.one};
    skin.colors=new[]{Color.red,Color.green,Color.blue,Color.cyan};
    skin.subMeshCount=2;
    skin.SetTriangles(new[]{2,0,1},0);skin.SetTriangles(new[]{2,3,0},1);
    skin.bindposes=new[]{a,b}.Select(t=>t.worldToLocalMatrix*visual.localToWorldMatrix).ToArray();
    var w=new[]{1,0,.25f,.5f};
    skin.boneWeights=w.Select(f=>new BoneWeight{boneIndex0=f>=.5f?0:1,boneIndex1=f>=.5f?1:0,
        weight0=Mathf.Max(f,1-f),weight1=Mathf.Min(f,1-f)}).ToArray();
    skin.AddBlendShapeFrame("Twist",100,new[]{p(0,1,0),p(0,2,1),p(3,-1,0),p(1,0,3)},
        Enumerable.Repeat(p(.3f,0,.1f),4).ToArray(),Enumerable.Repeat(p(.25f,0,0),4).ToArray());
    AssetDatabase.CreateAsset(skin,asset);
    rend.sharedMesh=skin;rend.bones=new[]{a,b};rend.rootBone=a;
    rend.quality=SkinQuality.Bone4;
    var material=AssetDatabase.GetBuiltinExtraResource<Material>("Default-Material.mat");
    rend.sharedMaterials=new[]{material,material};
    trial.model=rend;trial.first=a;trial.second=b;
    if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save client");
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions {
        mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,
        packageId="dev.polyspecs.tests.deformation",extension=Path.GetFullPath("Inputs/SkinTrace.js"),
        apiUsageFrame=-1
    });
    int player=-1;
    if(report.accepted&&report.signatureVerified){
        // Read back every channel, including those omitted by the default material.
        PlayerSettings.stripUnusedMeshComponents=false;
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{source},locationPathName=dir+"/Skin.app",
            target=BuildTarget.StandaloneOSX,extraScriptingDefines=new[]{"POLYSPECS_TEST_PLAYER"},options=BuildOptions.StrictMode
        });
        player=(int)result.summary.totalErrors;
        if(result.summary.result!=BuildResult.Succeeded||player!=0)
            throw new InvalidOperationException("Unity player failed "+result.summary.result);
        File.WriteAllText("Builds/latest-deformation.txt",dir);
    }
    return new{dir,player,report.accepted,report.signatureVerified,report.packageBytes,
        issues=report.issues.Where(i=>i.severity=="error").GroupBy(v=>v.code).Select(g=>new{g.Key,n=g.Count(),first=g.First()}).Take(9)};
}finally{
    if(PlayerSettings.stripUnusedMeshComponents!=strip)PlayerSettings.stripUnusedMeshComponents=strip;
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
}
