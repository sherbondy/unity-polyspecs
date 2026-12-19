// Copy NotoEmoji[wght].ttf and OFL.txt from google/fonts at
// 8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5, ofl/notoemoji, to
// Assets/PolySpecs Font Test. Name the local font NotoEmoji.ttf.
using System;
using System.IO;
using System.Linq;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using TMPro;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="Playground"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new Exception("Use the clean Playground test project.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    var viewer=new GameObject("Viewer").AddComponent<Camera>();
    viewer.tag="MainCamera";
    var primary=Resources.Load<TMP_FontAsset>(LetterCaseTrial.Primary);
    if(!primary)throw new Exception("Import TMP Essential Resources.");
    var trial=new GameObject("Client").AddComponent<LetterCaseTrial>();
    trial.caption=LetterCaseTrial.Display(viewer,primary);
    var dir=Path.GetFullPath("Builds/LetterCase-"+Guid.NewGuid().ToString("N"));
    var opts=new PolySpecs.Editor.BuildOptions { apiUsageFrame=-1,packageId="dev.polyspecs.tests.lettercase",
        fallbackFontPaths=new[]{LetterCaseTrial.FontPath},
        extension=Path.GetFullPath("AgentScripts/LetterCaseTrace.js") };
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified||report.issues.Any(q=>q.code=="PS483")){
        File.WriteAllText("Builds/lettercase-failed.json",Newtonsoft.Json.JsonConvert.SerializeObject(report.issues));
        return new{report.issues};
    }
    File.WriteAllText("Builds/latest-lettercase.txt",dir);
    return new{dir,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
