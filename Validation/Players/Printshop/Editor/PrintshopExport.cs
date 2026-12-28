using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Printshop/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Printshop project.");
var lastPath = last.path;
const string source = "Assets/PrintshopClient.unity";
const string client="Printshop";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var main=new GameObject("Main Camera"){tag="MainCamera"}.AddComponent<Camera>();
    main.orthographic=true;
    main.orthographicSize=4.5f;
    main.clearFlags=CameraClearFlags.SolidColor;
    main.backgroundColor=Color.black;
    main.allowHDR=main.allowMSAA=false;
    main.transform.position=new Vector3(0,0,-8);
    var palette=new[]{Color.red,Color.green,Color.blue,Color.yellow};
    for(int i=0;i<4;i++){
        var quad=GameObject.CreatePrimitive(PrimitiveType.Quad);
        quad.name="Chip "+i;
        quad.transform.position=new Vector3((i%2)*8-4,(i/2)*4.5f-2.25f,0);
        quad.transform.localScale=new Vector3(6,3,1);
        UnityEngine.Object.DestroyImmediate(quad.GetComponent<Collider>());
        var asset="Assets/Ink"+i+".mat";
        var m=AssetDatabase.LoadAssetAtPath<Material>(asset);
        if(!m){
            m=new Material(Shader.Find("Unlit/Color")){color=palette[i]};
            AssetDatabase.CreateAsset(m,asset);
        }
        if(!m||m.color!=palette[i])throw new InvalidOperationException(asset);
        quad.GetComponent<Renderer>().sharedMaterial=m;
    }
    new GameObject("Client").AddComponent<PrintshopTrial>();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/PrintshopTrace.js"), apiUsageFrame = -1,
        native = true, gameView = true, displayAspect = 16f / 9f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_PRINTSHOP_PLAYER" },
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
