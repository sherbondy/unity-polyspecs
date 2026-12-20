using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
using Id=UnityEngine.Rendering.RenderTargetIdentifier;
using Load=UnityEngine.Rendering.RenderBufferLoadAction;
using Store=UnityEngine.Rendering.RenderBufferStoreAction;

public sealed class SurfaceTrial:MonoBehaviour
{
    public Mesh tile;
    public Material ink;
    public bool complete;
    [System.NonSerialized] public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    public RenderTexture window;
    Texture2D read;
    int frames;

    void Add(float v)=>samples[count++]=v;
    void Flag(bool v){Add(v?1:0);checks++;}
    void Pixel(Color c){Add(c.r);Add(c.g);Add(c.b);Add(c.a);checks++;}
    void Corners(RenderTexture target)
    {
        RenderTexture.active=target;
        read.ReadPixels(new Rect(0,0,16,16),0,0,false);
        Pixel(read.GetPixel(0,0));Pixel(read.GetPixel(3,7));
        Pixel(read.GetPixel(9,6));Pixel(read.GetPixel(15,15));
    }

    void Storage()
    {
        var f=new Texture2D(8,8,TextureFormat.RGBAFloat,true,true);
        var g=new Texture2D(8,8,TextureFormat.RGBAFloat,true,true);
        try{
            for(int level=0;level<4;level++){
                for(int y=0;y<(8>>level);y++)for(int x=0;x<(8>>level);x++){
                    f.SetPixel(x,y,new Color(x,-y,level,.375f),level);
                    g.SetPixel(x,y,Color.red,level);
                }
            }
            f.Apply(false);g.Apply(false);
            Graphics.CopyTexture(f,0,1,1,0,2,3,g,0,0,3,2);
            Pixel(g.GetPixel(3,2));Pixel(g.GetPixel(4,4));Pixel(g.GetPixel(0,3));
            Graphics.CopyTexture(f,0,2,g,0,2);
            Pixel(g.GetPixel(1,0,2));Pixel(g.GetPixel(1,1,1));
            Graphics.CopyTexture(f,0,g,0);
            Pixel(g.GetPixel(2,7));Pixel(g.GetPixel(0,0,3));
            Graphics.CopyTexture(g,f);
            Pixel(f.GetPixel(1,1,2));Pixel(f.GetPixel(5,7,0));
        }finally{Destroy(f);Destroy(g);}
    }

