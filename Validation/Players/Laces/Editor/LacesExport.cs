using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Laces/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Laces project.");
var lastPath = last.path;
const string source = "Assets/LacesClient.unity";
const string client="Laces";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<LacesTrial>();
    var pass = new GameObject("Strip view").AddComponent<Camera>();
    pass.enabled=false;
    pass.orthographic=true;
    pass.orthographicSize=3;
    pass.transform.position=new Vector3(0,0,-6);
    pass.backgroundColor=Color.black;
    pass.clearFlags=CameraClearFlags.SolidColor;
    pass.allowHDR=false;
    pass.allowMSAA=false;
    trial.eye=pass;
    Material Ink(string name,string shader,Color color)
    {
        string path="Assets/Laces"+name+".mat";
        var m=AssetDatabase.LoadAssetAtPath<Material>(path);
        if(m)return m;
        m=new Material(Shader.Find(shader)){name=name};
        if (m.HasProperty("_Color")) m.color=color;
        AssetDatabase.CreateAsset(m,path);
        return m;
    }
    trial.red=Ink("Red","Unlit/Color",Color.red);
    trial.green=Ink("Green","Unlit/Color",Color.green);
    trial.lit=Ink("Lit","Standard",new Color(.25f,.75f,.5f));
    var light = new GameObject("Sun").AddComponent<Light>();
    light.type=LightType.Directional;
    light.intensity=1;
    var ink=new GameObject("Arc").AddComponent<LineRenderer>();
    ink.useWorldSpace=false;
    ink.positionCount=3;
    ink.SetPositions(new[]{new Vector3(-2,1,0),new Vector3(0,1,0),new Vector3(2,1,0)});
    ink.sharedMaterials=new[]{trial.red,trial.green};
    ink.startWidth=ink.endWidth=.6f;
    ink.generateLightingData=true;
    trial.ink=ink;
    var tail=new GameObject("Sweep").AddComponent<TrailRenderer>();
    tail.transform.position=new Vector3(2,-1,0);
    tail.minVertexDistance=100f;
    tail.time=30;
    tail.emitting=true;
    tail.startWidth=tail.endWidth=.5f;
    tail.textureMode=LineTextureMode.Static;
    tail.sharedMaterials=new[]{trial.green,trial.red};
    trial.tail=tail;
    trial.stripes=Ink("Stripe","Unlit/Texture",Color.white);
    const string stripePath="Assets/LacesInk.asset";
    var stripeTexture=AssetDatabase.LoadAssetAtPath<Texture2D>(stripePath);
    if(!stripeTexture){
        stripeTexture=new Texture2D(8,2,TextureFormat.RGBA32,false,true){
            filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Repeat
        };
        var c=new[]{Color.red,Color.blue,Color.green,Color.white,Color.red,Color.green,Color.blue,Color.green};
        stripeTexture.SetPixels(c.Concat(c).ToArray());
        stripeTexture.Apply(false);
        AssetDatabase.CreateAsset(stripeTexture,stripePath);
    }
    trial.stripes.mainTexture=stripeTexture;
    EditorUtility.SetDirty(trial.stripes);
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/LacesTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_LACES_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        report.objects, report.triangles, report.textures,
        issues = report.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
