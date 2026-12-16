using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.IO;
// Playground reads the repository. Standalone consumer labs stage the
// two observers inside the project along with their other test inputs.
var traces=Directory.Exists("../Validation/Interop")?"../Validation/Interop":"Inputs";
var previous=SceneManager.GetActiveScene();
var probe=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(probe);
var output=Path.GetFullPath("Builds/Tests/Selection-"+System.Guid.NewGuid().ToString("N"));
var observer=Path.GetTempFileName();
try
{
    File.WriteAllText(observer,File.ReadAllText(Path.Combine(traces,"ManagedEntries.js"))+"\n"+
        File.ReadAllText(Path.Combine(traces,"SelectionTrace.js")));
    var camera=new GameObject("Main Camera",typeof(Camera));
    camera.tag="MainCamera";
    camera.transform.position=Vector3.back*2;
    var test=SelectionFixture.Create();
    var options=new PolySpecs.Editor.BuildOptions{apiUsageFrame=56,packageId="dev.polyspecs.tests.selection",includeAudio=false,extension=observer};
    var report=LensBuild.Build(output,options);
    if(!report.Failed)File.WriteAllText("Builds/latest-selection.txt",output);
    test.entry.inputType=TMPro.TMP_InputField.InputType.Password;
    test.entry.SetTextWithoutNotify("synthetic");
    bool rejected=LensBuild.Analyze(options).Failed;
    if(!rejected)throw new System.Exception("A password was accepted in a player scene.");
    return new {report.Failed,report.methods,report.issues,rejected};
}
finally{
    File.Delete(observer);
    EditorSceneManager.CloseScene(probe,true);
    SceneManager.SetActiveScene(previous);
}
