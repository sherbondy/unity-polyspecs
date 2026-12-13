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
var dir=Path.GetFullPath("Builds/Tests/lit-"+Guid.NewGuid().ToString("N"));
var keep=new System.Collections.Generic.List<UnityEngine.Object>();
try{
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.lit",includeAudio=false};
    var root=new GameObject("Material checks");
    var probe=root.AddComponent<LitProbe>();
    var key=new GameObject("Raking light").AddComponent<Light>();
    key.type=LightType.Directional;key.intensity=1.4f;
    key.transform.rotation=Quaternion.LookRotation(new Vector3(.62f,-.65f,.56f));
    var point=new GameObject("Point lamp").AddComponent<Light>();
    point.type=LightType.Point;point.enabled=false;point.range=.85f;point.intensity=.28f;
    point.color=new Color(.78f,.92f,1);
    point.transform.position=new Vector3(-.14f,.12f,-.48f);
    var spot=new GameObject("Spot lamp").AddComponent<Light>();
    spot.type=LightType.Spot;spot.enabled=false;spot.range=1.6f;spot.intensity=.86f;
    spot.spotAngle=59;spot.innerSpotAngle=24;spot.color=new Color(1,.87f,.7f);
    spot.transform.position=new Vector3(.24f,-.03f,-.71f);
    spot.transform.rotation=Quaternion.LookRotation(new Vector3(-.32f,.04f,1));
    var shader=Shader.Find("Universal Render Pipeline/Lit");
    Material Paint(string name,Color tint){
        var mat=new Material(shader){name=name,color=tint};
        keep.Add(mat);
        mat.SetFloat("_Smoothness",.18f);
        return mat;
    }
    Texture2D Image(string label,int width,Func<int,int,Color> sample,bool linear=true){
        var image=new Texture2D(width,width,TextureFormat.RGBA32,false,linear){name=label,
            wrapMode=TextureWrapMode.Clamp,filterMode=FilterMode.Point};
        keep.Add(image);
        image.SetPixels(Enumerable.Range(0,width*width).Select(i=>sample(i%width,i/width)).ToArray());
        image.Apply();
        return image;
    }
    MeshRenderer Card(string label,int x,int y,Material mat,bool derive=false,bool mirror=false){
        var o=GameObject.CreatePrimitive(PrimitiveType.Quad);
        o.name=label;
        UnityEngine.Object.DestroyImmediate(o.GetComponent<Collider>());
        o.transform.localPosition=new Vector3((x-1.5f)*.222f,(1-y)*.222f,0);
        o.transform.localScale=Vector3.one*.205f;
        if(derive||mirror){
            var filter=o.GetComponent<MeshFilter>();
            var mesh=UnityEngine.Object.Instantiate(filter.sharedMesh);
            mesh.name="Card "+label;
            keep.Add(mesh);filter.sharedMesh=mesh;
            if(mirror){
                mesh.uv=mesh.uv.Select(uv=>new Vector2(1-uv.x,uv.y)).ToArray();
                mesh.RecalculateTangents();
            }
            if(derive)mesh.tangents=null;
        }
        var renderer=o.GetComponent<MeshRenderer>();
        renderer.sharedMaterial=mat;
        return renderer;
    }
    var ocean=new Color(.24f,.62f,.84f,1);
    var plain=new Color(.73f,.76f,.77f,1);
    var normal=Image("Quadrants RG",8,(x,y)=>new Color(x<4?.22f:.78f,y<4?.22f:.78f,.81f,1));
    var packed=Image("Quadrants AG",8,(x,y)=>new Color(1,y<4?.22f:.78f,1,x<4?.22f:.78f));
    var finish=Image("Metal and gloss",12,(x,y)=>new Color(x/11f,1,0,y/11f));
    var cavity=Image("Occlusion in green",14,(x,y)=>new Color(1,x/13f,1,1));
    var glow=Image("Emission stripe",16,(x,y)=>Math.Abs(x+y-15)<3?Color.white:Color.black,false);
    var holes=Image("Checker cutout",6,(x,y)=>new Color(1,1,1,(x+y)%2),false);
    var rgba=Image("Gloss from base alpha",10,(x,y)=>new Color(.95f,.96f,1,x/9f),false);
    void Bump(Material surface,Texture2D map){
        surface.EnableKeyword("_NORMALMAP");surface.SetTexture("_BumpMap",map);
    }
    void Glow(Material surface,Color tint){
        surface.EnableKeyword("_EMISSION");surface.SetColor("_EmissionColor",tint);surface.SetTexture("_EmissionMap",glow);
    }
    void Occlude(Material surface){
        surface.EnableKeyword("_OCCLUSIONMAP");surface.SetTexture("_OcclusionMap",cavity);
    }
    var mixed=Paint("Shared finish",ocean);
    Bump(mixed,normal);Occlude(mixed);Glow(mixed,new Color(.84f,.32f,.14f));
    mixed.EnableKeyword("_METALLICSPECGLOSSMAP");mixed.SetTexture("_MetallicGlossMap",finish);
    probe.sample=Card("Material instance",0,0,mixed);
    probe.sibling=Card("Override block",1,0,mixed);
    var transparent=Paint("Tinted glass",new Color(.15f,.83f,.74f,.45f));
    transparent.SetFloat("_Surface",1);transparent.renderQueue=3000;
    transparent.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");transparent.SetOverrideTag("RenderType","Transparent");
    transparent.SetFloat("_SrcBlend",5);transparent.SetFloat("_DstBlend",10);transparent.SetFloat("_ZWrite",0);
    transparent.SetFloat("_SrcBlendAlpha",1);transparent.SetFloat("_DstBlendAlpha",10);
    probe.flat=Card("Transmission",2,0,transparent);
    var mask=Paint("Checker",ocean);
    mask.SetTexture("_BaseMap",holes);mask.SetFloat("_AlphaClip",1);mask.SetFloat("_Cutoff",.39f);
    mask.EnableKeyword("_ALPHATEST_ON");mask.renderQueue=2450;
    Card("Cutout",3,0,mask);
    var rg=Paint("RG normals",plain);Bump(rg,normal);
    var ag=Paint("AG normals",plain);Bump(ag,packed);
    Card("Red green",0,1,rg);Card("Alpha green",1,1,ag);
    var derived=Card("Derived tangent",2,1,rg,true);
    Card("Mirrored tangent",3,1,ag,false,true);
    var ao=Paint("Occlusion",plain);Occlude(ao);
    Card("Ambient",0,2,ao);
    var lit=Paint("Glow",new Color(.1f,.18f,.3f,1));Glow(lit,new Color(2,.65f,.2f));
    Card("Emissive",1,2,lit);
    var albedo=Paint("Gloss base",ocean);
    albedo.SetFloat("_Smoothness",.94f);
    albedo.SetFloat("_SmoothnessTextureChannel",1);albedo.EnableKeyword("_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A");
    albedo.SetTexture("_BaseMap",rgba);
    Card("Albedo gloss",2,2,albedo);
    var matte=Paint("No maps",ocean);
    Card("Unmapped",3,2,matte);
    probe.switcher=Card("Hot swap",0,0,matte);
    probe.switcher.transform.position=Vector3.back*4;
    var backdrop=new Material(Shader.Find("Universal Render Pipeline/Unlit")){name="Dark backplate",
        color=new Color(.035f,.06f,.105f,1)};
    keep.Add(backdrop);
    var plate=Card("Background",0,0,backdrop);
    plate.transform.localPosition=Vector3.forward*.04f;plate.transform.localScale=new Vector3(1.2f,.95f,1);
    opts.extension=Path.GetFullPath("../Validation/Interop/LitTrace.js");
    var report=LensBuild.Build(dir,opts);
    if(report.Failed)return new{dir,report.issues};
    var layerDir=Path.Combine(Path.GetDirectoryName(dir),"lit-layers-"+Guid.NewGuid().ToString("N"));
    opts.linearTransparency=true;
    opts.packageId="dev.polyspecs.tests.litlayers";
    var layers=LensBuild.Build(layerDir,opts);
    if(layers.Failed)return new{layerDir,layers.issues};
    File.WriteAllText(dir+"/reference.json",JsonConvert.SerializeObject(new{checks=7,variants=8,types=5,gloss=.83f,overrideGloss=.35f}));
    // Use the same local frame and lens as the isolated Simulator capture.
    // Keep the shared-material assertion in the gameplay tests and set the
    // final values explicitly to avoid accessing Renderer.material in edit mode.
    var copy=new Material(mixed);
    keep.Add(copy);
    probe.sample.sharedMaterial=copy;
    copy.SetFloat("_BumpScale",.65f);copy.SetFloat("_Smoothness",.83f);
    copy.SetFloat("_OcclusionStrength",.55f);
    var block=new MaterialPropertyBlock();
    block.SetColor("_EmissionColor",new Color(.25f,.5f,.75f,1));
    block.SetFloat("_BumpScale",1.25f);block.SetFloat("_Smoothness",.35f);
    probe.sibling.SetPropertyBlock(block);
    // Compare the exporter fallback with Unity's own recalculation on
    // that same UV island. The signed build had no tangent data on input.
    derived.GetComponent<MeshFilter>().sharedMesh.RecalculateTangents();
    foreach(var g in trial.GetRootGameObjects())g.layer=30;
    // Directional lights from other loaded Editor scenes can illuminate
    // the patches even on a dedicated layer. Isolate the entire scene.
    const ulong chartScene=1UL<<47;
    EditorSceneManager.SetSceneCullingMask(trial,chartScene);
    cam.overrideSceneCullingMask=chartScene;
    cam.cullingMask=1<<30;
    foreach(var light in new[]{key,point,spot})light.cullingMask=cam.cullingMask;
    cam.fieldOfView=2*Mathf.Atan(.18f)*Mathf.Rad2Deg;cam.aspect=4f/3;
    cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.035f,.06f,.105f,1);
    const int w=768,h=576;
    var oldRT=RenderTexture.active;
    var target=new RenderTexture(w,h,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
    var pixels=new Texture2D(w,h,TextureFormat.RGBA32,false);
    keep.Add(target);keep.Add(pixels);
    int quality=QualitySettings.GetQualityLevel();
    int mobile=Array.IndexOf(QualitySettings.names,"Mobile");
    try{
        if(mobile>=0)QualitySettings.SetQualityLevel(mobile);
        cam.targetTexture=target;
        foreach(var lamp in new[]{key,point,spot}){
            key.enabled=lamp==key;point.enabled=lamp==point;spot.enabled=lamp==spot;
            cam.Render();cam.Render();RenderTexture.active=target;
            pixels.ReadPixels(new Rect(0,0,w,h),0,0);pixels.Apply();
            File.WriteAllBytes(dir+"/"+lamp.type.ToString().ToLowerInvariant()+"-unity.png",pixels.EncodeToPNG());
        }
    }finally{
        cam.targetTexture=null;RenderTexture.active=oldRT;target.Release();
        if(QualitySettings.GetQualityLevel()!=quality)QualitySettings.SetQualityLevel(quality);
    }
    File.WriteAllText("Builds/latest-lit-layers.txt",layerDir);
    File.WriteAllText("Builds/latest-lit.txt",dir);
    return new{dir,report.Failed,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(trial,true);
    foreach(var item in keep)if(item)UnityEngine.Object.DestroyImmediate(item);
}
