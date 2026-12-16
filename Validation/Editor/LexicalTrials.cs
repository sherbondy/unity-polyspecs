// Copy OrderedTrial, AlphabetTrial, StringKeyTrial and WordTrial into Assets,
// then put LexicalTrace.js in AgentScripts. Run in a clean batch project.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using PolySpecs.Editor;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using BuildOptions=PolySpecs.Editor.BuildOptions;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||
    EditorUtility.scriptCompilationFailed||previous.isDirty||SceneManager.sceneCount!=1||
    string.IsNullOrEmpty(previous.path))
    throw new InvalidOperationException("Run in a clean batch project with a saved scene.");

Directory.CreateDirectory("Builds");
string path=Path.GetFullPath("Builds/lexical-"+Guid.NewGuid().ToString("N"));
string observer=Path.GetFullPath("AgentScripts/Reference-"+Guid.NewGuid().ToString("N")+".js");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
try{
    new GameObject("Main Camera").AddComponent<Camera>().tag="MainCamera";
    var reference=new Dictionary<string,object>();
    void Compare<T>(Action<T> run,Func<T,int> checks,Func<T,int> count,Func<T,float[]> values)
        where T:MonoBehaviour
    {
        var probe=new GameObject("Editor reference").AddComponent<T>();
        run(probe);
        var samples=values(probe).Take(count(probe)).ToArray();
        if(checks(probe)<=0||count(probe)!=samples.Length||samples.Length==0)
            throw new InvalidDataException(typeof(T).Name);
        reference.Add(typeof(T).Name,new {checks=checks(probe),samples});
        // The exported client must start from a fresh object, without
        // any of the state or arrays measured by the Editor.
        UnityEngine.Object.DestroyImmediate(probe.gameObject);
        new GameObject(typeof(T).Name).AddComponent<T>();
    }
    Compare<OrderedTrial>(t=>t.Run(),t=>t.checks,t=>t.count,t=>t.samples);
    Compare<AlphabetTrial>(t=>t.Run(),t=>t.checks,t=>t.count,t=>t.samples);
    Compare<StringKeyTrial>(t=>t.Run(),t=>t.checks,t=>t.count,t=>t.samples);
    Compare<WordTrial>(t=>t.Run(),t=>t.checks,t=>t.count,t=>t.samples);
    var options=new BuildOptions{packageId="dev.polyspecs.tests.lexical",includeBuildScenes=false,
        apiUsageFrame=145,extension=observer};
    string data=JsonConvert.SerializeObject(reference);
    File.WriteAllText(observer,"var lexicalReference="+data+";\n"+File.ReadAllText("AgentScripts/LexicalTrace.js"));
    var r=LensBuild.Build(path,options);
    File.WriteAllText("Builds/latest-lexical.txt",path);
    File.WriteAllText(Path.Combine(path,"reference.json"),data);
    return new{r.methods,r.accepted,r.signatureVerified,r.packageBytes,
        errors=r.issues.Where(i=>i.severity=="error").Select(i=>i.path+" "+i.message).Distinct().Take(5).ToArray()};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(File.Exists(observer))File.Delete(observer);
}
