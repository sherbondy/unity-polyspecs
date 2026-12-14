using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

// Exercise both the context and compatibility frame events on an explicit
// offscreen Camera.Render. This fixture requires URP in the reference Editor.
#pragma warning disable CS0618
namespace PolySpecs.Measurements
{
    public sealed class PipelineProbe : MonoBehaviour
    {
        public List<float> results;
        public int phase;
        public Camera view;
        const string Signal="_PolySpecsCallbackProof";
        void Open(ScriptableRenderContext context,List<Camera> batch)
        {
            results.Add(10);results.Add(batch.Count);results.Add(batch[0]==view?1:0);
        }
        void Before(ScriptableRenderContext context,Camera[] batch)
        {
            results.Add(20);results.Add(batch.Length);results.Add(batch[0]==view?1:0);
        }
        void Begin(ScriptableRenderContext context,Camera camera)
        {
            results.Add(30);results.Add(camera==view?1:0);
            var buffer=CommandBufferPool.Get("Test batch");
            results.Add(buffer.name.Length);
            buffer.SetGlobalFloat(Signal,74.5f);
            context.ExecuteCommandBuffer(buffer);
            CommandBufferPool.Release(buffer);
        }
        void End(ScriptableRenderContext context,Camera camera)
        {
            results.Add(40);results.Add(camera==view?1:0);
            var buffer=CommandBufferPool.Get();
            results.Add(buffer.name.Length);
            context.ExecuteCommandBuffer(buffer);
            CommandBufferPool.Release(buffer);
        }
        void After(ScriptableRenderContext context,Camera[] batch)=>results.Add(50);
        void Close(ScriptableRenderContext context,List<Camera> batch)=>results.Add(60);
        public void Start()=>Measure();
        public void Measure()
        {
            results=new List<float>();
            var texture=new RenderTexture(32,32,16,RenderTextureFormat.ARGB32);
            texture.Create();
            view.targetTexture=texture;
            Shader.SetGlobalFloat(Signal,0);
            RenderPipelineManager.beginFrameRendering+=Before;
            RenderPipelineManager.beginContextRendering+=Open;
            RenderPipelineManager.beginCameraRendering+=Begin;
            RenderPipelineManager.endCameraRendering+=End;
            RenderPipelineManager.endContextRendering+=Close;
            RenderPipelineManager.endFrameRendering+=After;
            try{
                view.Render();
                results.Add(Shader.GetGlobalFloat(Signal));
            }finally{
                RenderPipelineManager.beginFrameRendering-=Before;
                RenderPipelineManager.beginContextRendering-=Open;
                RenderPipelineManager.beginCameraRendering-=Begin;
                RenderPipelineManager.endCameraRendering-=End;
                RenderPipelineManager.endContextRendering-=Close;
                RenderPipelineManager.endFrameRendering-=After;
                view.targetTexture=null;
                texture.Release();
                if(Application.isPlaying)Destroy(texture);
                else DestroyImmediate(texture);
                Shader.SetGlobalFloat(Signal,0);
            }
            phase=1;
        }
    }
}
#pragma warning restore CS0618
