// Trace the outlines Unity generates after edits to
// a compound 2D collider, independently of the exported scene geometry.
using System;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using Newtonsoft.Json;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;

if(!Application.isBatchMode||Application.isPlaying||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean Unity 6.7 LTS batch project.");
var previous=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var rows=new List<object>();
try{
    float distance=0;
    void Trace(int axis,float x,float y,float sx,float sy,float angle,float minimum=.0005f,bool shared=false,
        bool mirror=false,int operation=0,bool outlines=false,float? offset=null){
        var parent=new GameObject("Body");
        var body=parent.AddComponent<Rigidbody2D>();
        body.bodyType=RigidbodyType2D.Static;
        var composite=parent.AddComponent<CompositeCollider2D>();
        composite.generationType=CompositeCollider2D.GenerationType.Manual;
        composite.geometryType=outlines?CompositeCollider2D.GeometryType.Outlines:CompositeCollider2D.GeometryType.Polygons;
        composite.vertexDistance=minimum;
        composite.offsetDistance=offset??distance;
        composite.offset=new Vector2(.1f,-.35f);
        parent.transform.SetPositionAndRotation(new Vector3(2,-3,0),Quaternion.Euler(0,0,25));
        if(mirror)parent.transform.localScale=new Vector3(-1.5f,2,1);
        if(operation>0){
            var box=parent.AddComponent<BoxCollider2D>();
            box.size=new Vector2(1,1.5f);
            box.compositeOperation=Collider2D.CompositeOperation.Merge;
            box.compositeOrder=-1;
        }
        var go=shared?parent:new GameObject("Source");
        if(!shared){
            go.transform.SetParent(parent.transform,false);
            go.transform.localPosition=new Vector3(.3f,-.1f,0);
            go.transform.localRotation=Quaternion.Euler(0,0,angle);
        }
        go.transform.localScale=new Vector3(sx,sy,1);
        Collider2D shape;
        if(axis<0){
            var circle=go.AddComponent<CircleCollider2D>();
            circle.radius=x*.5f;
            shape=circle;
        }else{
            var capsule=go.AddComponent<CapsuleCollider2D>();
            capsule.direction=axis==1?CapsuleDirection2D.Vertical:CapsuleDirection2D.Horizontal;
            capsule.size=new Vector2(x,y);
            shape=capsule;
        }
        shape.offset=new Vector2(-.25f,.125f);
        shape.compositeOperation=operation>0?(Collider2D.CompositeOperation)operation:Collider2D.CompositeOperation.Merge;
        shape.compositeOrder=1;
        Physics2D.SyncTransforms();
        composite.GenerateGeometry();
        var paths=new List<float[]>();
        for(int j=0;j<composite.pathCount;j++){
            var v=new Vector2[composite.GetPathPointCount(j)];
            if(composite.GetPath(j,v)!=v.Length)throw new Exception("Short path");
            paths.Add(v.SelectMany(p=>new[]{p.x,p.y}).ToArray());
        }
        if(shape.composite!=composite)throw new Exception("Missing source");
        var group=new PhysicsShapeGroup2D();
        var pieces=new List<float[]>();
        if(composite.shapeCount>0){
            if(composite.GetShapes(group)!=composite.shapeCount)throw new Exception("Incomplete contact list.");
            for(int i=0;i<group.shapeCount;i++){
                var pts=new List<Vector2>();
                group.GetShapeVertices(i,pts);
                pieces.Add(pts.SelectMany(p=>new[]{p.x,p.y}).ToArray());
            }
        }
        rows.Add(new{pieces,error=shape.errorState.ToString(),shapeCount=composite.shapeCount,
            axis,x,y,sx,sy,angle,minimum,shared,mirror,operation,outlines,paths,offset=composite.offsetDistance});
        UnityEngine.Object.DestroyImmediate(parent);
    }
    int count=0;
    void Save(string name){
        var dest=Path.GetFullPath("Builds/Captures/compound-"+name+".json");
        Directory.CreateDirectory(Path.GetDirectoryName(dest));
        File.WriteAllText(dest,JsonConvert.SerializeObject(new{unity=Application.unityVersion,rows}));
        count+=rows.Count;
        rows.Clear();
    }
    foreach(bool merge in new[]{false,true}){
        distance=merge ? .00005f : 0;
        foreach(var share in new[]{true,false}){
            Trace(-1,1,1,1,1,0,shared:share);
            Trace(-1,2,2,1,2,share?0:35,shared:share);
            Trace(1,1,2,1,1,0,shared:share);
            Trace(0,3,1,1,1,0,shared:share);
            Trace(0,1,3,1,1,0,shared:share);
        }
        foreach(int axis in new[]{-1,0,1}){
            Trace(axis,.8f,2,-1.5f,1,19);
            Trace(axis,3,1,2,-1,56,mirror:true);
            Trace(axis,.8f,2,1,1,57,mirror:true);
            Trace(axis,.8f,2,1,1,57,outlines:true);
            foreach(float d in new[]{.0005f,.01f,.04f,.1f})Trace(axis,.8f,2,1,1,17,d);
            for(int op=1;op<=4;op++)Trace(axis,1.5f,3,1,1,17,operation:op);
        }
        Save(merge?"mixed":"curves");
    }
    foreach(float offset in new[]{0f,.00001f,.00005f,.001f}){
        foreach(float d in new[]{.00001f,.0001f,.0005f,.001f,.003f,.005f,.01f,.02f,.1f}){
            foreach(float size in new[]{.023f,.11f,.3f,1f})Trace(-1,size,size,1,1,0,d,false,false,0,false,offset);
        }
    }
    foreach(float offset in new[]{0f,.00005f,.0005f}){
        foreach(float size in new[]{.002f,.006f,.012f,.034f,.075f,.25f,.5f})
            foreach(int axis in new[]{-1,0,1})
                foreach(int turn in new[]{0,18,47})
                    Trace(axis,axis==0?size*3:size,axis==1?size*3:size,1,1,turn,.0005f,false,false,0,false,offset);
    }
    Save("sizing");
    foreach(float d in new[]{.0001f,.0005f,.001f,.002f,.0024f,.0025f,.0026f,.003f,.0035f,.004f,.0045f,.005f,.0051f,.007f,.01f,.02f}){
        Trace(-1,d,d,1,1,0,.0005f,false,false,0,false,0);
        Trace(0,3*d,d,1,1,0,.0005f,false,false,0,false,0);
        Trace(1,d,.08f,1,1,0,.0005f,false,false,0,false,0);
        Trace(1,d,d,1,1,0,.0005f,false,false,0,false,0);
    }
    Save("threshold");
    return new{count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
