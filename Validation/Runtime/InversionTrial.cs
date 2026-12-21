using System;
using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
using UnityEngine.Rendering.Universal;
#endif

// Install the original Fullscreen Invert Colors graph shipped with URP.
// Compare the resulting camera pixels at several material intensities.
public sealed class InversionTrial : HallTrial
{
    public Camera lens;
    public Material negative;
    public RenderTexture canvas;
    Texture2D readback;
    int wait;
    const int Edge=80;

#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var data=CreateRenderer(assets);
        const string path="Packages/com.unity.render-pipelines.universal/Shaders/FullscreenInvertColors.shadergraph";
        var shader=AssetDatabase.LoadAssetAtPath<Shader>(path);
        if(!shader)throw new InvalidOperationException("Install URP 17.7.");
        negative=new Material(shader);
        if(!negative.HasProperty("_Intensity"))throw new InvalidOperationException("Check the URP version.");
        negative.SetFloat("_Intensity",1);
        AssetDatabase.CreateAsset(negative,assets+"/Negative.mat");
        var pass=ScriptableObject.CreateInstance<FullScreenPassRendererFeature>();
        pass.name="Color negative";pass.passMaterial=negative;
        pass.injectionPoint=FullScreenPassRendererFeature.InjectionPoint.AfterRenderingPostProcessing;
        pass.passIndex=0;
        pass.fetchColorBuffer=true;
        data.rendererFeatures.Add(pass);
        AssetDatabase.AddObjectToAsset(pass,data);
        InstallRenderer(assets,camera,data);
        lens=camera;lens.name="Print";lens.enabled=false;
        camera.backgroundColor=Color.black;
        camera.clearFlags=CameraClearFlags.SolidColor;
        camera.allowHDR=false;
        camera.allowMSAA=false;
        canvas=new RenderTexture(Edge,Edge,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        canvas.filterMode=FilterMode.Point;
        AssetDatabase.CreateAsset(canvas,assets+"/Print.renderTexture");
        camera.targetTexture=canvas;
        camera.aspect=1;
        for(int i=1;i<8;i++)
            Patch(null,"Cell "+i,0,new Vector3(-3.5f+i,0,0),new Vector3(.95f,7,1),
                Paint(assets+"/Swatch"+i,new Color(i&1,(i>>1)&1,(i>>2)&1)));
    }
#endif
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++wait<6){lens.Render();return;}
            wait=0;
            if(!readback)readback=new Texture2D(Edge,Edge,TextureFormat.RGBA32,false,true);
            var previous=RenderTexture.active;
            RenderTexture.active=canvas;
            readback.ReadPixels(new Rect(0,0,Edge,Edge),0,0,false);
            RenderTexture.active=previous;
            for(int i=0;i<8;i++){
                var c=readback.GetPixel(5+i*10,40);
                Add(c);
                Check(c.a>.99f);
            }
            if(phase==0)negative.SetFloat("_Intensity",0);
            if(phase==1)negative.SetFloat("_Intensity",.25f);
            if(phase==2)negative.SetFloat("_Intensity",.75f);
            if(phase==3)negative.SetFloat("_Intensity",1);
            if(phase==4){Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
