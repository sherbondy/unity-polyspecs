using System.Collections.Generic;
using UnityEngine;

namespace PolySpecs.Measurements
{
    public sealed class TargetsProbe : MonoBehaviour
    {
        public List<float> results;
        public int phase;
        void Add(float x)=>results.Add(x);
        void Add(bool x)=>Add(x?1:0);
        void Add(Color c){Add(c.r);Add(c.g);Add(c.b);Add(c.a);}
        void Add(Matrix4x4 m){for(int i=0;i<16;i++)Add(m[i]);}
        void Add(RenderTextureDescriptor d)
        {
            Add(d.width);Add(d.height);Add((int)d.dimension);Add(d.volumeDepth);
            Add(d.msaaSamples);Add(d.depthBufferBits);Add((int)d.depthStencilFormat);
            Add((int)d.colorFormat);Add((int)d.graphicsFormat);
            Add(d.sRGB);Add(d.useMipMap);Add(d.mipCount);Add(d.autoGenerateMips);
            Add(d.enableRandomWrite);Add(d.useDynamicScale);Add(d.bindMS);
        }
        void Add(RenderTexture t)
        {
            Add(t.width);Add(t.height);Add(t.depth);Add(t.antiAliasing);Add((int)t.dimension);
            Add((int)t.format);Add(t.autoGenerateMips);Add(t.useMipMap);Add(t.sRGB);
            Add(t.volumeDepth);Add(t.enableRandomWrite);
            Add(t.IsCreated());Add(t.descriptor);
        }
        void Start()=>Measure();
        public void Measure()
        {
            results=new List<float>();
            var original=RenderTexture.active;
            var desc=new RenderTextureDescriptor(16,12,RenderTextureFormat.ARGB32,24);
            Add(desc);
            desc.width=8;desc.height=6;desc.depthBufferBits=16;
            desc.useMipMap=true;desc.autoGenerateMips=false;desc.msaaSamples=2;
            Add(desc);
            desc.useMipMap=false;desc.msaaSamples=1;
            var temp=RenderTexture.GetTemporary(desc);
            Add(temp);
            var t=new RenderTexture(8,6,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
            Add(t);Add(t.Create());Add(t);t.Release();Add(t.IsCreated());
            t.descriptor=desc;Add(t);t.width=8;t.height=6;
            var tex=new Texture2D(8,6,TextureFormat.RGBA32,false,true);
            tex.filterMode=FilterMode.Point;
            for(int i=0;i<8;i++)for(int j=0;j<6;j++)tex.SetPixel(i,j,new Color(i<4?1:0,j<3?0:1,i==j?1:0,1));
            tex.Apply(false,false);
            var read=new Texture2D(8,6,TextureFormat.RGBA32,false,true);
            Graphics.Blit(tex,t);
            Add(RenderTexture.active==t);
            Graphics.SetRenderTarget(t);
            read.ReadPixels(new Rect(0,0,8,6),0,0,false);
            for(int j=0;j<6;j++)for(int i=0;i<8;i++)Add(read.GetPixel(i,j));
            t.filterMode=FilterMode.Point;
            Graphics.Blit(t,temp,new Vector2(-1,1),new Vector2(1,0));
            RenderTexture.active=temp;
            read.ReadPixels(new Rect(1,1,6,4),0,0,false);
            for(int j=0;j<6;j++)for(int i=0;i<8;i++)Add(read.GetPixel(i,j));
            GL.Clear(true,true,Color.magenta);
            read.ReadPixels(new Rect(0,0,2,2),3,1);
            Add(read.GetPixel(4,2));Add(read.GetPixel(2,0));
            var p=Matrix4x4.Frustum(-1,2,-.5f,.85f,.3f,100);
            Add(GL.GetGPUProjectionMatrix(p,true));Add(GL.GetGPUProjectionMatrix(p,false));
            RenderTexture.active=original;
            RenderTexture.ReleaseTemporary(temp);t.Release();
            var other=RenderTexture.GetTemporary(24,18,0);
            Add(other);RenderTexture.ReleaseTemporary(other);
            var host=new GameObject("Auxiliary camera");
            var camera=host.AddComponent<Camera>();
            camera.enabled=false;
            camera.targetTexture=t;camera.orthographic=true;camera.orthographicSize=1.8f;
            Add(camera.aspect);Add(camera.targetTexture==t);
            camera.targetTexture=null;
            if(Application.isPlaying){
                Destroy(host);Destroy(t);Destroy(tex);Destroy(read);
            }else{
                DestroyImmediate(host);DestroyImmediate(t);DestroyImmediate(tex);DestroyImmediate(read);
            }
            phase=1;
        }
    }
}
