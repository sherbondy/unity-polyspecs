using System;
using System.Linq;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
if(!Application.isBatchMode||Application.isPlaying||SceneManager.GetActiveScene().isDirty||
    !Application.dataPath.EndsWith("/.work/Unity67/Dynamics/Assets"))
    throw new InvalidOperationException("Open clean staging project");

var records=new System.Collections.Generic.List<object>();
for(int i=0;i<8;i++){
    var scene=EditorSceneManager.NewPreviewScene();
    try{
        var parent=new GameObject("Moving");
        SceneManager.MoveGameObjectToScene(parent,scene);
        var body=parent.AddComponent<Rigidbody2D>();
        body.gravityScale=0;
        var col=parent.AddComponent<BoxCollider2D>();col.size=Vector2.one;
        var hinge=i<4;
        HingeJoint2D h=null;SliderJoint2D s=null;
        float lo=i%4==0?0:i%4==1?40:i%4==2?-40:0,hi=i%4==0?-40:i%4==1?0:i%4==2?0:40;
        float speed=i%2==0?200:-200;
        if(hinge){
            h=parent.AddComponent<HingeJoint2D>();
            h.autoConfigureConnectedAnchor=false;h.anchor=h.connectedAnchor=Vector2.zero;
            h.limits=new JointAngleLimits2D{min=lo,max=hi};h.useLimits=true;
            body.angularVelocity=speed;
        }else{
            s=parent.AddComponent<SliderJoint2D>();
            s.autoConfigureConnectedAnchor=false;s.anchor=s.connectedAnchor=Vector2.zero;
            s.autoConfigureAngle=false;s.angle=0;
            s.limits=new JointTranslationLimits2D{min=lo*.01f,max=hi*.01f};s.useLimits=true;
            body.linearVelocity=new Vector2(speed*.01f,0);
        }
        Physics2D.SyncTransforms();
        var space=scene.GetPhysicsScene2D();
        var series=new System.Collections.Generic.List<float[]>();
        for(int k=0;k<=20;k++){
            if(k>0&&!space.Simulate(.02f))throw new Exception("simulate");
            if(k<3||k==5||k==10||k==20)
                series.Add(hinge?new float[]{body.rotation,h.jointAngle,body.angularVelocity,(int)h.limitState}:
                    new float[]{body.position.x,s.jointTranslation,body.linearVelocity.x,(int)s.limitState});
        }
        records.Add(new{hinge,limits=hinge?new[]{h.limits.min,h.limits.max}:new[]{s.limits.min,s.limits.max},speed,series});
    }finally{EditorSceneManager.ClosePreviewScene(scene);}
}
File.WriteAllText("Builds/joint-limits.json",Newtonsoft.Json.JsonConvert.SerializeObject(records,Newtonsoft.Json.Formatting.Indented));
return records;
