using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.RenderGraphModule.Util;
using UnityEngine.Rendering.Universal;

// Keep only the lookup string in the feature. The material is deliberately
// created at run time so the test exercises discovery, not an asset link.
public sealed class CrosswindFeature : ScriptableRendererFeature
{
    public float interval = 1;
    [NonSerialized] public int draws;
    [NonSerialized] public int passes;
    [NonSerialized] public Material filter;
    WindPass pass;
    static readonly int Step = Shader.PropertyToID("_Interval");

    public override void Create()
    {
        pass = new WindPass { renderPassEvent = RenderPassEvent.BeforeRenderingPostProcessing };
    }

    public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData data)
    {
        if (data.cameraData.cameraType != CameraType.Game || !data.cameraData.resolveFinalTarget)
            return;
        if (!filter)
        {
            var shader = Shader.Find("PolySpecs Checks/Crosswind");
            if (!shader || !shader.isSupported || shader != Shader.Find("PolySpecs Checks/Crosswind"))
                throw new InvalidOperationException("Missing filter shader.");
            filter = new Material(shader);
            passes = filter.passCount;
        }
        filter.SetFloat(Step, interval);
        pass.material = filter;
        draws++;
        renderer.EnqueuePass(pass);
    }

    sealed class WindPass : ScriptableRenderPass
    {
        public Material material;
        public WindPass() { requiresIntermediateTexture = true; }

        public override void RecordRenderGraph(RenderGraph graph, ContextContainer frameData)
        {
            var data = frameData.Get<UniversalResourceData>();
            if (data.isActiveTargetBackBuffer)
                throw new InvalidOperationException("Expected a sampleable color attachment.");
            var desc = data.activeColorTexture.GetDescriptor(graph);
            desc.msaaSamples = MSAASamples.None;
            desc.depthBufferBits = DepthBits.None;
            desc.clearBuffer = false;
            desc.name = "Wind across";
            var intermediate = graph.CreateTexture(desc);
            desc.name = "Wind along";
            var result = graph.CreateTexture(desc);
            graph.AddBlitPass(new RenderGraphUtils.BlitMaterialParameters(data.activeColorTexture, intermediate, material, 0), "Across");
            graph.AddBlitPass(new RenderGraphUtils.BlitMaterialParameters(intermediate, result, material, 1), "Along");
            data.cameraColor = result;
        }
    }
}
