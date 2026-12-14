using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using Newtonsoft.Json;
using Object=UnityEngine.Object;

// Add features to the live, in-memory renderer for this synchronous trial.
// The compatibility trial switches the in-memory pipeline mode only in
// SampleLab and restores it on exit. Do not save settings during this trial.
var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||SceneManager.sceneCount!=1)
    throw new InvalidOperationException("Use a clean saved scene in SampleLab.");
var selection=File.ReadAllText("Inputs/filters.txt").Trim().Split(' ');
var id=selection[0];
if(!System.Text.RegularExpressions.Regex.IsMatch(id,"^[a-z]+$"))throw new Exception("Invalid label");
var dir=Path.GetFullPath("Builds/Filters-"+Guid.NewGuid().ToString("N"));
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var prior=RenderTexture.active;
var oldCopy=Shader.GetGlobalTexture("_CopyColorTexture");
var resources=new List<Object>();
List<ScriptableRendererFeature> list=null;
var injected=new List<ScriptableRendererFeature>();
var result=new List<string>();
var mode=GraphicsSettings.GetRenderPipelineSettings<RenderGraphSettings>();
var restore=mode.enableRenderCompatibilityMode;
var tex=new Texture2D(96,64,TextureFormat.RGBA32,false);
var faults=new List<string>();
void CheckRender(string message,string stack,LogType kind){
    if(kind==LogType.Error||kind==LogType.Exception||kind==LogType.Assert)faults.Add(message);
}
Application.logMessageReceived+=CheckRender;
var screen=new RenderTexture(96,64,24,RenderTextureFormat.ARGB32){name="Slide",antiAliasing=1};
try{
    bool classic=id.StartsWith("classic",StringComparison.Ordinal);
    if(restore!=classic)mode.enableRenderCompatibilityMode=classic;
    var camera=new GameObject("Scope").AddComponent<Camera>();
    camera.tag="MainCamera";camera.transform.position=Vector3.back*3;
    camera.clearFlags=CameraClearFlags.SolidColor;
    camera.backgroundColor=Color.blue;
    camera.targetTexture=screen;
    camera.allowHDR=false;camera.allowMSAA=false;
    camera.orthographic=true;camera.orthographicSize=1;camera.aspect=1.5f;
    camera.cullingMask=(1<<21)|(1<<22);
    camera.gameObject.AddComponent<PolySpecs.PolyVolume>();
    camera.GetUniversalAdditionalCameraData();
    // Warm up the SRP before inspecting the renderer. Unity may reconstruct it
    // when the first render initializes pipeline assets after a domain reload.
    camera.Render();
    var renderer=camera.GetUniversalAdditionalCameraData().scriptableRenderer;
    const BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic;
    list=(List<ScriptableRendererFeature>)typeof(ScriptableRenderer).GetProperty("rendererFeatures",flags).GetValue(renderer);
    bool grid=id.StartsWith("palette",StringComparison.Ordinal)||id=="classicgrade"||id=="classicdial";
    // Rows run from the bottom up, like Texture2D.GetPixel. Use margins so
    // the check measures channel math independently of silhouette coverage.
    var chips=new[]{
        0x101825,0x333F50,0x586A7F,0x99A9B7,0xCED8E1,0xFBF8EF,
        0x391342,0x70335E,0xBC4369,0xF67169,0xFF998A,0xFFE4CE,
        0x4C1A17,0xAB4624,0xDF7831,0xFFB941,0xFFE563,0xFCFAC5,
        0x051E44,0x114F90,0x307CCB,0x1DA4A3,0x62DAB9,0xBCF7E0
    };
    var samples=grid?Enumerable.Range(0,chips.Length).Select(i=>new Vector2Int(i%6*16+8,i/6*16+8)):
        new[]{12,24,48,72,84}.Select(x=>new Vector2Int(x,32));
    for(int i=0;i<(grid?chips.Length:2);i++){
        var box=GameObject.CreatePrimitive(PrimitiveType.Cube);
        box.layer=21+i%2;
        Color swatch;
        if(grid){
            int rgb24=chips[i];
            swatch=new Color32((byte)(rgb24>>16),(byte)(rgb24>>8),(byte)rgb24,255);
            box.name="Chip "+i;
            box.transform.position=new Vector3(i%6*.5f-1.25f,i/6*.5f-.75f,0);
            box.transform.localScale=new Vector3(.45f,.45f,.15f);
        }else{
            box.name=i==0?"Scarlet":"Lemon";
            swatch=i==0?Color.red:Color.yellow;
            box.transform.position=new Vector3(i==0?-.75f:.75f,0,0);
            box.transform.localScale=new Vector3(.65f,.65f,.25f);
        }
        var mat=new Material(Shader.Find("Universal Render Pipeline/Unlit")){color=swatch};
        resources.Add(mat);box.GetComponent<MeshRenderer>().sharedMaterial=mat;
    }
    Material TestMaterial(){
        if(!grid&&id!="green"&&id!="spectrum"&&id!="nonlinear"&&id!="repeat")return Blitter.GetBlitMaterial(TextureDimension.Tex2D);
        var shader=Shader.Find((id=="green"||id=="palettegreen")?"BlitWithMaterial":"PolySpecs Checks/HarborGrade");
        if(!shader)throw new InvalidOperationException("Install the Universal Blit with Material sample shader.");
        var material=new Material(shader);
        if(id=="nonlinear")material.SetFloat("_Curve",1);
        resources.Add(material);
        return material;
    }
    foreach(var name in selection.Skip(1)){
        var type=AppDomain.CurrentDomain.GetAssemblies().Select(a=>a.GetType(name))
            .Single(t=>t!=null&&typeof(ScriptableRendererFeature).IsAssignableFrom(t));
        var feature=(ScriptableRendererFeature)ScriptableObject.CreateInstance(type);
        feature.name=name;
        if(name=="RendererListRenderFeature"||name=="CullingRenderPassRendererFeature")
            type.GetField("m_LayerMask").SetValue(feature,(LayerMask)(1<<(name=="RendererListRenderFeature"?21:22)));
        if(name=="BlitRendererFeature"||name=="TextureRefRendererFeature"){
            var material=TestMaterial();
            if(name=="BlitRendererFeature")
                type.GetField("m_Materials",flags).SetValue(feature,new List<Material>{material,material});
            else type.GetField("displayMaterials").SetValue(feature,new[]{material,material});
        }
        if(name=="BlitToRTHandleRendererFeature"&&classic)
            type.GetField("blitMaterial").SetValue(feature,TestMaterial());
        if(name=="BlitAndSwapColorRendererFeature"||name=="HarborGradeFeature")
            type.GetField("material").SetValue(feature,TestMaterial());
        if(name=="OutputTextureRendererFeature"){
            type.GetField("m_Material",flags).SetValue(feature,Blitter.GetBlitMaterial(TextureDimension.Tex2D));
            type.GetField("m_TextureName",flags).SetValue(feature,"_BlitTexture");
        }
        feature.Create();injected.Add(feature);list.Add(feature);
    }
    var rgb=new List<int[]>();
    string Sample(RenderTexture src){
        RenderTexture.active=src;
        tex.ReadPixels(new Rect(0,0,96,64),0,0);tex.Apply();
        var row=new List<int>();
        string line="";
        foreach(var p in samples){
            Color32 c=tex.GetPixel(p.x,p.y);
            row.Add(c.r);row.Add(c.g);row.Add(c.b);
            line+=c.r>178?(c.g>178?"Y":"R"):c.g>178?"G":c.b>178?"B":".";
        }
        rgb.Add(row.ToArray());
        return line;
    }
    var callbacks=new List<int[]>();
    var survey=injected.OfType<SurveyFeature>().FirstOrDefault();
    GradeDial dial=null;
    if(id=="palettedial"||id=="classicdial"){
        dial=camera.gameObject.AddComponent<GradeDial>();
        dial.grade=injected.OfType<HarborGradeFeature>().Single().material;
    }
    bool copyColor=injected.Any(v=>v.GetType().Name=="BlitToRTHandleRendererFeature");
    var initialMask=camera.cullingMask;
    if(id!="compile"){
        for(int i=0;i<3;i++){
            if(id=="targetsweep"||id=="classicsweep")camera.cullingMask=i==0?initialMask:1<<(20+i);
            if(id=="palettebypass")injected.First().SetActive(i!=1);
            if(dial)dial.Apply(i);
            if(survey)survey.log.Clear();
            camera.Render();
            if(survey)callbacks.Add(survey.log.ToArray());
            result.Add(Sample(screen));
            if(copyColor){
                var copy=Shader.GetGlobalTexture("_CopyColorTexture") as RenderTexture;
                if(!copy||!copy.IsCreated())throw new InvalidOperationException("No color copy");
                result.Add(Sample(copy));
            }
        }
    }
    if(dial)dial.grade.SetFloat("_Strength",.62f);
    camera.cullingMask=initialMask;
    if(faults.Count!=0)throw new InvalidOperationException("Unity render failed "+faults[0]);
    if(!object.ReferenceEquals(renderer,camera.GetUniversalAdditionalCameraData().scriptableRenderer))
        throw new InvalidOperationException("The renderer was recreated during this comparison.");
    var json=JsonConvert.SerializeObject(new{result,callbacks,rgb,id,grid,copyColor});
    if(survey)survey.log.Clear();
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests."+id,includeAudio=false};
    if(File.Exists("Inputs/FilterTrace.js")&&id!="compile"){
        var file=Path.GetFullPath("Builds/"+id+"-trace.js");
        File.WriteAllText(file,"const filterReference="+json+";\n"+File.ReadAllText("Inputs/FilterTrace.js"));
        options.extension=file;
    }
    var report=LensBuild.Build(dir,options);
    if(!report.accepted||!report.signatureVerified)return new{dir,result,features=report.rendererFeatures,report.Failed,report.issues};
    File.WriteAllText(dir+"/reference.json",json);
    File.WriteAllText("Builds/latest-"+id+".txt",dir);
    return new{dir,result,features=report.rendererFeatures,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    Application.logMessageReceived-=CheckRender;
    RenderTexture.active=prior;
    foreach(var f in injected)list.Remove(f);
    foreach(var f in injected){f.Dispose();Object.DestroyImmediate(f);}
    if(mode.enableRenderCompatibilityMode!=restore)mode.enableRenderCompatibilityMode=restore;
    Shader.SetGlobalTexture("_CopyColorTexture",oldCopy);
    SceneManager.SetActiveScene(previous);EditorSceneManager.CloseScene(scene,true);
    foreach(var o in resources)Object.DestroyImmediate(o);
    Object.DestroyImmediate(tex);Object.DestroyImmediate(screen);
}
