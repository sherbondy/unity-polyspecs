using System;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

using PolySpecs.Editor;
using System.Reflection;
using Unity.Cinemachine;
using System.Collections.Generic;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/camera-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.camera",includeAudio=false};
    cam.orthographic=true;cam.orthographicSize=2;cam.aspect=1.5f;
    cam.transform.position=Vector3.back*10f;
    opts.displayAspect=1.5f;
    var brain=cam.gameObject.AddComponent<CinemachineBrain>();
    var marker=new GameObject("Tracking target");
    var v=new GameObject("Follow camera").AddComponent<CinemachineCamera>();
    v.Follow=marker.transform;v.Lens.OrthographicSize=2;v.Lens.NearClipPlane=.1f;
    v.transform.position=Vector3.back*10;
    var body=v.gameObject.AddComponent<CinemachinePositionComposer>();
    body.CameraDistance=10;body.Damping=new Vector3(.35f,.9f,.1f);
    var area=new GameObject("Room").AddComponent<BoxCollider2D>();area.isTrigger=true;area.size=new Vector2(24,16);
    var confiner=v.gameObject.AddComponent<CinemachineConfiner2D>();
    confiner.BoundingShape2D=area;confiner.Damping=0;confiner.SlowingDistance=0;
    Physics2D.SyncTransforms();
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    float[] P(Vector3 p)=>new[]{p.x,p.y,p.z};
    var trace=new List<object>();
    for(int i=0;i<180;i++){
        marker.transform.position=i<2?Vector3.zero:i<90?new Vector3(3*Mathf.Sin(i*.04f),1.5f*Mathf.Cos(i*.07f)):new Vector3(17,15);
        v.InternalUpdateCameraState(Vector3.up,i==0?-1f:1f/60);
        var state=v.State;
        trace.Add(new{target=P(marker.transform.position),position=P(state.GetFinalPosition()),size=state.Lens.OrthographicSize});
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(trace));
    File.WriteAllText("Builds/latest-camera.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
