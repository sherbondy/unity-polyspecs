using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

public sealed class RenderListFeature : ScriptableRendererFeature
{
    sealed class Window : ScriptableRenderPass
    {
        sealed class Source
        {
            public RenderListTrial scene;
            public RendererListHandle mask, ink, detail;
        }

        static void Render(Source data, RasterGraphContext graph)
        {
            graph.cmd.ClearRenderTarget(RTClearFlags.All, Color.blue, 1, 0);
            graph.cmd.DrawRendererList(data.mask);
            graph.cmd.DrawRendererList(data.ink);
            graph.cmd.DrawRendererList(data.detail);
            data.scene.passes++;
        }

        static RendererListHandle Layer(RenderGraph graph, UniversalRenderingData rendering,
            DrawingSettings draw, int layer, RenderStateBlock state, bool byTag)
        {
            var tags = new NativeArray<ShaderTagId>(new [] {
                byTag ? new ShaderTagId("Opaque") : ShaderTagId.none }, Allocator.Temp);
            var states = new NativeArray<RenderStateBlock>(new [] { state }, Allocator.Temp);
            try
            {
                var param = new RendererListParams(rendering.cullResults, draw,
                    new FilteringSettings(RenderQueueRange.opaque, 1 << layer))
                {
                    tagName = byTag ? new ShaderTagId("RenderType") : ShaderTagId.none,
                    isPassTagName = false, tagValues = tags, stateBlocks = states
                };
                if (!param.stateBlocks.HasValue || param.stateBlocks.Value[0] != state)
                    throw new System.InvalidOperationException("State snapshot");
                return graph.CreateRendererList(param);
            }
            finally
            {
                tags.Dispose();
                states.Dispose();
            }
        }
        public override void RecordRenderGraph(RenderGraph graph, ContextContainer context)
        {
            var view = context.Get<UniversalCameraData>();
            var scene = view.camera.GetComponent<RenderListTrial>();
            if (scene == null) return;
            var resources = context.Get<UniversalResourceData>();
            var rendering = context.Get<UniversalRenderingData>();
            var lights = context.Get<UniversalLightData>();
            var draw = RenderingUtils.CreateDrawingSettings(new ShaderTagId("SRPDefaultUnlit"), rendering, view,
                lights, SortingCriteria.CommonOpaque);
            draw.SetShaderPassName(1, new ShaderTagId("UniversalForward"));
            draw.SetShaderPassName(2, new ShaderTagId("UniversalForwardOnly"));
            var block = new RenderStateBlock(RenderStateMask.Depth | RenderStateMask.Stencil | RenderStateMask.Blend)
            {
                depthState = new DepthState(false, CompareFunction.Always),
                stencilReference = 5,
                stencilState = new StencilState(true, 7, 7, CompareFunction.Always, StencilOp.Replace)
            };
            var blend = BlendState.defaultValue;
            blend.blendState0 = new RenderTargetBlendState(0);
            block.blendState = blend;
            scene.checks = RenderListTrial.StateChecks();
            using (var pass = graph.AddRasterRenderPass<Source>("Window", out var source))
            {
                source.scene = scene;
                source.mask = Layer(graph, rendering, draw, 20, block, false);
                block.mask = RenderStateMask.Stencil | RenderStateMask.Depth;
                block.stencilState = new StencilState(true, 7, 0,
                    scene.phase == 0 ? CompareFunction.Equal : CompareFunction.NotEqual);
                draw.overrideShader = scene.shader;
                draw.overrideShaderPassIndex = 0;
                source.ink = Layer(graph, rendering, draw, 21, block, false);
                draw.overrideShader = null;
                draw.overrideMaterial = scene.red;
                block.mask = RenderStateMask.Blend | RenderStateMask.Depth | RenderStateMask.Raster;
                block.rasterState = new RasterState(CullMode.Off);
                blend.blendState0 = new RenderTargetBlendState(ColorWriteMask.Red);
                block.blendState = blend;
                source.detail = Layer(graph, rendering, draw, 22, block, true);
                pass.UseRendererList(source.mask);
                pass.UseRendererList(source.ink);
                pass.UseRendererList(source.detail);
                pass.SetRenderAttachment(resources.activeColorTexture, 0);
                pass.SetRenderAttachmentDepth(resources.activeDepthTexture, AccessFlags.ReadWrite);
                pass.SetRenderFunc<Source>(Render);
            }
        }
    }
    Window pass;
    public override void Create()
    {
        pass = new Window { renderPassEvent = RenderPassEvent.BeforeRenderingPostProcessing };
    }
    public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData data)
    {
        renderer.EnqueuePass(pass);
    }
}
