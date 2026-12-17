using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public sealed class RenderRequestTrial : MonoBehaviour
{
    public Camera view, layer, reflection;
    public RenderTexture single, stack, mirror;
    public int checks;
    public string trace;
    RenderTexture pending;

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Render request " + checks + " " + trace);
        checks++;
    }

    void BeginContext(ScriptableRenderContext context, List<Camera> cameras)
    {
        Check(cameras.Count == 1 && cameras[0] == view);
        trace += "[";
    }
    void EndContext(ScriptableRenderContext context, List<Camera> cameras)
    {
        Check(cameras.Count == 1 && cameras[0] == view);
        trace += "]";
    }
    void Begin(ScriptableRenderContext context, Camera camera)
    {
        if (camera == view)
        {
            Check(camera.targetTexture == pending);
            trace += "A";
            if (pending == stack)
            {
                Check(reflection.targetTexture == mirror);
#pragma warning disable CS0618
                UniversalRenderPipeline.RenderSingleCamera(context, reflection);
#pragma warning restore CS0618
                trace += "*";
            }
        }
        else
        {
            Check(camera == layer);
            trace += "B";
        }
    }
    void End(ScriptableRenderContext context, Camera camera)
    {
        Check(camera == view || camera == layer);
        trace += camera == layer ? "b" : "a";
    }

    public void Evaluate()
    {
        checks = 0;
        trace = "";
        var pipeline = UniversalRenderPipeline.asset;
        var data = view.GetUniversalAdditionalCameraData();
        var primary = data.scriptableRenderer;
        var secondary = pipeline.GetRenderer(1);
        Check(primary != null && secondary != null && primary != secondary);
        Check(pipeline.GetRenderer(-1) == primary && pipeline.GetRenderer(0) == primary);
        Check(layer.GetUniversalAdditionalCameraData().scriptableRenderer == primary);
        Check(data.cameraStack.Count == 1 && data.cameraStack[0] == layer);
        data.SetRenderer(1);
        Check(data.scriptableRenderer == secondary);
        Check(reflection.GetUniversalAdditionalCameraData().scriptableRenderer == primary);
        Check(RenderingUtils.SupportsRenderTextureFormat(RenderTextureFormat.ARGB32));
        var original = view.targetTexture;
        var solo = new UniversalRenderPipeline.SingleCameraRequest { destination = single };
        var full = new RenderPipeline.StandardRequest { destination = stack };
        Check(solo.face == CubemapFace.Unknown && solo.slice == 0 && solo.mipLevel == 0);
        Check(full.face == CubemapFace.Unknown && full.slice == 0 && full.mipLevel == 0);
        Check(RenderPipeline.SupportsRenderRequest(view, solo));
        Check(RenderPipeline.SupportsRenderRequest(view, full));
        Check(!RenderPipeline.SupportsRenderRequest(view, new object()));
        RenderPipelineManager.beginContextRendering += BeginContext;
        RenderPipelineManager.endContextRendering += EndContext;
        RenderPipelineManager.beginCameraRendering += Begin;
        RenderPipelineManager.endCameraRendering += End;
        try
        {
            pending = single;
            RenderPipeline.SubmitRenderRequest(view, solo);
            Check(view.targetTexture == original);
            Check(trace == "[Aa]");
            data.SetRenderer(-1);
            Check(data.scriptableRenderer == primary);
            pending = stack;
            RenderPipeline.SubmitRenderRequest(view, full);
            Check(view.targetTexture == original && reflection.targetTexture == mirror);
            Check(trace == "[Aa][A*aBb]");
        }
        finally
        {
            RenderPipelineManager.beginContextRendering -= BeginContext;
            RenderPipelineManager.endContextRendering -= EndContext;
            RenderPipelineManager.beginCameraRendering -= Begin;
            RenderPipelineManager.endCameraRendering -= End;
            pending = null;
            data.SetRenderer(-1);
        }
    }
    void Start() => Evaluate();
}
