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
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Haptics;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Feedback;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Transformers;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/manipulation-"+Guid.NewGuid().ToString("N"));

try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.manipulation",includeAudio=false};
    var manager=new GameObject("Manager").AddComponent<XRInteractionManager>();
    var origin=new GameObject("Right ray");
    var reference=new GameObject("Heading").transform;
    var ray=RayProbe.Make(origin,reference);
    ray.interactionManager=manager;
    ray.attachTransform=new GameObject("Ray end").transform;
    ray.lineType=XRRayInteractor.LineType.StraightLine;
    ray.rotateMode=XRRayInteractor.RotateMode.MatchDirection;
    ray.rotateReferenceFrame=reference;ray.rotateSpeed=150;ray.translateSpeed=2;
    ray.scaleMode=UnityEngine.XR.Interaction.Toolkit.Interactors.ScaleMode.ScaleOverTime;
    ray.directionalManipulationInput.inputSourceMode=XRInputValueReader.InputSourceMode.ManualValue;
    ray.directionalManipulationInput.manualValue=Vector2.right;
    ray.translateManipulationInput.inputSourceMode=XRInputValueReader.InputSourceMode.ManualValue;
    ray.translateManipulationInput.manualValue=Vector2.zero;
    ray.scaleOverTimeInput.inputSourceMode=XRInputValueReader.InputSourceMode.ManualValue;
    ray.scaleOverTimeInput.manualValue=Vector2.up;
    var player=origin.AddComponent<HapticImpulsePlayer>();
    player.amplitudeMultiplier=.5f;
    var response=origin.AddComponent<SimpleHapticFeedback>();
    response.SetInteractorSource(ray);response.hapticImpulsePlayer=player;
    response.playHoverEntered=false;response.playHoverExited=false;
    response.playSelectEntered=true;response.playSelectExited=true;
    response.selectEnteredData=new HapticImpulseData{amplitude=.8f,duration=.15f,frequency=120f};
    response.selectExitedData=new HapticImpulseData{amplitude=.4f,duration=.12f,frequency=80f};
    var box=new GameObject("Cube");box.layer=28;
    box.transform.position=Vector3.forward;
    box.transform.localScale=new Vector3(.16f,.12f,.11f);
    box.AddComponent<BoxCollider>();
    var rb=box.AddComponent<Rigidbody>();rb.isKinematic=true;rb.useGravity=false;
    var target=box.AddComponent<XRGrabInteractable>();
    target.interactionManager=manager;
    target.trackScale=true;target.throwOnDetach=false;target.useDynamicAttach=true;
    target.movementType=XRBaseInteractable.MovementType.Instantaneous;target.attachEaseInTime=0;
    var general=box.AddComponent<XRGeneralGrabTransformer>();
    general.allowOneHandedScaling=true;general.clampScaling=true;
    general.maximumScaleRatio=2f;general.minimumScaleRatio=.5f;general.oneHandedScaleSpeed=.24f;
    opts.extension=Path.GetFullPath("../Validation/Interop/ManipulationTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var turn=typeof(XRRayInteractor).GetMethod("RotateAttachTransform",BindingFlags.NonPublic|BindingFlags.Instance,null,
        new[]{typeof(Transform),typeof(Vector2),typeof(Quaternion)},null);
    var resize=typeof(XRGeneralGrabTransformer).GetMethod("ComputeNewOneHandedScale",BindingFlags.NonPublic|BindingFlags.Static);
    var start=box.transform.localScale;
    var t=ray.attachTransform;
    var rows=new System.Collections.Generic.List<object>();
    float[] V(Vector3 v)=>new[]{v.x,v.y,v.z};
    float[] Q(Quaternion r)=>new[]{r.x,r.y,r.z,r.w};
    foreach(int hz in new[]{20,30,60,90,120}){
        var size=start;
        for(int i=0;i<80;i++){
            var stick=new Vector2(Mathf.Sin(i*.31f),Mathf.Cos(i*.31f));
            var basis=Quaternion.Euler(i*.4f,i*3f,i*-.32f);
            turn.Invoke(ray,new object[]{t,stick,basis});
            float delta=i<32?1:-1;
            object[] args={size,start/.16f,true,start*.5f,start*2,delta,1f/hz,general.oneHandedScaleSpeed,Vector3.zero};
            resize.Invoke(null,args);size=(Vector3)args[8];
            rows.Add(new{hz,i,axis=new[]{stick.x,stick.y},basis=Q(basis),rotation=Q(t.rotation),delta,size=V(size)});
        }
    }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(rows));
    File.WriteAllText("Builds/latest-manipulation.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);

}
