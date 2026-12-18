using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

public sealed class VistaFeature : ScriptableRendererFeature
{
    public float offset;
    [System.NonSerialized] public int draws;
    VistaPass pass;
    public override void Create()
    {
        pass = new VistaPass { renderPassEvent = RenderPassEvent.BeforeRenderingPostProcessing };
    }

    public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData data)
    {
        if (data.cameraData.cameraType != CameraType.Game || !data.cameraData.resolveFinalTarget)
            return;
        pass.offset = offset;
        draws++;
        renderer.EnqueuePass(pass);
    }

    sealed class VistaPass : ScriptableRenderPass
    {
        public float offset;
        public VistaPass() { requiresIntermediateTexture = true; }
        sealed class View
        {
            public Matrix4x4 view, projection;
            public Renderer left, right, marker;
            public float offset;
        }
        static void Draw(View data, RasterGraphContext graph)
        {
            var cmd = graph.cmd;
            cmd.ClearRenderTarget(true, true, Color.blue);
            var translated = data.view;
            translated.m03 += data.offset;
            cmd.SetViewProjectionMatrices(translated, data.projection);
            cmd.DrawRenderer(data.left, data.left.sharedMaterial, 0, 0);
            cmd.DrawRenderer(data.right, data.right.sharedMaterial, 0, 0);
            cmd.SetViewport(new Rect(8, 8, 32, 32));
            cmd.SetViewProjectionMatrices(data.view, data.projection);
            cmd.DrawRenderer(data.marker, data.marker.sharedMaterial, 0, 0);
            cmd.SetViewport(new Rect(0, 0, 64, 64));
        }

        public override void RecordRenderGraph(RenderGraph graph, ContextContainer context)
        {
            var camera = context.Get<UniversalCameraData>();
            var resources = context.Get<UniversalResourceData>();
            var desc = resources.activeColorTexture.GetDescriptor(graph);
            desc.msaaSamples = MSAASamples.None;
            desc.depthBufferBits = DepthBits.None;
            desc.name = "VistaColor";
            var color = graph.CreateTexture(desc);
            desc.depthBufferBits = DepthBits.Depth24;
            desc.name = "VistaDepth";
            var depth = graph.CreateTexture(desc);
            using (var pass = graph.AddRasterRenderPass<View>("Vista", out var view))
            {
                view.view = camera.GetViewMatrix();
                view.projection = camera.GetProjectionMatrix();
                view.left = GameObject.Find("Cape").GetComponent<Renderer>();
                view.right = GameObject.Find("Shoal").GetComponent<Renderer>();
                view.marker = GameObject.Find("Break").GetComponent<Renderer>();
                view.offset = offset;
                pass.SetRenderAttachment(color, 0);
                pass.SetRenderAttachmentDepth(depth, AccessFlags.Write);
                pass.AllowGlobalStateModification(true);
                pass.SetRenderFunc<View>(Draw);
            }
            resources.cameraColor = color;
        }
    }
}
