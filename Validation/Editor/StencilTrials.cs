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

var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/stencil-"+Guid.NewGuid().ToString("N"));
Texture2D mat=null;
Sprite mask=null,tile=null;
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.stencil",includeAudio=false};
    opts.displayAspect=1.5f;
    cam.orthographic=true;cam.orthographicSize=.6f;cam.aspect=opts.displayAspect;
    cam.clearFlags=CameraClearFlags.SolidColor;cam.backgroundColor=Color.black;cam.cullingMask=1<<30;
    mat=new Texture2D(96,96,TextureFormat.RGBA32,false){name="Mask",filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
    for(int y=0;y<96;y++)for(int x=0;x<96;x++){
        float radius=new Vector2(x-47.5f,y-47.5f).magnitude;
        mat.SetPixel(x,y,new Color(1,1,1,radius<20?.4f:radius<40?1:0));
    }
    mat.Apply();
    tile=Sprite.Create(Texture2D.whiteTexture,new Rect(0,0,Texture2D.whiteTexture.width,Texture2D.whiteTexture.height),
        Vector2.one*.5f,Texture2D.whiteTexture.width/.72f,0,SpriteMeshType.FullRect);
    tile.name="Solid";
    mask=Sprite.Create(mat,new Rect(0,0,96,96),Vector2.one*.5f,96/.72f,0,SpriteMeshType.FullRect);
    mask.name="Stencil";
    for(int i=0;i<2;i++){
        float x=i==0?-.42f:.42f;
        var group=new GameObject("Group "+i).AddComponent<UnityEngine.Rendering.SortingGroup>();
        group.transform.position=Vector3.right*x;
        var m=new GameObject("Mask "+i).AddComponent<SpriteMask>();
        m.transform.SetParent(group.transform,false);m.sprite=mask;m.alphaCutoff=.65f;
        m.isCustomRangeActive=true;m.frontSortingOrder=2;m.backSortingOrder=-2;
        var r=new GameObject("Color "+i).AddComponent<SpriteRenderer>();
        r.transform.SetParent(group.transform,false);r.sprite=tile;
        m.gameObject.layer=r.gameObject.layer=30;
        r.color=i==0?new Color(.08f,.9f,.55f):new Color(1,.36f,.04f);
        r.maskInteraction=i==0?SpriteMaskInteraction.VisibleInsideMask:SpriteMaskInteraction.VisibleOutsideMask;
    }
    opts.extension=Path.GetFullPath("../Validation/Interop/StencilTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var prev=RenderTexture.active;
    var rt=new RenderTexture(900,600,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var chart=new Texture2D(900,600,TextureFormat.RGBA32,false);
    try{
        UnityEngine.Rendering.SortingGroup.UpdateAllSortingGroups();
        cam.targetTexture=rt;cam.Render();cam.Render();
        RenderTexture.active=rt;chart.ReadPixels(new Rect(0,0,900,600),0,0);chart.Apply();
        var reference=new System.Collections.Generic.List<object>();
        foreach(int side in new[]{-1,1})
        foreach(int dx in new[]{-160,-108,-37,0,37,108,160})
        foreach(int dy in new[]{-158,-98,0,98,158}){
            int x=210*side+dx;
            var pixel=chart.GetPixel(450+x,300+dy);
            reference.Add(new{x=x/500.0,y=dy/500.0,channel=pixel.g>.55?1:pixel.r>.6?2:0});
        }
        File.WriteAllText(Path.Combine(dir,"reference.json"),JsonConvert.SerializeObject(reference));
    }finally{
        cam.targetTexture=null;RenderTexture.active=prev;rt.Release();
        UnityEngine.Object.DestroyImmediate(chart);UnityEngine.Object.DestroyImmediate(rt);
    }
    File.WriteAllText("Builds/latest-stencil.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(UnityEngine.Object item in new UnityEngine.Object[]{mask,tile,mat})
        if(item)UnityEngine.Object.DestroyImmediate(item);
}
