using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.RenderGraphModule.Util;
using UnityEngine.Rendering.Universal;

// Leave one camera alive. Record which passes execute when producers
// are replaced, brought back by readers, or exposed as global textures.
public sealed class ImpastoFeature : ScriptableRendererFeature
{
    sealed class Layers : ScriptableRenderPass
    {
        sealed class Paint
        {
            public ImpastoTrial game;
            public int stage, id;
        }
        static void Fill(Paint data, RasterGraphContext ctx)
        {
            data.game.Record(data.stage, data.id);
            float tone = data.id / 100f;
            ctx.cmd.ClearRenderTarget(RTClearFlags.Color, new Color(tone, .4f, 1f - tone, 1f), 1f, 0);
        }
        static void Send(Paint data, UnsafeGraphContext ctx)
        {
            data.game.Record(data.stage, data.id);
        }
        static void Layer(RenderGraph graph, TextureHandle dst, int id, bool replace = false, int publish = 0)
        {
            using var b = graph.AddRasterRenderPass<Paint>("Color layer", out var data);
            data.game = ImpastoTrial.active; data.stage = data.game.stage; data.id = id;
            b.SetRenderAttachment(dst, 0, replace ? AccessFlags.WriteAll : AccessFlags.Write);
            if (publish != 0) b.SetGlobalTextureAfterPass(dst, publish);
            b.SetRenderFunc<Paint>(Fill);
        }
        static void Signal(RenderGraph graph, int id, int kind)
        {
            using var b = graph.AddUnsafePass<Paint>("Signal", out var data);
            data.game = ImpastoTrial.active; data.stage = data.game.stage; data.id = id;
            if (kind == 1) b.AllowPassCulling(false);
            if (kind == 2 || kind == 3)
            {
                b.AllowGlobalStateModification(true);
                if (kind == 3) b.AllowGlobalStateModification(false);
                b.AllowPassCulling(true);
            }
            b.SetRenderFunc<Paint>(Send);
        }
        public override void RecordRenderGraph(RenderGraph graph, ContextContainer frames)
        {
            var game = ImpastoTrial.active;
            if (!game || game.complete) return;
            game.Begin();
            var color = frames.Get<UniversalResourceData>().activeColorTexture;
            var desc = graph.GetTextureDesc(color);
            desc.name = "Paint";
            desc.msaaSamples = MSAASamples.None;
            desc.clearBuffer = false;
            desc.depthBufferBits = DepthBits.None;
            var a = graph.CreateTexture(desc);
            var b = graph.CreateTexture(desc);
            var c = graph.CreateTexture(desc);
            int red = Shader.PropertyToID("_ImpastoRed"), blue = Shader.PropertyToID("_ImpastoBlue");
            int mode = game.stage;
            if (mode == 0)
            {
                Layer(graph, a, 11);
                Layer(graph, b, 12);
            }
            if (mode == 1 || mode == 2)
            {
                Layer(graph, a, 21);
                Layer(graph, a, 22, mode == 2);
                Layer(graph, c, 23);
            }
            if (mode == 3 || mode == 4 || mode == 7)
            {
                Layer(graph, a, 31, true, red);
                Layer(graph, b, 32, true, red);
                Layer(graph, c, 33, true, blue);
            }
            if (mode == 5)
            {
                Layer(graph, a, 51);
                Layer(graph, b, 52);
                if (!graph.CanAddCopyPass(a, c)) { game.failure = "Unexpected texture shape"; return; }
                using (var copy = graph.AddCopyPass(a, c, "Transfer", returnBuilder: true))
                    copy.UseTexture(b);
            }
            if (mode == 6)
            {
                Signal(graph, 61, 0);
                Signal(graph, 62, 1);
                Signal(graph, 63, 2);
                Signal(graph, 64, 3);
            }
            using (var output = graph.AddRasterRenderPass<Paint>("Composite", out var pass))
            {
                pass.game = game; pass.stage = game.stage; pass.id = 99;
                if (mode == 1 || mode == 2) output.UseTexture(a);
                if (mode == 3) output.UseGlobalTexture(red);
                if (mode == 4) output.UseAllGlobalTextures(true);
                if (mode == 5) output.UseTexture(c);
                if (mode == 7)
                {
                    output.UseAllGlobalTextures(true);
                    output.UseAllGlobalTextures(false);
                    output.UseGlobalTexture(blue);
                }
                output.SetRenderAttachment(color, 0, AccessFlags.Write);
                output.AllowPassCulling(false);
                output.SetRenderFunc<Paint>(Fill);
            }
        }
    }

    Layers paint;
    public override void Create()
    {
        paint = new Layers { renderPassEvent = RenderPassEvent.BeforeRenderingPostProcessing };
    }
    public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData data)
    {
        var client = ImpastoTrial.active;
        if (client && !client.complete && client.output == data.cameraData.camera)
            renderer.EnqueuePass(paint);
    }
}
