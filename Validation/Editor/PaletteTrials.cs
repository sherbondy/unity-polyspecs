// Run against the same fields in Unity and a signed Lens.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean batch project with one saved scene.");
var sheet=AssetDatabase.LoadAssetAtPath<StyleSheet>("Assets/BannerLab/Palette.uss");
if(!sheet)throw new Exception("Import Palette.uss with Planet.png.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var path=Path.GetFullPath("Builds/Palette-"+Guid.NewGuid().ToString("N"));
var display=ScriptableObject.CreateInstance<PanelSettings>();
try
{
    var camera=new GameObject("Viewer").AddComponent<Camera>();
    camera.tag="MainCamera";
    var root=new GameObject("Banner");
    root.SetActive(false);
    var doc=root.AddComponent<UIDocument>();
    doc.panelSettings=display;
    var trial=root.AddComponent<PaletteTrial>();
    trial.document=doc;
    trial.sheet=sheet;
    root.SetActive(true);
    var settings=new BuildOptions{packageId="dev.polyspecs.tests.customstyles",includeBuildScenes=false,includeAudio=false,
        extension=Path.GetFullPath("AgentScripts/PaletteTrace.js")};
    var r=LensBuild.Build(path,settings);
    if(!r.accepted||!r.signatureVerified||r.issues.Any(i=>i.code=="PS195"))
        return new{error="Lens",issues=r.issues.Take(12).Select(i=>new{i.code,i.message}).ToArray()};
    var flags=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
    var panel=doc.rootVisualElement.panel;
    var layout=panel.GetType().GetMethod("ValidateLayout",flags);
    var step=typeof(PaletteTrial).GetMethod("Update",flags);
    typeof(PaletteTrial).GetMethod("Start",flags).Invoke(trial,null);
    for(int i=0;i<36;i++){
        layout.Invoke(panel,null);
        layout.Invoke(panel,null);
        step.Invoke(trial,null);
    }
    if(!trial.finished)throw new Exception("Incomplete");
    var reference=new{unity=Application.unityVersion,trial.events,trial.samples,trial.layout};
    File.WriteAllText(Path.Combine(path,"reference.json"),Newtonsoft.Json.JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-palette.txt",path);
    return new{path,r.methods,r.packageBytes,r.signatureVerified,reference};
}
finally
{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    UnityEngine.Object.DestroyImmediate(display);
}
