using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Checks;
using PolySpecs.Editor;
using System.Reflection;
using UnityEngine.XR.Interaction.Toolkit.Inputs;
using UnityEngine.XR.Interaction.Toolkit.UI;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/follow-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.follow",includeAudio=false};
    var basis=new GameObject("Origin").transform;
    basis.SetPositionAndRotation(new Vector3(.25f,.27f,.3f),Quaternion.Euler(10,17,22));
    basis.localScale=Vector3.one*1.35f;
    var target=new GameObject("Target").transform;
    target.SetParent(basis,false);
    var filters=new[]{false,true}.Select(local=>{
        var go=new GameObject(local?"Local":"World");
        go.transform.SetParent(basis,false);
        var c=go.AddComponent<XRTransformStabilizer>();
        c.targetTransform=target;c.positionStabilization=.22f;c.angleStabilization=35f;c.useLocalSpace=local;
        return c;
    }).ToArray();
    var panel=new GameObject("Offset panel").AddComponent<LazyFollow>();
    panel.target=target;panel.targetOffset=new Vector3(.1f,.3f,.6f);
    panel.snapOnEnable=true;panel.positionFollowMode=LazyFollow.PositionFollowMode.Follow;
    panel.rotationFollowMode=LazyFollow.RotationFollowMode.Follow;
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    object Pose(Transform t)=>new{p=new[]{t.localPosition.x,t.localPosition.y,t.localPosition.z},
        r=new[]{t.localRotation.x,t.localRotation.y,t.localRotation.z,t.localRotation.w}};
    var sequence=new System.Collections.Generic.List<object>();
    for(int i=0;i<42;i++){
        float dt=1f/new[]{15,24,30,60,72,90,120}[i%7];
        target.SetLocalPositionAndRotation(new Vector3(.07f*Mathf.Sin(.21f*i),.008f*i,.08f*Mathf.Cos(i*.64f)),
            Quaternion.Euler(2*i,7*Mathf.Sin(.3f*i),i%11));
        var values=filters.Select(c=>{
            var t=c.transform;
            XRTransformStabilizer.ApplyStabilization(ref t,in target,c.positionStabilization,c.angleStabilization,dt,c.useLocalSpace);
            return Pose(t);
        }).ToArray();
        sequence.Add(new{dt,goal=Pose(target),values});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(sequence));
    File.WriteAllText("Builds/latest-follow.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
