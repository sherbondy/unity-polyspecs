using System;
using System.IO;
using System.Collections.Generic;
using System.Security.Cryptography;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs;
using PolySpecs.Checks;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||
    SceneManager.sceneCount!=1||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, saved test scene.");
var reference=File.ReadAllText("Builds/Captures/sprite-press.json");
var capture=JObject.Parse(reference);
string Hash(string file)
{
    using var sha=SHA256.Create();
    return BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(file))).Replace("-","").ToLowerInvariant();
}
if((string)capture["version"]!=Application.unityVersion||
   (string)capture["trial"]!=Hash("Assets/BridgeChecks/Runtime/SpritePressTrial.cs")||
   (string)capture["capture"]!=Hash("Assets/BridgeChecks/PlayMode/SpritePressChecks.cs"))
    throw new InvalidDataException("Run SpritePressChecks.BuildAndBend with the current Editor and sources before exporting.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/SpritePress-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
try{
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.gameObject.AddComponent<PolyScreen>().aspectRatio=4f/3;
    camera.orthographic=true;camera.orthographicSize=1.25f;camera.aspect=4f/3;camera.allowHDR=false;
    camera.transform.position=Vector3.back*3;
    camera.clearFlags=CameraClearFlags.SolidColor;
    camera.backgroundColor=new Color(.035f,.04f,.05f,1);
    var client=new GameObject("Press").AddComponent<SpritePressTrial>();
    SpriteRenderer Show(string name,float x){
        var node=new GameObject(name);
        node.transform.position=new Vector3(x,0,0);
        return node.AddComponent<SpriteRenderer>();
    }
    client.left=Show("Left",-.63f);
    client.right=Show("Right",.63f);
    var builds=new List<object>();
    foreach(bool layers in new[]{false,true}){
        string label=layers?"sprite-layers":"sprite-default";
        string path=Path.Combine(dir,label);
        var options=new PolySpecs.Editor.BuildOptions{
            packageId="dev.polyspecs.tests.spritepress",apiUsageFrame=-1,recordFrameIntervals=true,
            linearTransparency=layers,includeAudio=false,extension=Path.GetFullPath("AgentScripts/SpritePressTrace.js")
        };
        var report=LensBuild.Build(path,options);
        if(!report.accepted||!report.signatureVerified||report.packageBytes>PolySpecs.Editor.BuildOptions.MaximumBytes)
            throw new InvalidDataException(report.ToJson());
        File.WriteAllText(Path.Combine(path,"reference.json"),reference);
        builds.Add(new{label,report.packageBytes,report.methods,report.issues,report.signatureVerified});
    }
    File.WriteAllText("Builds/latest-spritepress.txt",dir);
    return new{dir,builds};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
