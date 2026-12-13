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
using UnityEngine.UI;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/layout-"+Guid.NewGuid().ToString("N"));
var asset="Assets/Keys-"+Guid.NewGuid().ToString("N")+".prefab";
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.layout",includeAudio=false};
    RectTransform Box(string name,Transform parent,float w,float h,float x=0,float y=0)
    {
        var r=(RectTransform)new GameObject(name,typeof(RectTransform)).transform;
        r.SetParent(parent,false);r.sizeDelta=new Vector2(w,h);r.anchoredPosition=new Vector2(x,y);
        return r;
    }
    LayoutElement Tile(Transform parent,string name,float w,float h,Color ink)
    {
        var rect=Box(name,parent,w,h);
        rect.gameObject.AddComponent<Image>().color=ink;
        var l=rect.gameObject.AddComponent<LayoutElement>();
        l.minWidth=15;l.preferredWidth=w;l.preferredHeight=h;l.minHeight=10;
        return l;
    }
    Color mint=new Color(.25f,.88f,.67f),blue=new Color(.08f,.32f,.95f),gold=new Color(1,.67f,.05f);
    var original=Box("Key row",null,82,34);
    var bar=original.gameObject.AddComponent<HorizontalLayoutGroup>();
    bar.childControlWidth=bar.childControlHeight=true;
    bar.spacing=4;bar.padding=new RectOffset(1,1,2,2);
    Tile(original,"A",31,23,mint);Tile(original,"B",29,25,blue);
    var prefab=PrefabUtility.SaveAsPrefabAsset(original.gameObject,asset).GetComponent<RectTransform>();
    UnityEngine.Object.DestroyImmediate(original.gameObject);
    var board=Box("Board",null,410,320);
    board.gameObject.AddComponent<Canvas>().renderMode=RenderMode.WorldSpace;
    board.localScale=Vector3.one*.003f;
    var p=board.gameObject.AddComponent<LayoutProbe>();
    p.template=prefab;p.board=board;
    p.strip=Box("Strip",board,374,56,0,112);
    p.row=p.strip.gameObject.AddComponent<HorizontalLayoutGroup>();
    p.row.padding=new RectOffset(9,7,2,1);p.row.spacing=8;
    p.row.childControlWidth=p.row.childControlHeight=true;
    p.row.childForceExpandWidth=false;p.row.childForceExpandHeight=false;
    p.row.childAlignment=TextAnchor.MiddleCenter;
    p.left=Tile(p.strip,"West",60,32,blue);
    p.center=Tile(p.strip,"North",71,24,gold);
    p.right=Tile(p.strip,"East",55,37,mint);
    p.center.flexibleWidth=1;
    p.inner=Box("Container",board,365,165,0,-40);
    p.inner.gameObject.AddComponent<Image>().color=new Color(.04f,.06f,.12f,.7f);
    var stack=Box("Stack",p.inner,134,120,-80,0);
    p.stack=stack.gameObject.AddComponent<VerticalLayoutGroup>();
    p.stack.childControlWidth=false;p.stack.childForceExpandWidth=true;
    p.stack.childControlHeight=true;p.stack.spacing=5;
    p.stack.childAlignment=TextAnchor.MiddleCenter;
    p.stack.padding=new RectOffset(4,4,5,5);
    var fit=stack.gameObject.AddComponent<ContentSizeFitter>();
    fit.verticalFit=ContentSizeFitter.FitMode.PreferredSize;
    for(int i=0;i<3;i++)Tile(stack,"Row "+i,72-i*12,20+i*5,blue);
    p.flex=Box("Stretch",p.inner,0,0);
    p.flex.anchorMin=new Vector2(.5f,.14f);p.flex.anchorMax=new Vector2(.98f,.86f);
    p.flex.offsetMin=new Vector2(2,5);p.flex.offsetMax=new Vector2(-3,-4);
    p.grid=p.flex.gameObject.AddComponent<GridLayoutGroup>();
    p.grid.spacing=new Vector2(6,5);p.grid.cellSize=new Vector2(24,22);
    p.grid.childAlignment=TextAnchor.MiddleCenter;p.grid.padding=new RectOffset(5,6,4,7);
    p.grid.constraint=GridLayoutGroup.Constraint.FixedColumnCount;p.grid.constraintCount=4;
    for(int i=0;i<8;i++)Tile(p.flex,"Key "+i,12,11,i==0?gold:mint);
    p.portrait=Box("Portrait",Box("Area",board,86,38,0,-141),40,20);
    p.portrait.gameObject.AddComponent<Image>().color=gold;
    p.aspect=p.portrait.gameObject.AddComponent<AspectRatioFitter>();
    p.aspect.aspectMode=AspectRatioFitter.AspectMode.WidthControlsHeight;
    p.aspect.aspectRatio=2;
    var button=Box("Advance",board,1,1);
    UnityEditor.Events.UnityEventTools.AddPersistentListener(button.gameObject.AddComponent<Button>().onClick,p.Change);
    p.Measure();
    opts.extension=Path.GetFullPath("../Validation/Interop/LayoutTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    float[] XY(Vector2 v)=>new[]{v.x,v.y};
    float[] XYZ(Vector3 v)=>new[]{v.x,v.y,v.z};
    var reference=new System.Collections.Generic.List<object>();
    for(int frame=0;frame<=5;frame++){
        if(frame>0)p.Change();
        reference.Add(new{p.phase,p.total,p.shown,p.parents,p.preferred,corners=p.corners.Select(XYZ).ToArray(),
            rects=board.GetComponentsInChildren<RectTransform>(true).Select(t=>new{
                t.name,position=XYZ(t.localPosition),size=XY(t.rect.size),delta=XY(t.sizeDelta),anchor=XY(t.anchoredPosition),
                min=XY(t.anchorMin),max=XY(t.anchorMax),pivot=XY(t.pivot)
            }).ToArray()});
    }
    File.WriteAllText(Path.Combine(dir,"reference.json"),JsonConvert.SerializeObject(reference));
    File.WriteAllText("Builds/latest-layout.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    if(File.Exists(asset))AssetDatabase.DeleteAsset(asset);
}
