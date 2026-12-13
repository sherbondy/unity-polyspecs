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
using UnityEngine.Tilemaps;
using System.Collections.Generic;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/contours-"+Guid.NewGuid().ToString("N"));
var temp=new List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.contours",includeAudio=false};
    var rng=new System.Random(923123);
    float Next(float low,float high)=>Mathf.Lerp(low,high,(float)rng.NextDouble());
    float[] P(Vector2 v)=>new[]{v.x,v.y};
    var trials=new List<Collider2D>();
    var probe=new GameObject("Contour checks").AddComponent<ContourProbe>();
    probe.transform.position=Vector3.up*12;
    var concave=new[]{new Vector2(-1,-1),new Vector2(1,-1),new Vector2(1,0),
        new Vector2(-.1f,0),new Vector2(-.1f,1),new Vector2(-1,1)};
    for(int i=0;i<15;i++){
        var g=new GameObject("Path "+i);g.layer=26;
        g.transform.position=new Vector3(i*9,0,0);
        g.transform.rotation=Quaternion.Euler(0,0,Next(-85,85));
        g.transform.localScale=new Vector3(Next(.55f,1.3f)*(i%2==1?-1:1),Next(.55f,1.3f),1);
        if(i%3==0){
            var p=g.AddComponent<PolygonCollider2D>();
            p.points=concave;p.offset=new Vector2(.075f,-.035f);
            if(!probe.outline)probe.outline=p;
            trials.Add(p);
        }else if(i%3==1){
            var edge=g.AddComponent<EdgeCollider2D>();
            edge.points=new[]{new Vector2(-.9f,.5f),new Vector2(.35f,-.45f),new Vector2(.9f,.4f)};
            if(!probe.edge)probe.edge=edge;
            trials.Add(edge);
        }else{
            g.AddComponent<Rigidbody2D>().bodyType=RigidbodyType2D.Static;
            var comp=g.AddComponent<CompositeCollider2D>();
            comp.geometryType=i%2==0?CompositeCollider2D.GeometryType.Polygons:CompositeCollider2D.GeometryType.Outlines;
            for(int j=0;j<2;j++){
                var box=g.AddComponent<BoxCollider2D>();
                box.offset=new Vector2(j*.46f,j*.51f);
                box.size=new Vector2(1.18f,1.3f);
                box.compositeOperation=Collider2D.CompositeOperation.Merge;
            }
            comp.GenerateGeometry();
            if(!probe.merged)probe.merged=comp;
            trials.Add(comp);
        }
    }
    var grid=new GameObject("Grid",typeof(Grid));
    grid.transform.position=new Vector3(15*9,0);
    var tiles=new GameObject("Path 15",typeof(Tilemap),typeof(TilemapCollider2D));
    tiles.layer=26;tiles.transform.SetParent(grid.transform,false);
    var tile=ScriptableObject.CreateInstance<Tile>();temp.Add(tile);tile.colliderType=Tile.ColliderType.Grid;
    for(int i=0;i<3;i++)for(int j=0;j<3;j++)if(i!=1||j!=1)tiles.GetComponent<Tilemap>().SetTile(new Vector3Int(i-1,j-1,0),tile);
    var collider=tiles.GetComponent<TilemapCollider2D>();collider.ProcessTilemapChanges();trials.Add(collider);
    Physics2D.SyncTransforms();
    var rows=new List<object>();
    for(int i=0;i<trials.Count;i++){
        var shape=trials[i];
        if(shape.shapeCount==0)throw new InvalidOperationException("Empty test collider "+shape.name);
        for(int j=0;j<36;j++){
            var center=(Vector2)shape.transform.position;
            var point=center+new Vector2(Next(-1.5f,1.5f),Next(-1.5f,1.5f));
            float angle=Next(-3.14f,3.14f);
            var dir=new Vector2(Mathf.Cos(angle),Mathf.Sin(angle));
            var origin=center-dir*3+Vector2.Perpendicular(dir)*Next(-1.4f,1.4f);
            var ray=Physics2D.Raycast(origin,dir,6,1<<26);
            var radius=Next(.025f,.43f);
            bool circle=Physics2D.OverlapCircle(point,radius,1<<26)==shape;
            var size=new Vector2(Next(.13f,.55f),Next(.08f,.62f));
            float spin=Next(-79,79);
            bool box=Physics2D.OverlapBox(point,size,spin,1<<26)==shape;
            rows.Add(new {i,point=P(point),near=P(shape.ClosestPoint(point)),inside=shape.OverlapPoint(point),
                radius,circle,size=P(size),spin,box,origin=P(origin),dir=P(dir),distance=ray?ray.distance:-1,normal=P(ray.normal)});
        }
    }
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    probe.Check();
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{rows,probe.passes}));
    File.WriteAllText("Builds/latest-contours.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in temp)UnityEngine.Object.DestroyImmediate(item);
}
