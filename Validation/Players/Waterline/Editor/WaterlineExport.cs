using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Waterline/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Waterline project.");
var lastPath = last.path;
const string source = "Assets/WaterlineClient.unity";
const string client="Waterline";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    if(!(GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset))
        throw new InvalidOperationException("Install the two-renderer profile in Waterline first.");
    var main=new GameObject("Main Camera").AddComponent<Camera>();
    main.tag="MainCamera";
    main.transform.position=new Vector3(-1,1.5f,-3);
    main.transform.rotation=Quaternion.Euler(9,-12,0);
    main.clearFlags=CameraClearFlags.SolidColor;
    main.backgroundColor=Color.black;
    main.allowHDR=main.allowMSAA=false;
    main.GetUniversalAdditionalCameraData();
    RenderSettings.fog=true;
    var game=new GameObject("Client").AddComponent<WaterlineTrial>();
    game.source=new GameObject("View").AddComponent<Camera>();
    game.source.enabled=false;
    game.source.nearClipPlane=.2f;
    game.source.farClipPlane=32;
    game.source.allowHDR=game.source.allowMSAA=false;
    game.source.clearFlags=CameraClearFlags.SolidColor;
    game.source.backgroundColor=Color.black;
    game.source.GetUniversalAdditionalCameraData();
    game.plane=new GameObject("Water").transform;
    game.water=game.plane.gameObject.AddComponent<PlanarReflections>();
    game.water.target=game.plane.gameObject;
    game.water.m_settings.m_ReflectLayers=1<<8;
    // The front-facing signal should be red. One other face is below
    // the oblique clip plane, and another lies on an excluded layer.
    foreach(var item in new[]{
        (name:"Signal",pos:new Vector3(0,1.5f,3),layer:8,color:Color.red),
        (name:"Submerged",pos:new Vector3(-1.4f,-1.2f,3),layer:8,color:Color.green),
        (name:"Distant",pos:new Vector3(1.4f,1.5f,3),layer:9,color:Color.blue)
    }){
        var shape=GameObject.CreatePrimitive(PrimitiveType.Quad);
        shape.name=item.name;
        shape.transform.position=item.pos;
        shape.transform.localScale=Vector3.one*.72f;
        shape.layer=item.layer;
        UnityEngine.Object.DestroyImmediate(shape.GetComponent<Collider>());
        string asset="Assets/RenderProfile/"+item.name+".mat";
        if(!AssetDatabase.LoadAssetAtPath<Material>(asset)){
            var ink=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=item.color};
            AssetDatabase.CreateAsset(ink,asset);
        }
        shape.GetComponent<Renderer>().sharedMaterial=AssetDatabase.LoadAssetAtPath<Material>(asset);
    }
    Material Ink(string name,Color tint)
    {
        var path="Assets/RenderProfile/"+name+".mat";
        var current=AssetDatabase.LoadAssetAtPath<Material>(path);
        if(!current){
            current=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=tint,enableInstancing=true};
            AssetDatabase.CreateAsset(current,path);
        }
        if(!current.enableInstancing||current.color!=tint)throw new InvalidOperationException(path);
        return current;
    }
    var manager=new GameObject("Cloud group");
    manager.SetActive(false);
    foreach(float x in new[]{-5f,5f}){
        var cloud=GameObject.CreatePrimitive(PrimitiveType.Quad);
        UnityEngine.Object.DestroyImmediate(cloud.GetComponent<Collider>());
        cloud.transform.SetParent(manager.transform,false);
        cloud.transform.localPosition=new Vector3(x,12,4);
        cloud.transform.localScale=Vector3.one*1.8f;
        cloud.GetComponent<Renderer>().sharedMaterial=Ink("Plume",Color.magenta);
        game.stamp=cloud.GetComponent<MeshFilter>().sharedMesh;
    }
    game.manager=manager.AddComponent<CloudManager>();
    game.manager.material=Ink("Plume",Color.magenta);
    game.manager.scale=.5f;
    game.groupInk=Ink("Lights",Color.yellow);
    var sky=new GameObject("Cloud space");
    sky.SetActive(false);
    game.sky=sky.AddComponent<SkyboxSystem>();
    game.sky.scalefactor=2;
    var particles=new GameObject("Cloud emitter");
    particles.SetActive(false);
    var ps=particles.AddComponent<ParticleSystem>();
    var mainModule=ps.main;
    mainModule.maxParticles=4;
    mainModule.playOnAwake=false;
    mainModule.simulationSpace=ParticleSystemSimulationSpace.World;
    var emission=ps.emission;
    emission.enabled=false;
    var shapeModule=ps.shape;
    shapeModule.enabled=false;
    particles.GetComponent<ParticleSystemRenderer>().enabled=false;
    var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);
    game.billows=particles.AddComponent<CloudRenderer>();
    game.billows.ps=ps;
    game.billows.cloudMaterial=Ink("Bank",Color.cyan);
    game.billows.cloudMeshes=new[]{cube.GetComponent<MeshFilter>().sharedMesh};
    UnityEngine.Object.DestroyImmediate(cube);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/WaterlineTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_WATERLINE_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        issues = report.issues.Select(i => i.code).ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
