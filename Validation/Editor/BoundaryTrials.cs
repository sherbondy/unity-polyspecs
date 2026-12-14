using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

if(Application.isPlaying||Physics2D.defaultContactOffset!=.01f)
    throw new InvalidOperationException("Use Edit Mode with Unity's default 2D contact offset.");
var sizes=new[]{new[]{.1f,.16f},new[]{1f,1f},new[]{.2f,.2f},new[]{.4f,.76f},new[]{.044f,.104f},new[]{.5f,1f}};
var levels=new[]{-.57f,0f,.42f,.57f,.5f,-.5f,1f,-1f,-.05f,.05f,.7f,1.6f,3f,-4.5f,-10f,-22f};
var inputs=new List<float[]>();
foreach(var pair in sizes)foreach(var origin in levels)
    foreach(var delta in new[]{-.000001f,-.0000001f,0,.0000001f,.000001f}){
        float center=(float)Math.Round(origin+(pair[0]+pair[1])*.5+.02,4)+delta;
        inputs.Add(new[]{origin,center,pair[0],pair[1]});
    }
string Record(bool horizontal,bool upper){
    var preview=EditorSceneManager.NewPreviewScene();
    var root=new GameObject("Box threshold");
    try{
        var bodies=new List<Rigidbody2D>();
        var scene=preview.GetPhysicsScene2D();
        if(!scene.IsValid()||scene==Physics2D.defaultPhysicsScene)throw new Exception("Isolated physics scene required.");
        for(int i=0;i<inputs.Count;i++){
            var item=inputs[i];
            Transform Face(float y,float h){
                var go=new GameObject("Face");
                go.transform.SetParent(root.transform);
                var x=i*.75f;
                go.transform.position=horizontal?new Vector3(y,x):new Vector3(x,y);
                go.AddComponent<BoxCollider2D>().size=horizontal?new Vector2(h,.45f):new Vector2(.45f,h);
                return go.transform;
            }
            var a=Face(item[0],item[2]);
            var b=Face(item[1],item[3]);
            var body=(upper?b:a).gameObject.AddComponent<Rigidbody2D>();
            body.freezeRotation=true;
            body.gravityScale=0;
            bodies.Add(body);
        }
        SceneManager.MoveGameObjectToScene(root,preview);
        foreach(var body in bodies)body.linearVelocity=(horizontal?Vector2.right:Vector2.up)*(upper?-.2f:.2f);
        if(!scene.Simulate(.02f))throw new InvalidOperationException("Cannot simulate private scene.");
        return string.Concat(bodies.Select(b=>{
            float value=horizontal?b.linearVelocity.x:b.linearVelocity.y;
            if(Mathf.Abs(value)<.000001f)return '1';
            if(Mathf.Abs(value-(upper?-.2f:.2f))<.000001f)return '0';
            throw new Exception("Unexpected contact response.");
        }));
    }finally{
        if(root&&root.scene!=preview)UnityEngine.Object.DestroyImmediate(root);
        EditorSceneManager.ClosePreviewScene(preview);
    }
}
var rows=new{unity=Application.unityVersion,inputs,
    up=Record(false,true),down=Record(false,false),right=Record(true,true),left=Record(true,false)};
Directory.CreateDirectory("Builds");
File.WriteAllText("Builds/box-boundaries.json",JsonConvert.SerializeObject(rows)+"\n");
return new{rows.unity,inputs.Count,equalAxes=rows.up==rows.right&&rows.down==rows.left,
    top=rows.up.Count(a=>a=='1'),bottom=rows.down.Count(a=>a=='1')};
