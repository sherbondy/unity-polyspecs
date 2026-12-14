using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using PolySpecs.Editor;
using PolySpecs.Lab;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using UnityEngine.XR.Interaction.Toolkit;
using Object=UnityEngine.Object;

var old=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||old.isDirty)
    throw new InvalidOperationException("Use a clean private SampleLab scene.");
var previous=Selection.activeObject;
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/MenuTrial-"+Guid.NewGuid().ToString("N"));
try{
    var eye=new GameObject("Eye").AddComponent<Camera>();
    eye.tag="MainCamera";eye.transform.position=Vector3.back*1.6f;
    var rig=new GameObject("Two hands");
    var manager=rig.AddComponent<XRInteractionManager>();
    var hands=rig.AddComponent<PolyHands>();
    var ray=new GameObject("Left Ray").AddComponent<SpecsInteractor>();
    ray.transform.SetParent(rig.transform,false);
    ray.source=PolySpecs.SpatialSource.Left;ray.targeting=TargetMode.RayOnly;ray.interactionManager=manager;
    var poke=XrSetup.AddPoke(hands,PolySpecs.SpatialSource.Right);
    poke.pokeDepth=.1f;poke.pokeHoverRadius=.102f;poke.clickUIOnDown=false;

    var root=new GameObject("Menu",typeof(RectTransform),typeof(Canvas));
    var canvas=root.GetComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;
    canvas.worldCamera=eye;
    var rt=root.GetComponent<RectTransform>();
    rt.sizeDelta=new Vector2(400,220);
    rt.localScale=.003f*Vector3.one;
    RectTransform Node(string title,Transform parent,float x,float y,float w,float h){
        var t=(RectTransform)new GameObject(title,typeof(RectTransform)).transform;
        t.SetParent(parent,false);
        t.sizeDelta=new Vector2(w,h);t.anchoredPosition=new Vector2(x,y);
        return t;
    }
    var trigger=root.AddComponent<MenuDriver>();
    trigger.menu=root.AddComponent<MenuSelectionHandler>();
    trigger.input=root.AddComponent<InputReader>();
    typeof(MenuSelectionHandler).GetField("_inputReader",BindingFlags.NonPublic|BindingFlags.Instance).SetValue(trigger.menu,trigger.input);
    var surface=Node("Backdrop",rt,0,0,320,134).gameObject;
    surface.AddComponent<Image>().color=new Color(.032f,.075f,.151f,.9f);
    trigger.background=surface.AddComponent<MultiInputSelectableElement>();
    root.AddComponent<GraphicRaycaster>();
    var font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
    MultiInputButton Add(string name,float x,Color tint){
        var point=Node(name,root.transform,x,0,122,64);
        var graphic=point.gameObject.AddComponent<Image>();
        graphic.color=tint;
        var btn=point.gameObject.AddComponent<MultiInputButton>();
        btn.targetGraphic=graphic;
        var label=Node(name+" label",point,0,0,122,64).gameObject.AddComponent<Text>();
        label.raycastTarget=false;label.font=font;label.alignment=TextAnchor.MiddleCenter;
        label.fontSize=17;label.color=new Color(.04f,.055f,.12f);label.text=name;
        return btn;
    }
    trigger.first=Add("Loop",-71,new Color(.21f,.96f,.77f));
    trigger.first.gameObject.AddComponent<CanvasGroup>();
    trigger.second=Add("Step",71,new Color(1f,.79f,.15f));
    var frame=Node("Outline",rt,0,0,304,116).gameObject.AddComponent<UIFrame>();
    trigger.frame=frame;
    frame.raycastTarget=false;
    frame.width=4;frame.offset=2;
    frame.color=new Color32(92,163,255,224);
    XrSetup.PrepareCanvas(canvas);
    object Observe(){
        var mesh=new Mesh();
        try{
            using var vh=new VertexHelper();
            typeof(UIFrame).GetMethod("OnPopulateMesh",BindingFlags.NonPublic|BindingFlags.Instance,
                null,new[]{typeof(VertexHelper)},null).Invoke(frame,new object[]{vh});
            vh.FillMesh(mesh);
            if(mesh.vertexCount!=16||mesh.triangles.Length!=24)throw new Exception("Unexpected Unity geometry.");
            return new{positions=mesh.vertices.Select(p=>new[]{p.x,p.y,p.z}).ToArray(),indices=mesh.triangles,
                colors=mesh.colors32.Select(c=>new int[]{c.r,c.g,c.b,c.a}).ToArray()};
        }finally{Object.DestroyImmediate(mesh);}
    }
    var initial=Observe();
    frame.width=7;frame.offset=3;
    frame.rectTransform.sizeDelta=new Vector2(318,132);
    var final=Observe();
    frame.width=4;frame.offset=2;
    frame.rectTransform.sizeDelta=new Vector2(304,116);
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.lab.menu",includeAudio=false};
    var task=File.Exists("Builds/menu-task.txt")?File.ReadAllText("Builds/menu-task.txt").Trim():"analyze";
    if(task=="build"){
        var json=JsonConvert.SerializeObject(new{initial,final});
        var trace=Path.GetFullPath("Builds/menu-trace.js");
        File.WriteAllText(trace,"const menuReference="+json+";\n"+File.ReadAllText("Inputs/MenuTrace.js"));
        options.extension=trace;
        var r=LensBuild.Build(dir,options);
        if(!r.accepted||!r.signatureVerified)return new{r.Failed,r.issues};
        File.WriteAllText(dir+"/reference.json",json);
        File.WriteAllText("Builds/latest-menu.txt",dir);
        return new{dir,r.methods,r.packageBytes,r.issues};
    }
    var check=LensBuild.Analyze(options);
    return new{check.Failed,check.methods,issues=check.issues.GroupBy(i=>i.message).Select(g=>new{g.First().code,message=g.Key}).Take(15).ToArray()};
}finally{
    Selection.activeObject=previous;
    SceneManager.SetActiveScene(old);EditorSceneManager.CloseScene(scene,true);
}
