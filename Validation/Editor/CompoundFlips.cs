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

var previous=SceneManager.GetActiveScene();
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var rows=new List<object>();
try{
    var parent=new GameObject("Body");
    var body=parent.AddComponent<Rigidbody2D>();
    body.bodyType=RigidbodyType2D.Static;
    var composite=parent.AddComponent<CompositeCollider2D>();
    composite.generationType=CompositeCollider2D.GenerationType.Manual;
    composite.geometryType=CompositeCollider2D.GeometryType.Polygons;
    composite.vertexDistance=.0005f;
    composite.offsetDistance=0;
    var first=parent.AddComponent<BoxCollider2D>();
    first.size=new Vector2(2,2);
    first.compositeOperation=Collider2D.CompositeOperation.Merge;
    first.compositeOrder=-1;
    var go=new GameObject("Second");
    go.transform.SetParent(parent.transform,false);
    var box=go.AddComponent<BoxCollider2D>();
    var circle=go.AddComponent<CircleCollider2D>();
    box.compositeOrder=circle.compositeOrder=1;
    int Sample(float x,float y,float angle,bool round,float scale){
        go.transform.localPosition=new Vector3(x,y,0);
        go.transform.localRotation=Quaternion.Euler(0,0,angle);
        circle.radius=scale;box.size=new Vector2(2*scale,1.5f*scale);
        circle.compositeOperation=round?Collider2D.CompositeOperation.Flip:Collider2D.CompositeOperation.None;
        box.compositeOperation=round?Collider2D.CompositeOperation.None:Collider2D.CompositeOperation.Flip;
        Physics2D.SyncTransforms();
        composite.GenerateGeometry();
        return composite.pathCount;
    }
    var offsets=new[]{-1.4f,-.91f,-.38f,-.03f,.001f,.15f,.41f,.68f,1.31f};
    foreach(float scale in new[]{.5f,.88f,1.11f,1.33f}){
        foreach(float angle in new[]{0,17.5f,45f,67f,-1}){
            // Each digit counts paths after a flip at the corresponding
            // (x,y) translation. The last case uses a circle.
            var counts=new List<string>();
            foreach(float y in offsets){
                var row=new System.Text.StringBuilder();
                foreach(float x in offsets){
                    int n=Sample(x,y,angle,angle<0,scale);
                    if(n<0||n>9)throw new Exception("Expect a single digit");
                    row.Append(n);
                }
                counts.Add(row.ToString());
            }
            rows.Add(new{scale,angle,counts});
        }
    }
    var dest=Path.GetFullPath("Builds/Captures/compound-outlines.json");
    Directory.CreateDirectory(Path.GetDirectoryName(dest));
    File.WriteAllText(dest,JsonConvert.SerializeObject(new{unity=Application.unityVersion,offsets,rows}));
    return new{count=rows.Count};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
}
