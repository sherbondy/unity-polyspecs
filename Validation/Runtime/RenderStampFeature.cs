using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;
using UnityEngine.Rendering.RenderGraphModule.Util;

public sealed class RenderStampFeature : ScriptableRendererFeature
{
    sealed class Imprint : ScriptableRenderPass
    {
        sealed class Source
        {
            public RenderStampTrial scene;
            public TextureHandle output;
            public UniversalCameraData camera;
        }

        static Matrix4x4 At(float x)
        {
            return Matrix4x4.TRS(new Vector3(x, 0, 0), Quaternion.identity, new Vector3(.24f, .5f, .1f));
        }

        static void Stamp(Source data, RasterGraphContext graph)
        {
            var scene = data.scene;
            if (!data.camera.IsRenderTargetProjectionMatrixFlipped(data.output))
                throw new System.InvalidOperationException("Projection mismatch");
            graph.cmd.ClearRenderTarget(false, true, Color.blue);
            graph.cmd.SetGlobalFloat("_ProofStamp", 7.25f);
            graph.cmd.DrawMesh(scene.box, At(-.75f), scene.red, 0, 0);
            graph.cmd.DrawRenderer(scene.source, scene.green, 0, 0);
            graph.cmd.DrawMeshInstanced(scene.box, 0, scene.yellow, 0,
                new[] { At(.25f), At(.75f) }, 2);
            scene.raster++;
        }
        static void Attach(Source data, RasterGraphContext graph)
        {
            var scene = data.scene;
            graph.cmd.ClearRenderTarget(RTClearFlags.Color, Color.magenta, 1f, 0);
            graph.cmd.DrawMesh(scene.box, At(.75f), scene.green, 0, 0);
            scene.extra++;
        }
        static void Side(Source data, UnsafeGraphContext graph)
        {
            var scene = data.scene;
            graph.cmd.SetRenderTarget(data.output);
            graph.cmd.ClearRenderTarget(false, true, Color.black);
            graph.cmd.DrawMesh(scene.box, At(-.75f), scene.cyan, 0, 0);
            CommandBufferHelpers.GetNativeCommandBuffer(graph.cmd).DrawMesh(scene.box, At(.25f), scene.red, 0, 0);
            scene.unsafeDraw++;
        }

        public override void RecordRenderGraph(RenderGraph graph, ContextContainer frameData)
        {
            var camera = frameData.Get<UniversalCameraData>();
            var scene = camera.camera.GetComponent<RenderStampTrial>();
            if (scene == null) return;
            var resources = frameData.Get<UniversalResourceData>();
            var target = resources.activeColorTexture;
            if (!camera.isGameCamera || Mathf.Abs(camera.worldSpaceCameraPos.z + 3) > .0001f ||
                UniversalRenderer.IsOffscreenDepthTexture(camera) ||
                camera.scaledWidth != 64 || camera.scaledHeight != 64 ||
                passName != "Imprint" || ShaderTagId.none.name != "" ||
                resources.dBuffer.Length != 3 || resources.gBuffer.Length != 7)
                throw new System.InvalidOperationException("Camera or resource mismatch");
            int missing = 0;
            foreach (var channel in resources.dBuffer) if (!channel.IsValid()) missing++;
            if (resources.ssaoTexture.IsValid() || missing != 3)
                throw new System.InvalidOperationException("Unexpected occlusion or decal input");
            scene.shadowInputs = 0;
            var desc = camera.cameraTargetDescriptor;
            desc.depthBufferBits = 0;
            desc.msaaSamples = 1;
            var transient = graph.CreateTexture(new TextureDesc(desc) { name = "Tint" });
            using (var pass = graph.AddRasterRenderPass<Source>("Ink", out var source))
            {
                source.scene = scene;
                source.output = target;
                source.camera = camera;
                pass.SetRenderAttachment(target, 0);
                if (resources.mainShadowsTexture.IsValid())
                {
                    pass.UseTexture(resources.mainShadowsTexture);
                    scene.shadowInputs++;
                }
                if (resources.additionalShadowsTexture.IsValid())
                {
                    pass.UseTexture(resources.additionalShadowsTexture);
                    scene.shadowInputs++;
                }
                pass.AllowGlobalStateModification(true);
                pass.SetRenderFunc<Source>(Stamp);
            }
            using (var pass = graph.AddRasterRenderPass<Source>("Tint", out var source))
            {
                source.scene = scene;
                pass.SetRenderAttachment(transient, 0);
                pass.AllowPassCulling(false);
                pass.SetGlobalTextureAfterPass(transient, Shader.PropertyToID("_ProofOutput"));
                pass.SetRenderFunc<Source>(Attach);
            }
            graph.AddBlitPass(transient, graph.ImportTexture(scene.Copy()), Vector2.one, Vector2.zero);
            using (var pass = graph.AddUnsafePass<Source>("Transfer", out var source))
            {
                source.scene = scene;
                source.output = graph.ImportTexture(scene.Output());
                pass.UseTexture(source.output, AccessFlags.Write);
                pass.AllowPassCulling(false);
                pass.SetRenderFunc<Source>(Side);
            }
        }
    }

    Imprint pass;
    public override void Create()
    {
        pass = new Imprint { renderPassEvent = RenderPassEvent.BeforeRenderingPostProcessing };
    }
    public override void AddRenderPasses(ScriptableRenderer renderer, ref RenderingData data)
    {
        renderer.EnqueuePass(pass);
    }
}
