using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace PolySpecs.Measurements
{
    public sealed class CommandsProbe : MonoBehaviour
    {
        public List<float> results;
        public int phase;
        void Add(float x)=>results.Add(x);
        void Add(bool flag)=>Add(flag?1:0);
        void Add(Color x){Add(x.r);Add(x.g);Add(x.b);Add(x.a);}
        void Add(Vector4 x){Add(x.x);Add(x.y);Add(x.z);Add(x.w);}
        void Add(Matrix4x4 x){for(int i=0;i<16;i++)Add(x[i]);}
        public void Start()=>Measure();
        public void Measure()
        {
            results=new List<float>();
            int prop=Shader.PropertyToID("_PolySpecsSignal"),slot=Shader.PropertyToID("_PolySpecsScratch");
            var before=RenderTexture.active;
            var dst=new RenderTexture(16,16,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
            var copy=new RenderTexture(dst);
            var sampler=new Texture2D(16,16,TextureFormat.RGBA32,false,true);
            dst.Create();copy.Create();
            Add(dst.texelSize);Add(copy.texelSize);
            var a=new RenderTargetIdentifier(dst);
            var b=new RenderTargetIdentifier("_PolySpecsScratch");
            RenderTargetIdentifier fromInt=slot,fromObject=dst;
            Add(a==fromObject);Add(b==fromInt);Add(a!=b);
            var color=new Color(1,0,1,1);
            var column=new Vector4(1.5f,2.5f,-4,.5f);
            var transform=Matrix4x4.TRS(new Vector3(2,3,4),Quaternion.Euler(0,32,0),Vector3.one*2);
            var block=new MaterialPropertyBlock();
            Add(block.HasMatrix(prop));block.SetMatrix(prop,transform);Add(block.HasMatrix(prop));
            Add(block.GetMatrix(prop));block.Clear();Add(block.HasMatrix(prop));
            using(var buffer=new CommandBuffer()){
                buffer.name="Resolve targets";
                Add(buffer.name=="Resolve targets");
                buffer.SetGlobalFloat(prop,-10);
                buffer.Clear();
                buffer.BeginSample("Resolve");
                buffer.SetGlobalVector("_PolySpecsColumn",column);
                buffer.SetGlobalMatrix("_PolySpecsModel",transform);
                buffer.SetGlobalInt(prop,29);
                buffer.SetGlobalTexture("_PolySpecsColor",a);
                buffer.SetRenderTarget(a);
                buffer.ClearRenderTarget(true,true,color);
                buffer.GetTemporaryRT(slot,16,16,0,FilterMode.Point,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
                buffer.Blit(a,b);
                buffer.SetRenderTarget(a);
                buffer.ClearRenderTarget(true,true,Color.cyan);
                buffer.Blit(fromInt,copy);
                buffer.ReleaseTemporaryRT(slot);
                buffer.EndSample("Resolve");
                column.w=91;transform.m31=72;
                Add(Shader.GetGlobalFloat(prop));
                Graphics.ExecuteCommandBuffer(buffer);
                Add(Shader.GetGlobalTexture("_PolySpecsColor")==dst);
                Add(Shader.GetGlobalInt("_PolySpecsSignal"));
                Add(Shader.GetGlobalVector(Shader.PropertyToID("_PolySpecsColumn")));
                Add(Shader.GetGlobalMatrix("_PolySpecsModel"));
                RenderTexture.active=dst;
                sampler.ReadPixels(new Rect(0,0,16,16),0,0,false);
                Add(sampler.GetPixel(0,3));Add(sampler.GetPixel(9,9));
                RenderTexture.active=copy;
                sampler.ReadPixels(new Rect(0,0,16,16),0,0,false);
                Add(sampler.GetPixel(0,3));Add(sampler.GetPixel(9,9));
                buffer.Clear();
                buffer.SetGlobalFloat(prop,101.5f);
                buffer.SetGlobalColor("_PolySpecsColumn",Color.red);
                buffer.SetGlobalTexture("_PolySpecsColor",copy);
                Graphics.ExecuteCommandBuffer(buffer);
                Add(Shader.GetGlobalFloat(prop));Add(Shader.GetGlobalColor("_PolySpecsColumn"));
                Add(Shader.GetGlobalTexture("_PolySpecsColor")==copy);
            }
            Shader.SetGlobalFloat(prop,0);
            Shader.SetGlobalTexture("_PolySpecsColor",null);
            Shader.SetGlobalMatrix("_PolySpecsModel",Matrix4x4.identity);
            Shader.SetGlobalVector("_PolySpecsColumn",Vector4.zero);
            RenderTexture.active=before;
            dst.Release();copy.Release();
            if(Application.isPlaying){Destroy(dst);Destroy(copy);Destroy(sampler);}
            else{DestroyImmediate(dst);DestroyImmediate(copy);DestroyImmediate(sampler);}
            phase=1;
        }
    }
}
