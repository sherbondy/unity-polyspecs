// A discrete measurement of the controller's direction clamp, with an
// independent random sweep. Never export model data into the reference table.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Newtonsoft.Json;
using Object=UnityEngine.Object;

if(!Application.isBatchMode||Application.isPlaying||Directory.GetParent(Application.dataPath).Name!="CompatLab")
    throw new Exception("Use the private CompatLab project.");
var file=AssetDatabase.FindAssets("Dummy t:Model",new[]{"Assets/Plugins/RootMotion/Shared Demo Assets"})
    .Select(AssetDatabase.GUIDToAssetPath).Single(p=>Path.GetFileName(p)=="Dummy.FBX");
var graph=AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>("Assets/Compatibility/Measure.controller");
var preview=EditorSceneManager.NewPreviewScene();
var points=new List<float[]>();
var orthogonal=new List<float>();
try{
    var source=AssetDatabase.LoadAssetAtPath<GameObject>(file);
    var go=(GameObject)Object.Instantiate(source,preview);
    var player=go.GetComponent<Animator>();
    go.transform.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
    var ctrl=go.AddComponent<GazeSample>();
    player.runtimeAnimatorController=graph;
    player.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    player.applyRootMotion=false;
    player.Rebind();player.fireEvents=false;player.speed=0;
    void Apply(){player.Play("Base Layer.Measure",0,.035f);player.Update(0);}
    ctrl.strength=0;Apply();
    var head=player.GetBoneTransform(HumanBodyBones.Head);
    var eye=head.position;
    var forward=head.up;
    var up=Vector3.Cross(forward,Vector3.right).normalized;
    float Angle(Vector3 x,Vector3 y)=>Mathf.Atan2(Vector3.Cross(x,y).magnitude,Vector3.Dot(x,y))*Mathf.Rad2Deg;
    var rng=new System.Random(23179);
    for(int index=0;index<129*129+5000;index++){
        float i=index<129*129?(float)(index/129)/128:(float)rng.NextDouble();
        float j=index<129*129?(float)(index%129)/128:(float)rng.NextDouble();
        float margin=Mathf.Clamp(.5f-.5f*Mathf.Cos(i*Mathf.PI),.001f,.999f);
        float t=.5f-.5f*Mathf.Cos(j*Mathf.PI);
        var dir=Quaternion.AngleAxis(180f*(1-margin*t),up)*forward;
        ctrl.at=eye+dir*2;ctrl.strength=1;ctrl.body=0;ctrl.head=1;ctrl.clamp=margin;
        int before=ctrl.count;
        Apply();
        if(ctrl.count==before)throw new Exception("Skipped IK");
        points.Add(new[]{Angle(forward,dir),margin,Angle(forward,head.up)});
        if(index>=129*129){
            var tangent=Vector3.Cross(forward,Vector3.up).normalized;
            var other=Quaternion.AngleAxis(180f*(1-margin*t),tangent)*forward;
            ctrl.at=eye+other*2;Apply();
            orthogonal.Add(Angle(forward,head.up));
        }
    }
    File.WriteAllText("Builds/gaze-profile.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,points,orthogonal}));
    return points.Count;
}finally{EditorSceneManager.ClosePreviewScene(preview);}
