using System;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;

// Compare the exact byte and Color32 views of a GPU-only image, including
// nonzero mips. A pending CPU edit must not change the submitted upload.
public sealed class UploadsTrial : MonoBehaviour
{
    public Texture2D source;
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[4096];
    public static Texture2D Author(bool readable){
        var t=new Texture2D(8,8,TextureFormat.RGBA32,true,true);
        t.name=readable?"Canvas":"Atlas";t.filterMode=FilterMode.Point;
        for(int m=0;m<4;m++){
            int w=8>>m;
            var pixels=new Color32[w*w];
            for(int j=0;j<pixels.Length;j++)pixels[j]=new Color32((byte)(1+j+32*m),(byte)(202-j),47,255);
            t.SetPixels32(pixels,m);
        }
        t.Apply(false,!readable);
        return t;
    }
    void Record(float value){samples[count++]=value;}
    void Check(bool ok){if(!ok)throw new Exception("upload "+checks);checks++;}
    void Inspect(AsyncGPUReadbackRequest r,int mip,int first){
        r.WaitForCompletion();
        Check(r.done&&!r.hasError);
        int w=8>>mip;
        Check(r.width==w&&r.height==w);
        Check(r.layerCount==1&&r.layerDataSize==w*w*4);
        var raw=r.GetData<byte>();var pixels=r.GetData<Color32>();
        Check(raw.Length==w*w*4&&pixels.Length==w*w);
        Check(pixels[0].r==first);
        for(int i=0;i<pixels.Length;i++){
            var p=pixels[i];int k=i*4;
            Check(p.r==raw[k]&&p.g==raw[k+1]&&p.b==raw[k+2]&&p.a==raw[k+3]);
            Record(p.r);Record(p.g);Record(p.b);Record(p.a);
        }
    }
    void Start(){
        Texture2D edited=null;
        RenderTexture rt=null;
        try{
            Check(source&&!source.isReadable);
            for(int m=0;m<4;m++)Inspect(AsyncGPUReadback.Request(source,m),m,1+32*m);
            edited=Author(true);
            edited.SetPixel(0,0,Color.green,1);
            Inspect(AsyncGPUReadback.Request(edited,1),1,33);
            edited.Apply(false);
            Inspect(AsyncGPUReadback.Request(edited,1),1,0);
            var request=AsyncGPUReadback.Request(edited,0);
            edited.SetPixel(0,0,Color.red);
            edited.Apply(false,true);
            Inspect(request,0,1);
            Inspect(AsyncGPUReadback.Request(edited,0),0,255);
            rt=RenderTexture.GetTemporary(8,8,0,GraphicsFormat.R8G8B8A8_UNorm);
            Graphics.Blit(source,rt);
            Inspect(AsyncGPUReadback.Request(rt,0,GraphicsFormat.R8G8B8A8_UNorm),0,1);
            using var b=new ComputeBuffer(5,4);
            var commands=new CommandBuffer();
            try{
                var input=new int[]{100,-101,-4000,202,999};
                int calls=0;
                commands.SetBufferData(b,input);
                commands.RequestAsyncReadback(b,r=>{
                    var v=r.GetData<int>();
                    Check(v.Length==5);
                    for(int i=0;i<5;i++){Record(v[i]);Check(v[i]==input[i]);}
                    ++calls;
                });
                commands.WaitAllAsyncReadbackRequests();
                Graphics.ExecuteCommandBuffer(commands);AsyncGPUReadback.WaitAllRequests();
                Check(calls==1);
            }finally{commands.Dispose();}
            complete=true;
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
        finally{
            if(rt){RenderTexture.active=null;RenderTexture.ReleaseTemporary(rt);}
            if(edited)Destroy(edited);
        }
    }
}
