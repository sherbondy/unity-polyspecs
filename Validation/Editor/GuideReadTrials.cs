using System;
using System.IO;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||
    previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use one clean saved SampleLab scene.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Read-"+Guid.NewGuid().ToString("N"));
var silence=AudioClip.Create("Silence",2400,1,24000,false);
try{
    var cam=new GameObject("Eye").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.transform.position=new Vector3(0,0,-1);
    var test=new GameObject("Check").AddComponent<GuideReadProbe>();
    test.request=new GameObject("Catalog").AddComponent<WebRead>();
    var shifts=new GameObject("Shift").AddComponent<GroupShift>();
    var items=shifts.items=test.cubes=new Transform[2];
    for(int i=0;i<items.Length;i++){
        var block=items[i]=GameObject.CreatePrimitive(PrimitiveType.Cube).transform;
        block.SetParent(shifts.transform,false);
        block.localPosition=new Vector3(i==0?-.2f:.2f,0,0);
        block.localScale=Vector3.one*.14f;
    }
    var source=items[0].gameObject.AddComponent<AudioSource>();
    source.playOnAwake=false;
    source.clip=silence;
    test.cue=items[0].gameObject.AddComponent<DockCue>();
    var report=LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        packageId="dev.polyspecs.tests.guideread",
        webOrigins="https://polyspecs.dev",
        includeAudio=false,extension=Path.GetFullPath("Inputs/GuideReadTrace.js")
    });
    if(report.accepted&&report.signatureVerified)File.WriteAllText("Builds/latest-guide-read.txt",dir);
    return new {dir,report.accepted,report.methods,report.packageBytes,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    UnityEngine.Object.DestroyImmediate(silence);
}
