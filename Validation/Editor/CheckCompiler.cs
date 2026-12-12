using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.IO;
var previous=SceneManager.GetActiveScene();
var probe=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(probe);
var output=Path.GetFullPath("Builds/Tests/Compiler-"+System.Guid.NewGuid().ToString("N"));
try
{
    var camera=new GameObject("Main Camera",typeof(Camera));
    camera.tag="MainCamera";
    var test=new GameObject("Arithmetic",typeof(ArithmeticProbe)).GetComponent<ArithmeticProbe>();
    test.template=new GameObject("Dormant").transform;
    new GameObject("Tip").transform.SetParent(test.template,false);
    test.template.gameObject.SetActive(false);
    var opts=new PolySpecs.Editor.BuildOptions();
    var report=LensBuild.Build(output,opts,false);
    test.Evaluate();
    var reference=new {test.quotient,test.remainder,test.total,test.ratio,test.flag,test.display,test.entries,test.looks,test.phase,
        right=new[]{test.right.x,test.right.y,test.right.z},clone=test.clone.name};
    File.WriteAllText(Path.Combine(output,"unity.json"),Newtonsoft.Json.JsonConvert.SerializeObject(reference));
    test.gameObject.AddComponent<UnsupportedProbe>();
    var rejected=LensBuild.Analyze(opts).Failed;
    return new {output,reference,rejected,report.methods,report.issues};
}
finally{SceneManager.SetActiveScene(previous);EditorSceneManager.CloseScene(probe,true);}
