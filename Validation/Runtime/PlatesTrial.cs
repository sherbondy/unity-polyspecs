using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

// Camera callbacks record a simple two-image compositor. ReadPixels runs
// after rendering so the comparison checks output as well as API state.
public sealed class PlatesTrial : HallTrial
{
    public Camera sensor;
    RenderTexture raw,dest,cover;
    RTHandle source,copy;
    Texture2D sheet;
    ProfilingSampler sampler;
    bool listening,rendering;
    int begins,ends,contexts,closes,frame;
    Vector4 marker;
    Color left,right;
    const string Stamp="_MapStamp";
    const string Tint="_MapTint";

#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        sensor=new GameObject("Map").AddComponent<Camera>();
        sensor.enabled=false;
        sensor.orthographic=true;sensor.orthographicSize=2;
        sensor.backgroundColor=Color.blue;sensor.clearFlags=CameraClearFlags.SolidColor;
        sensor.transform.position=new Vector3(0,0,-5);
    }
#endif
    static RenderTexture Surface(int depth){
        var target=new RenderTexture(24,16,depth,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        target.filterMode=FilterMode.Point;
        target.Create();
        return target;
    }
    void Open(){
        raw=Surface(0);dest=Surface(0);cover=Surface(24);
        sensor.targetTexture=cover;
        source=RTHandles.Alloc(raw);copy=RTHandles.Alloc(dest);
        sheet=new Texture2D(raw.width,raw.height,TextureFormat.RGBA32,false,true);
        sampler=new ProfilingSampler("Map colors");
        Check(sampler.name=="Map colors");
        Check(source.rt==raw&&copy.rt==dest&&!source.useScaling);
        RenderTargetIdentifier target=source;
        Check(target==new RenderTargetIdentifier(raw));
        var tag=new ShaderTagId("UniversalForward");
        Check(tag.name=="UniversalForward"&&tag==new ShaderTagId("UniversalForward"));
        Add(raw.width);Add(raw.height);Add(source.GetScaledSize().x);Add(source.GetScaledSize().y);
        Add(GraphicsSettings.useScriptableRenderPipelineBatching);
        RenderPipelineManager.beginContextRendering+=StartFrame;
        RenderPipelineManager.endContextRendering+=EndFrame;
        RenderPipelineManager.beginCameraRendering+=StartView;
        RenderPipelineManager.endCameraRendering+=FinishView;
        listening=true;
    }
    void StartFrame(ScriptableRenderContext c,List<Camera> cameras){
        if(rendering&&cameras.Contains(sensor))contexts++;
    }
    void EndFrame(ScriptableRenderContext c,List<Camera> cameras){
        if(rendering&&cameras.Contains(sensor))closes++;
    }
    void StartView(ScriptableRenderContext context,Camera camera){
        if(!rendering||camera!=sensor)return;
        begins++;
        var cmd=CommandBufferPool.Get("Begin map");
        try{
            Check(cmd.name=="Begin map");
            cmd.SetGlobalVector(Stamp,marker);
            cmd.SetGlobalColor(Tint,left);
            context.ExecuteCommandBuffer(cmd);
        }finally{CommandBufferPool.Release(cmd);}
    }
    void FinishView(ScriptableRenderContext context,Camera camera){
        if(!rendering||camera!=sensor)return;
        ends++;
        int buffer=Shader.PropertyToID("_MapIntermediate");
        var cmd=CommandBufferPool.Get();
        try{
            cmd.name="Copy map";
            using(new ProfilingScope(cmd,sampler)){
                CoreUtils.SetRenderTarget(cmd,source,ClearFlag.Color,left);
                cmd.GetTemporaryRT(buffer,raw.width,raw.height,0,FilterMode.Point,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
                cmd.Blit((RenderTargetIdentifier)source,buffer);
                cmd.SetRenderTarget((RenderTargetIdentifier)source);
                cmd.ClearRenderTarget(false,true,right);
                cmd.Blit(buffer,(RenderTargetIdentifier)copy);
                cmd.ReleaseTemporaryRT(buffer);
            }
            context.ExecuteCommandBuffer(cmd);
            context.Submit();
        }finally{CommandBufferPool.Release(cmd);}
    }
    void Swatch(RenderTexture rt,Color expected){
        var saved=RenderTexture.active;
        try{
            RenderTexture.active=rt;
            sheet.ReadPixels(new Rect(0,0,rt.width,rt.height),0,0,false);
            sheet.Apply(false);
            for(int y=0;y<rt.height;y+=5)for(int x=0;x<rt.width;x+=5){
                var c=sheet.GetPixel(x,y);
                Add(c);Check(Math.Abs(c.r-expected.r)+Math.Abs(c.g-expected.g)+Math.Abs(c.b-expected.b)<.01f);
            }
        }finally{RenderTexture.active=saved;}
    }
    void Capture(){
        int n=frame%3;
        left=n==0?Color.green:n==1?Color.red:Color.blue;
        right=n==0?Color.magenta:n==1?Color.cyan:Color.white;
        marker=new Vector4(frame,5,-2,.25f);
        var prior=RenderTexture.active;
        rendering=true;
        try{sensor.Render();}
        finally{rendering=false;}
        Add(GraphicsSettings.useScriptableRenderPipelineBatching);Add(contexts);Add(begins);Add(ends);Add(closes);
        Check(contexts==frame+1&&begins==contexts&&ends==begins&&closes==ends);
        Check(RenderTexture.active==prior);
        Add(Shader.GetGlobalVector(Stamp));Add(Shader.GetGlobalColor(Tint));
        Swatch(raw,right);Swatch(dest,left);
    }
    void Release(){
        if(!listening)return;
        listening=false;
        RenderPipelineManager.beginContextRendering-=StartFrame;
        RenderPipelineManager.endContextRendering-=EndFrame;
        RenderPipelineManager.beginCameraRendering-=StartView;
        RenderPipelineManager.endCameraRendering-=FinishView;
        source.Release();copy.Release();
        Check(raw.IsCreated()&&dest.IsCreated());
        sensor.targetTexture=null;
        raw.Release();dest.Release();cover.Release();
        Destroy(raw);Destroy(dest);Destroy(cover);Destroy(sheet);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(frame==0)Open();
            Capture();
            if(++frame==6){Release();Finish();}
            else Mark();
        }catch(Exception ex){Fail(ex);}
    }
    void OnDestroy(){Release();}
}
