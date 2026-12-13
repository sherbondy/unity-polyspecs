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
using System.Collections.Generic;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/tiling-"+Guid.NewGuid().ToString("N"));
Texture2D tex=null;Sprite normal=null,border=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.tiling",includeAudio=false};
    tex=new Texture2D(10,10,TextureFormat.RGBA32,false){name="Tiled",filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
    for(int x=0;x<10;x++)for(int y=0;y<10;y++)tex.SetPixel(x,y,((x+y)%2==0)?Color.cyan:Color.blue);
    tex.Apply();
    var area=new Rect(0,0,10,10);
    normal=Sprite.Create(tex,area,new Vector2(.3f,.5f),10,0,SpriteMeshType.FullRect);
    normal.name="Tile";
    border=Sprite.Create(tex,area,new Vector2(.3f,.5f),10,0,SpriteMeshType.FullRect,new Vector4(2,2,3,3));
    border.name="Border";
    var strip=new GameObject("Ground").AddComponent<SpriteRenderer>();
    strip.sprite=normal;strip.drawMode=SpriteDrawMode.Tiled;strip.size=new Vector2(2.5f,1.5f);
    var box=strip.gameObject.AddComponent<BoxCollider2D>();
    box.autoTiling=true;box.offset=new Vector2(.2f,0);box.size=new Vector2(.8f,.7f);
    var probe=strip.gameObject.AddComponent<TilingProbe>();
    probe.strip=strip;probe.box=box;probe.border=border;probe.trace=true;
    Physics2D.SyncTransforms();
    opts.extension=Path.GetFullPath("../Validation/Interop/TilingTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{report.issues};
    probe.trace=false;
    typeof(TilingProbe).GetMethod("Start",BindingFlags.Instance|BindingFlags.NonPublic).Invoke(probe,null);
    var rows=new List<object>();
    foreach(var asset in new[]{normal,border})foreach(int mode in new[]{0,1,2})
        foreach(float width in new[]{.7f,1f,1.33f,1.85f,2.4f,3.5f}){
            strip.sprite=asset;
            strip.drawMode=mode==0?SpriteDrawMode.Sliced:SpriteDrawMode.Tiled;
            strip.tileMode=mode==2?SpriteTileMode.Adaptive:SpriteTileMode.Continuous;
            strip.size=new Vector2(width,1.5f);
            box.autoTiling=true;
            Physics2D.SyncTransforms();
            string hit="";
            for(int i=0;i<16;i++)for(int j=0;j<9;j++){
                Vector2 p=new Vector2(((i+.41f)/16-.3f)*width,((j+.47f)/9-.5f)*1.5f);
                hit+=box.OverlapPoint(p)?"1":"0";
            }
            var b=box.bounds;
            rows.Add(new{sprite=asset.name,mode,width,hit,box.shapeCount,bounds=new[]{b.min.x,b.min.y,b.max.x,b.max.y}});
        }
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{rows,probe.checks}));
    File.WriteAllText("Builds/latest-tiling.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(UnityEngine.Object item in new UnityEngine.Object[]{normal,border,tex})if(item)UnityEngine.Object.DestroyImmediate(item);
}
