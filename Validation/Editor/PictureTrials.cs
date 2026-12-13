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
using UnityEngine.UI;
var previous=SceneManager.GetActiveScene();
var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(trial);
var dir=Path.GetFullPath("Builds/Tests/pictures-"+Guid.NewGuid().ToString("N"));
var keep=new List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.pictures",includeAudio=false};
    var parent=new GameObject("Pictures",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster));
    var canvas=parent.GetComponent<Canvas>();
    canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=cam;
    canvas.referencePixelsPerUnit=100;
    var board=parent.GetComponent<RectTransform>();
    board.sizeDelta=new Vector2(240,180);
    board.localScale=Vector3.one*.004f;
    var atlas=new Texture2D(64,32,TextureFormat.RGBA32,false){name="Programmatic atlas",wrapMode=TextureWrapMode.Clamp,filterMode=FilterMode.Point};
    keep.Add(atlas);
    for(int y=0;y<32;y++)for(int x=0;x<64;x++){
        var color=new Color(x<32?.1f:.95f,y/31f,(x%32)/31f,((x/4+y/4)%3)*.5f);
        atlas.SetPixel(x,y,color);
    }
    atlas.Apply();
    Sprite Shape(string name,int x,Vector4 border,float ppu){
        var s=Sprite.Create(atlas,new Rect(x,8,24,16),new Vector2(.3f,.7f),ppu,0,SpriteMeshType.FullRect,border);
        s.name=name;keep.Add(s);return s;
    }
    var badge=Shape("Badge",4,Vector4.zero,100);
    var trim=Shape("Trim",36,new Vector4(5,3,7,4),125);
    var panel=new GameObject("Profile",typeof(RectTransform),typeof(CanvasRenderer),typeof(Image)).GetComponent<Image>();
    var rt=panel.rectTransform;
    rt.SetParent(board,false);
    rt.pivot=new Vector2(.35f,.7f);
    panel.sprite=badge;
    Canvas.ForceUpdateCanvases();
    var populate=typeof(Image).GetMethod("OnPopulateMesh",BindingFlags.NonPublic|BindingFlags.Instance,null,new[]{typeof(VertexHelper)},null);
    var mesh=new Mesh();
    keep.Add(mesh);
    var samples=new List<object>();
    void Measure(int style,int size,int method=0,int origin=0,bool cw=true,float amount=1,bool center=true){
        panel.sprite=style==1||style==2?trim:badge;
        panel.type=(Image.Type)style;panel.fillMethod=(Image.FillMethod)method;
        panel.fillOrigin=origin;panel.fillClockwise=cw;panel.fillAmount=amount;
        panel.fillCenter=center;panel.preserveAspect=size==1;
        panel.pixelsPerUnitMultiplier=size==0?1f:1.4f;
        rt.sizeDelta=size==0?new Vector2(48,29):size==1?new Vector2(36,62):new Vector2(6,3);
        using var helper=new VertexHelper();
        populate.Invoke(panel,new object[]{helper});
        helper.FillMesh(mesh);
        var vertices=mesh.vertices;var indices=mesh.triangles;var uv=mesh.uv;
        var area=new double[5];
        for(int j=0;j<indices.Length;j+=3){
            int a=indices[j],b=indices[j+1],c=indices[j+2];
            var mass=Math.Abs(Vector3.Cross(vertices[b]-vertices[a],vertices[c]-vertices[a]).z)*.5;
            area[0]+=mass;
            area[1]+=mass*(vertices[a].x+vertices[b].x+vertices[c].x)/3;
            area[2]+=mass*(vertices[a].y+vertices[b].y+vertices[c].y)/3;
            area[3]+=mass*(uv[a].x+uv[b].x+uv[c].x)/3;
            area[4]+=mass*(uv[a].y+uv[b].y+uv[c].y)/3;
        }
        var coverage=new List<int>();
        var rect=rt.rect;
        for(int row=0;row<5;row++)for(int col=0;col<7;col++){
            var p=Rect.NormalizedToPoint(rect,new Vector2((col+.37f)/7f,(row+.43f)/5f));
            int sample=-1;
            for(int j=0;j<indices.Length;j+=3){
                int a=indices[j],b=indices[j+1],c=indices[j+2];
                Vector2 ab=vertices[b]-vertices[a],ac=vertices[c]-vertices[a],ap=p-(Vector2)vertices[a];
                float det=ab.x*ac.y-ab.y*ac.x;
                if(Math.Abs(det)<1e-6)continue;
                float k=(ap.x*ac.y-ap.y*ac.x)/det,h=(ab.x*ap.y-ab.y*ap.x)/det;
                if(k>=-.000001f&&h>=-.000001f&&k+h<=1.000001f){
                    var at=uv[a]*(1-k-h)+uv[b]*k+uv[c]*h;
                    sample=Mathf.RoundToInt(at.x*4095)+Mathf.RoundToInt(at.y*4095)*4096;
                    break;
                }
            }
            coverage.Add(sample);
        }
        samples.Add(new{style,size,method,origin,cw,amount,center,
            rect=new[]{rect.x,rect.y,rect.width,rect.height},
            area=area.Select(v=>Math.Round(v,6)).ToArray(),coverage});
    }
    for(int shape=0;shape<3;shape++){
        Measure(0,shape);
        foreach(bool center in new[]{false,true}){
            Measure(1,shape,center:center);Measure(2,shape,center:center);
        }
        for(int method=0;method<5;method++)for(int edge=0;edge<(method<2?2:4);edge++)
            foreach(bool clockwise in new[]{false,true})
                foreach(float fill in new[]{0f,.0004f,.011f,.121f,.25f,.388f,.5f,.72f,.875f,.98f,1f})
                    Measure(3,shape,method,edge,clockwise,fill);
    }
    var hits=new List<object>();
    // Let Unity do the camera conversion, border adjustment and bilinear
    // alpha sampling. The tests use the same local points with an XR ray
    // and with a fingertip. No graphics device is needed for the replays.
    foreach(int style in new[]{0,1,2,3})foreach(bool aspect in new[]{false,true})
    foreach(float threshold in new[]{.21f,.43f,.61f,.92f}){
        panel.sprite=style==1||style==2?trim:badge;
        panel.type=(Image.Type)style;panel.preserveAspect=aspect;
        panel.alphaHitTestMinimumThreshold=threshold;
        rt.sizeDelta=new Vector2(64,64);
        var mask=new System.Text.StringBuilder();
        for(int y=0;y<13;y++)for(int x=0;x<19;x++){
            var local=Rect.NormalizedToPoint(rt.rect,new Vector2((x+.31f)/19,(y+.47f)/13));
            var screen=cam.WorldToScreenPoint(rt.TransformPoint(local));
            mask.Append(panel.IsRaycastLocationValid(screen,cam)?'1':'0');
        }
        hits.Add(new{style,aspect,threshold,bits=mask.ToString()});
    }
    panel.alphaHitTestMinimumThreshold=0;panel.preserveAspect=false;
    panel.sprite=badge;panel.type=Image.Type.Filled;
    panel.fillMethod=Image.FillMethod.Radial360;panel.fillAmount=.68f;
    panel.fillOrigin=0;panel.fillClockwise=true;
    rt.sizeDelta=new Vector2(64,64);
    var frame=new GameObject("Border",typeof(RectTransform),typeof(CanvasRenderer),typeof(Image)).GetComponent<Image>();
    frame.rectTransform.SetParent(board,false);
    frame.rectTransform.anchoredPosition=new Vector2(-65,0);
    frame.rectTransform.sizeDelta=new Vector2(32,52);
    frame.type=Image.Type.Sliced;frame.sprite=trim;frame.fillCenter=false;
    var raw=new GameObject("Raw card",typeof(RectTransform),typeof(CanvasRenderer),typeof(RawImage)).GetComponent<RawImage>();
    raw.rectTransform.SetParent(board,false);
    raw.rectTransform.anchoredPosition=new Vector2(65,0);
    raw.rectTransform.sizeDelta=new Vector2(32,52);
    raw.texture=atlas;raw.uvRect=new Rect(.35f,.2f,.5f,.45f);
    var button=frame.gameObject.AddComponent<Button>();
    button.targetGraphic=frame;button.transition=Selectable.Transition.SpriteSwap;
    button.spriteState=new SpriteState{highlightedSprite=badge,pressedSprite=trim};
    var probe=parent.AddComponent<PictureProbe>();
    probe.panel=panel;probe.frame=frame;probe.raw=raw;probe.button=button;
    probe.badge=badge;probe.trim=trim;probe.trace=true;
    opts.extension=Path.GetFullPath("../Validation/Interop/PictureTrace.js");
    Canvas.ForceUpdateCanvases();
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var layers=Path.Combine(Path.GetDirectoryName(dir),"pictures-layers-"+Guid.NewGuid().ToString("N"));
    opts.packageId="dev.polyspecs.tests.pictureslayers";
    opts.linearTransparency=true;
    var second=LensBuild.Build(layers,opts);
    if(second.Failed)return new{layers,second.issues};

    // The same three presentations as the signed Lens. Capture only
    // virtual geometry on a detached test layer in the Mobile renderer.
    foreach(var g in trial.GetRootGameObjects())
        foreach(var t in g.GetComponentsInChildren<Transform>(true))t.gameObject.layer=30;
    const ulong testLayer=1UL<<47;
    EditorSceneManager.SetSceneCullingMask(trial,testLayer);
    cam.overrideSceneCullingMask=testLayer;cam.cullingMask=1<<30;
    cam.fieldOfView=2*Mathf.Atan(.18f)*Mathf.Rad2Deg;
    cam.aspect=4f/3;cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.035f,.06f,.105f,1);
    var oldRT=RenderTexture.active;
    var target=new RenderTexture(768,576,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var pixels=new Texture2D(768,576,TextureFormat.RGBA32,false);
    keep.Add(target);keep.Add(pixels);
    int quality=QualitySettings.GetQualityLevel();
    int mobile=Array.IndexOf(QualitySettings.names,"Mobile");
    try{
        if(mobile>=0)QualitySettings.SetQualityLevel(mobile);
        cam.targetTexture=target;
        void Snapshot(string name){
            Canvas.ForceUpdateCanvases();
            cam.Render();cam.Render();RenderTexture.active=target;
            pixels.ReadPixels(new Rect(0,0,768,576),0,0);pixels.Apply();
            File.WriteAllBytes(dir+"/"+name+"-unity.png",pixels.EncodeToPNG());
        }
        panel.fillClockwise=false;panel.fillAmount=.6f;panel.preserveAspect=true;
        frame.type=Image.Type.Tiled;frame.fillCenter=true;frame.pixelsPerUnitMultiplier=1.3f;
        raw.uvRect=new Rect(.3f,.6f,.5f,.25f);raw.SetNativeSize();
        Snapshot("sweep");
        panel.type=Image.Type.Simple;panel.useSpriteMesh=true;
        frame.type=Image.Type.Sliced;frame.fillCenter=false;frame.pixelsPerUnitMultiplier=.8f;
        raw.uvRect=new Rect(.2f,.1f,-.2f,.45f);raw.rectTransform.sizeDelta=new Vector2(42,45);
        Snapshot("slice");
        panel.type=Image.Type.Filled;panel.fillMethod=Image.FillMethod.Radial180;
        panel.fillOrigin=1;panel.fillAmount=.3f;panel.preserveAspect=false;panel.fillClockwise=true;
        panel.color=new Color(.8f,.45f,1,.8f);
        frame.overrideSprite=badge;frame.type=Image.Type.Simple;
        raw.uvRect=new Rect(0,0,1,1);
        Snapshot("tint");
    }finally{
        cam.targetTexture=null;RenderTexture.active=oldRT;target.Release();
        if(QualitySettings.GetQualityLevel()!=quality)QualitySettings.SetQualityLevel(quality);
    }
    File.WriteAllText("Builds/latest-pictures-layers.txt",layers);
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{samples,hits}));
    File.WriteAllText("Builds/latest-pictures.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in keep)if(item)UnityEngine.Object.DestroyImmediate(item);
}
