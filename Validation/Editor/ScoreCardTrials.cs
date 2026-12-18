// Put ScoreCardTrial.cs under Assets and ScoreCardTrace.js in AgentScripts.
// Run in a clean Unity 6.7 project with the three installed SDK archives.
using TMPro;
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Newtonsoft.Json;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean batch project with one saved scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var path=Path.GetFullPath("Builds/ScoreCard-"+Guid.NewGuid().ToString("N"));
var extension=path+".js";
try
{
    ScoreCardTrial Create()
    {
        var camera=new GameObject("Reader").AddComponent<Camera>();
        camera.tag="MainCamera";
        var root=new GameObject("Display",typeof(RectTransform));
        var canvas=root.AddComponent<Canvas>();
        canvas.renderMode=RenderMode.WorldSpace;
        canvas.worldCamera=camera;
        root.transform.position=new Vector3(0,0,1);
        root.transform.localScale=Vector3.one*.001f;
        var label=new GameObject("Status",typeof(RectTransform));
        label.transform.SetParent(root.transform,false);
        var caption=label.AddComponent<TextMeshProUGUI>();
        caption.font=AssetDatabase.LoadAssetAtPath<TMP_FontAsset>("Assets/TextMesh Pro/Resources/Fonts & Materials/LiberationSans SDF.asset");
        if(!caption.font)throw new Exception("Import TMP Essential Resources first.");
        caption.fontSize=32;
        caption.alignment=TextAlignmentOptions.TopLeft;
        caption.rectTransform.sizeDelta=new Vector2(300,240);
        caption.text="Team";
        var trial=new GameObject("Score").AddComponent<ScoreCardTrial>();
        trial.caption=caption;
        return trial;
    }

    // Build from untouched components. Generate the reference in a different
    // scene each time so a previous run cannot supply stale measurements.
    string reference;
    {
        var trial=Create();
        trial.Start();
        if(trial.writes!=8||trial.values.Length!=80)throw new Exception("Incomplete reference.");
        reference=JsonConvert.SerializeObject(new{unity=Application.unityVersion,trial.values,trial.history,trial.writes});
    }
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(scene);
    Create();
    var settings=new BuildOptions{packageId="dev.polyspecs.tests.scorecard",includeBuildScenes=false,includeAudio=false,
        recordFrameIntervals=true,apiUsageFrame=30,extension=extension};
    Directory.CreateDirectory("Builds");
    File.WriteAllText(extension,"const scoreReference="+reference+";\n"+File.ReadAllText("AgentScripts/ScoreCardTrace.js"));
    var r=LensBuild.Build(path,settings);
    if(!r.accepted||!r.signatureVerified)
        return new{error="Lens",issues=r.issues.Where(i=>i.severity=="error").Select(i=>i.message).Take(9).ToArray()};
    File.WriteAllText(Path.Combine(path,"reference.json"),reference);
    File.WriteAllText("Builds/latest-scorecard.txt",path);
    return new{path,r.methods,r.packageBytes,r.signatureVerified};
}
finally
{
    if(File.Exists(extension))File.Delete(extension);
    SceneManager.SetActiveScene(previous);
    if(scene.IsValid()&&scene.isLoaded)EditorSceneManager.CloseScene(scene,true);
}
