using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.IO;
var previous=SceneManager.GetActiveScene();
var probe=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(probe);
var output=Path.GetFullPath("Builds/Tests/Selection-"+System.Guid.NewGuid().ToString("N"));
try
{
    var camera=new GameObject("Main Camera",typeof(Camera));
    camera.tag="MainCamera";
    camera.transform.position=Vector3.back*2;
    var test=SelectionFixture.Create();
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.selection"};
    var report=LensBuild.Build(output,options,false);
    if(!report.Failed)File.WriteAllText("Builds/latest-selection.txt",output);
    test.entry.inputType=TMPro.TMP_InputField.InputType.Password;
    test.entry.SetTextWithoutNotify("synthetic");
    bool rejected=LensBuild.Analyze(options).Failed;
    return new {report.Failed,report.methods,report.issues,rejected};
}
finally
{
    EditorSceneManager.CloseScene(probe,true);
    SceneManager.SetActiveScene(previous);
}