    void Buffers()
    {
        var rt=new RenderTexture(16,16,16,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        var dst=new RenderTexture(16,16,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        try{
            Flag(rt.IsCreated());
            var setup=new RenderTargetSetup(rt.colorBuffer,rt.depthBuffer);
            Flag(rt.IsCreated());Flag(RenderTexture.SupportsStencil(rt));
            Add((int)rt.memorylessMode);Add((int)rt.depthStencilFormat);Add((int)rt.vrUsage);
            Add((int)setup.cubemapFace);Add(setup.mipLevel);Add(setup.color.Length);
            Id color=rt.colorBuffer,depth=rt.depthBuffer;
            Id screen=Display.main.colorBuffer,screenDepth=Display.main.depthBuffer;
            Flag(color!=depth);Flag(color!=screen);Flag(screenDepth!=screen);
            Flag(color!=(Id)rt);Flag(((Id)rt).Equals(new Id(rt,0,CubemapFace.Unknown,0)));
            Flag(((Id)rt)!=new Id(rt,0,CubemapFace.Unknown,-1));
            Graphics.SetRenderTarget(setup);
            Flag(RenderTexture.active==rt);
            Flag(color==(Id)Graphics.activeColorBuffer);Flag(depth==(Id)Graphics.activeDepthBuffer);
            GL.Clear(true,true,Color.blue);
            Graphics.SetRenderTarget(rt.colorBuffer,rt.depthBuffer);
            Corners(rt);
            Graphics.SetRenderTarget(new[]{rt.colorBuffer},rt.depthBuffer);
            Flag(RenderTexture.active==rt);
            RenderTexture.active=dst;
            GL.Clear(true,true,Color.red);
            var binding=new RenderTargetBinding(setup);
            Flag(binding.colorRenderTargets[0]==color);Flag(binding.depthRenderTarget==depth);
            Add((int)binding.colorLoadActions[0]);Add((int)binding.colorStoreActions[0]);
            Add((int)binding.depthLoadAction);Add((int)binding.depthStoreAction);
            Add((int)binding.flags);
            const string key="POLYSPECS_SURFACE_TRIAL",prop="_TrialColor";
            try{
                using(var cmd=new CommandBuffer()){
                    cmd.SetRenderTarget(binding);
                    cmd.SetSinglePassStereo(SinglePassStereoMode.None);
                    cmd.EnableShaderKeyword(key);
                    cmd.SetGlobalTexture(prop,rt,RenderTextureSubElement.Color);
                    cmd.ClearRenderTarget(RTClearFlags.All,new[]{Color.green},1,0);
                    cmd.CopyTexture(rt,0,0,1,1,8,5,dst,0,0,2,4);
                    Graphics.ExecuteCommandBuffer(cmd);
                    Flag(Shader.IsKeywordEnabled(key));Flag(Shader.GetGlobalTexture(prop)==rt);
                    Corners(rt);Corners(dst);
                    cmd.Clear();cmd.DisableShaderKeyword(key);
                    cmd.SetRenderTarget(color,Load.DontCare,Store.Store,depth,Load.DontCare,Store.Store);
                    cmd.ClearRenderTarget(RTClearFlags.All,Color.cyan,1,0);
                    cmd.SetGlobalTexture(Shader.PropertyToID(prop),dst,RenderTextureSubElement.Default);
                    Graphics.ExecuteCommandBuffer(cmd);
                    Flag(Shader.IsKeywordEnabled(key));Flag(Shader.GetGlobalTexture(prop)==dst);
                    Corners(rt);
                    cmd.Clear();
                    cmd.SetRenderTarget(rt,Load.DontCare,Store.Store);
                    cmd.ClearRenderTarget(false,true,Color.yellow);
                    cmd.SetRenderTarget(rt,0,CubemapFace.Unknown,-1);
                    cmd.SetRenderTarget(rt,Load.Load,Store.Store,Load.Load,Store.Store);
                    cmd.CopyTexture(rt,0,0,dst,0,0);
                    Graphics.ExecuteCommandBuffer(cmd);Corners(dst);
                    cmd.Clear();
                    int slot=Shader.PropertyToID("_Scratch");
                    cmd.GetTemporaryRT(slot,16,16,0,FilterMode.Point,GraphicsFormat.R8G8B8A8_UNorm,1,false);
                    cmd.SetRenderTarget(slot);
                    cmd.ClearRenderTarget(true,true,Color.magenta);
                    cmd.CopyTexture(slot,0,dst,0);
                    cmd.ReleaseTemporaryRT(slot);
                    Graphics.ExecuteCommandBuffer(cmd);Corners(dst);
                }
            }finally{Shader.DisableKeyword(key);Shader.SetGlobalTexture(prop,null);}
        }finally{
            RenderTexture.active=null;
            rt.Release();dst.Release();Destroy(rt);Destroy(dst);
        }
    }

    void Draw()
    {
        window=new RenderTexture(64,64,16,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        window.Create();
        using(var cmd=new CommandBuffer()){
            cmd.SetRenderTarget(window,Load.DontCare,Store.Store);
            cmd.ClearRenderTarget(true,true,Color.black);
            cmd.SetViewProjectionMatrices(Matrix4x4.identity,Matrix4x4.Ortho(-1,1,-1,1,.1f,10));
            cmd.SetViewport(new Rect(16,16,32,32));
            cmd.DrawMesh(tile,Matrix4x4.TRS(new Vector3(0,0,-3),Quaternion.identity,Vector3.one*3),ink,0,0);
            Graphics.ExecuteCommandBuffer(cmd);
        }
    }

    void Start()
    {
        var before=RenderTexture.active;
        try{
            read=new Texture2D(64,64,TextureFormat.RGBA32,false,true);
            Storage();Buffers();Draw();
        }catch(Exception e){failure=e.Message;}
        finally{RenderTexture.active=before;}
    }

    void Update()
    {
        if(failure!=null||complete||++frames<6)return;
        var before=RenderTexture.active;
        try{
            RenderTexture.active=window;
            read.ReadPixels(new Rect(0,0,64,64),0,0,false);
            for(int j=4;j<64;j+=8)for(int i=4;i<64;i+=8)Pixel(read.GetPixel(i,j));
            complete=true;
        }catch(Exception e){failure=e.Message;}
        finally{RenderTexture.active=before;}
    }

    void OnDestroy()
    {
        if(window!=null){window.Release();Destroy(window);}
        if(read!=null)Destroy(read);
    }
}
