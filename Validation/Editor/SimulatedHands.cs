// Compare the complete Play Mode hand generator to the SPECS 21-point solver.
// Temporary camera, no tracking frames from a user or other biometric input.
using System;
using System.IO;
using UnityEngine;
using PolySpecs;
using PolySpecs.XR.Editor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
var initial=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var doc=new JArray();
try{
    var c=new GameObject("Diagnostic head pose").AddComponent<Camera>();
    var sim=new HandSimulation{tracked=true};
    foreach(var side in new[]{SpatialSource.Left,SpatialSource.Right}){
        sim.side=side;
        for(int i=0;i<64;i++){
            c.transform.SetPositionAndRotation(new Vector3(.03f*i,-.15f,.1f),Quaternion.Euler(i,3*i,i-32));
            sim.curled=(Fingers)(i%32);sim.pinch=i/63f;sim.direct=i%2==0;
            sim.euler=new Vector3(40*Mathf.Sin(i*.34f),30,i*11);
            float units=i%3==0?100f/21:i%3==1?1:.35f;
            sim.Submit(c,units);
            var row=new JArray();
            for(int j=0;j<26;j++){
                if(!SpecsHands.TryGetPose(side,(HandJoint)j,out var pose))throw new Exception("Lost "+j);
                var p=pose.position;var r=pose.rotation;
                row.Add(new JArray(p.x,p.y,p.z,r.x,r.y,r.z,r.w));
            }
            doc.Add(new JObject{{"slot",(int)side},{"units",units},{"joints",row}});
        }
        sim.Release();
    }
    File.WriteAllText("Library/SimulatedHands.json",doc.ToString(Formatting.None));
    return new{frames=doc.Count};
}
finally{
    SpatialInput.Reset();
    SceneManager.SetActiveScene(initial);
    EditorSceneManager.CloseScene(scene,true);
}
