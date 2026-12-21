using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;

// A one-view URP array is a single color attachment on a Lens. Keep
// the array descriptor and inspect the pixels after each clear and copy.
public sealed class LumaTrial : HallTrial
{
    RTHandleSystem pool;
    RTHandle color;
    RenderTexture flat;
    Texture2D sample;
    CommandBuffer command;
    void Open(){
        int count=TextureXR.slices;
        try{
            TextureXR.maxViews=2;
            var stereo=new TextureDesc(7,15,false,true);
            Check(stereo.slices==2&&stereo.dimension==TextureDimension.Tex2DArray);
            var dynamicStereo=new TextureDesc(Vector2.one,true,true);
            Check(dynamicStereo.slices==2&&dynamicStereo.useDynamicScale);
        }finally{TextureXR.maxViews=count;}
        Check(count==1&&TextureXR.useTexArray);
        var plain=new TextureDesc(7,15);
        Check(plain.slices==1&&plain.dimension==TextureDimension.Tex2D);
        pool=new RTHandleSystem();
        pool.Initialize(16,8);
        color=pool.Alloc(Vector2.one,slices:TextureXR.slices,dimension:TextureXR.dimension,
            colorFormat:UnityEngine.Experimental.Rendering.GraphicsFormat.R8G8B8A8_UNorm,name:"XR color");
        sample=new Texture2D(2,2,TextureFormat.RGBA32,false,true);
        command=new CommandBuffer();
    }
    void Draw(Color tint){
        var t=color.rt;
        Check(t.dimension==TextureDimension.Tex2DArray&&t.volumeDepth==1);
        var d=new TextureDesc(t.descriptor);
        Check(d.dimension==TextureXR.dimension&&d.slices==TextureXR.slices);
        Add(t.width);Add(t.height);Add((int)t.dimension);
        flat=new RenderTexture(t.width,t.height,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        flat.Create();
        command.SetRenderTarget(t,0,CubemapFace.Unknown,0);
        command.ClearRenderTarget(false,true,tint);
        Graphics.ExecuteCommandBuffer(command);
        command.Clear();
        Graphics.CopyTexture(t,0,0,flat,0,0);
        var saved=RenderTexture.active;
        RenderTexture.active=flat;
        sample.ReadPixels(new Rect(t.width-2,t.height-2,2,2),0,0,false);
        RenderTexture.active=saved;
        Add(sample.GetPixel(1,1));Add(sample.GetPixel(0,0));
        flat.Release();Destroy(flat);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0){Open();Draw(Color.red);}
            else if(phase==1){pool.SetReferenceSize(24,12);Draw(Color.green);}
            else if(phase==2){pool.SetReferenceSize(8,9);Draw(Color.blue);}
            else if(phase==3){pool.ResetReferenceSize(8,16);Draw(Color.yellow);}
            else{
                pool.Release(color);pool.Dispose();Destroy(sample);command.Dispose();
                Finish();return;
            }
            Mark();
        }catch(Exception e){Fail(e);}
    }
}
