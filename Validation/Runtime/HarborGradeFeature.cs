using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.RenderGraphModule.Util;
using UnityEngine.Rendering.Universal;

// Assign a material that uses the PolySpecs Checks/HarborGrade shader.
// A game camera supplies the image. The pass never reads the viewer.
public sealed class HarborGradeFeature : ScriptableRendererFeature
{
    public Material material;
    HarborPass pass;

    public override void Create()
    {
        pass?.Release();
        pass = new HarborPass { renderPassEvent = RenderPassEvent.BeforeRenderingPostProcessing };
    }

    public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData data)
    {
        if (!material || data.cameraData.cameraType != CameraType.Game || !data.cameraData.resolveFinalTarget)
            return;

        pass.grade = material;
        renderer.EnqueuePass(pass);
    }

    protected override void Dispose(bool disposing) => pass?.Release();

    sealed class HarborPass : ScriptableRenderPass
    {
        const string Label = "Harbor grade";
        public Material grade;
#if !UNITY_6000_4_OR_NEWER
        RTHandle temporary;
#endif

        public HarborPass() { requiresIntermediateTexture = true; }

        public override void RecordRenderGraph(RenderGraph graph, ContextContainer frameData)
        {
            var resources = frameData.Get<UniversalResourceData>();
            if (resources.isActiveTargetBackBuffer)
                return;

            var descriptor = resources.activeColorTexture.GetDescriptor(graph);
            descriptor.name = Label;
            descriptor.clearBuffer = false;
            descriptor.depthBufferBits = DepthBits.None;
            descriptor.msaaSamples = MSAASamples.None;
            var output = graph.CreateTexture(descriptor);
            var blit = new RenderGraphUtils.BlitMaterialParameters(resources.activeColorTexture, output, grade, 0);
            graph.AddBlitPass(blit, Label);
            resources.cameraColor = output;
        }

#if !UNITY_6000_4_OR_NEWER
#pragma warning disable CS0618, CS0672 // URP 17 compatibility mode
        public override void Configure(CommandBuffer cmd, RenderTextureDescriptor descriptor)
        {
            descriptor.depthBufferBits = 0;
            descriptor.msaaSamples = 1;
            RenderingUtils.ReAllocateHandleIfNeeded(ref temporary, descriptor, name: Label);
        }

        public override void Execute(ScriptableRenderContext context, ref RenderingData data)
        {
            var target = data.cameraData.renderer.cameraColorTargetHandle;
            var cmd = CommandBufferPool.Get(Label);
            Blitter.BlitCameraTexture(cmd, target, temporary, grade, 0);
            Blitter.BlitCameraTexture(cmd, temporary, target);
            context.ExecuteCommandBuffer(cmd);
            CommandBufferPool.Release(cmd);
        }
#pragma warning restore CS0618, CS0672
#endif

        public void Release()
        {
#if !UNITY_6000_4_OR_NEWER
            temporary?.Release();
            temporary = null;
#endif
        }
    }
}
