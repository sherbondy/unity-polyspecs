#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
using D = UnityEngine.Device;

// Query the host as a game would when picking its quality and UI settings.
// The external observers see only check counts and the first failure label.
public sealed class GaugeTrial : MonoBehaviour
{
    public int stage, checks;
    public string failure;
    public bool complete;
    public int[] counts = new int[5];

    int oldRate, messages;
    readonly List<DisplayInfo> panels = new List<DisplayInfo>();

    void Check(bool ok, string label)
    {
        ++checks;
        if (!ok && string.IsNullOrEmpty(failure)) failure = label;
    }
    void DidLog(string text, string stack, LogType type)
    {
        if (text == "Gauge ready" && type == LogType.Log) messages++;
    }

    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        switch (stage)
        {
            case 0: Session(); break;
            case 1: Display(); break;
            case 2: Geometry(); break;
            case 3: Targets(); break;
            case 4: Resume(); break;
        }
        counts[stage++] = checks;
        complete = stage == counts.Length;
    }

    void Session()
    {
        Check(Application.isPlaying && D.Application.isPlaying, "play");
        Check(!Application.isEditor && !D.Application.isEditor, "player");
        Check(Application.platform == D.Application.platform, "platform");
        Check(Application.isMobilePlatform == D.Application.isMobilePlatform, "mobile");
        Check(Application.isConsolePlatform == D.Application.isConsolePlatform, "console");
        Check(Application.sandboxType == D.Application.sandboxType, "sandbox");
        Check(Application.installMode == D.Application.installMode, "install");
        Check(Application.genuineCheckAvailable == D.Application.genuineCheckAvailable, "license query");
        Check(Application.identifier == D.Application.identifier, "identifier");
        Check(Application.version == D.Application.version, "version");
        Check(Application.productName == D.Application.productName, "title");
        Check(Application.unityVersion == D.Application.unityVersion, "engine");
        Check(Application.systemLanguage == D.Application.systemLanguage, "language");
        Check(Application.persistentDataPath == D.Application.persistentDataPath, "save path");
        Check(Application.temporaryCachePath == D.Application.temporaryCachePath, "cache");
        Check(!D.Application.exitCancellationToken.IsCancellationRequested, "token");
        Check(SystemInfo.deviceType == D.SystemInfo.deviceType, "device");
        Check(SystemInfo.operatingSystemFamily == D.SystemInfo.operatingSystemFamily, "os");
        Check(SystemInfo.supportsAudio == D.SystemInfo.supportsAudio, "sound");
        Check(SystemInfo.supportsRendering == D.SystemInfo.supportsRendering, "graphics");
        Check(SystemInfo.supportsGyroscope == D.SystemInfo.supportsGyroscope, "gyroscope");
        Check(SystemInfo.supportsVibration == D.SystemInfo.supportsVibration, "vibration");
        float battery = D.SystemInfo.batteryLevel;
        Check(battery == -1 || battery >= 0 && battery <= 1, "power range");
        Check(Mathf.Abs(SystemInfo.batteryLevel - battery) <= 0.01f, "power");
        Check(SystemInfo.batteryStatus == D.SystemInfo.batteryStatus, "charging");
        oldRate = D.Application.targetFrameRate;
        D.Application.targetFrameRate = 60;
        D.Application.logMessageReceived += DidLog;
        Debug.Log("Gauge ready");
        Application.logMessageReceived -= DidLog;
        Debug.Log("Gauge ready");
    }

    void Display()
    {
        Check(messages == 1, "subscription");
        Check(Application.targetFrameRate == 60, "frame rate");
        Check(D.Screen.width == Screen.width && D.Screen.height == Screen.height, "window");
        Check(D.Screen.dpi == Screen.dpi, "density");
        Check(D.Screen.safeArea == Screen.safeArea, "insets");
        Check(D.Screen.mainWindowPosition.Equals(Screen.mainWindowPosition), "origin");
        Check(D.Screen.currentResolution.Equals(Screen.currentResolution), "mode");
        Check(D.Screen.currentBackbufferMSAASamples == Screen.currentBackbufferMSAASamples, "samples");
        Check(D.Screen.msaaSamples == Screen.msaaSamples, "requested samples");
        Check(D.Screen.currentSwapChainPreTransform == Screen.currentSwapChainPreTransform, "rotation");
        var main = D.Screen.mainWindowDisplayInfo;
        Check(main.Equals(Screen.mainWindowDisplayInfo), "main");
        Screen.GetDisplayLayout(panels);
        int n = panels.Count;
        Check(n > 0, "displays");
        bool found = false;
        for (int i = 0; i < n; i++) if (panels[i].Equals(main)) found = true;
        Check(found, "active panel");
        var copy = main;
        copy.workArea = new RectInt(1, 2, 3, 4);
        Check(!main.Equals(copy), "layout copy");
        D.Screen.GetDisplayLayout(panels);
        Check(panels.Count == n, "replace");
        DisplayInfo.GetLayout(panels);
        Check(panels.Count == n, "refresh");
        // The Mac player rejects this property. A Lens exposes one
        // presentation mode for its virtual display. Exercise the query on
        // both targets, including consistency across two struct reads.
        try
        {
            var modes = main.resolutions;
            var again = Screen.mainWindowDisplayInfo.resolutions;
            Check(Application.platform != RuntimePlatform.OSXPlayer &&
                modes.Length == 1 && again.Length == 1 && modes[0].Equals(again[0]) &&
                modes[0].Equals(Screen.currentResolution), "display mode");
        }
        catch (NotSupportedException)
        {
            Check(Application.platform == RuntimePlatform.OSXPlayer, "unsupported modes");
        }
    }

    void Geometry()
    {
        Check(SystemInfo.maxGraphicsBufferSize == D.SystemInfo.maxGraphicsBufferSize, "buffer budget");
        Check(SystemInfo.maxComputeWorkGroupSize == D.SystemInfo.maxComputeWorkGroupSize, "work group");
        Check(SystemInfo.supportsComputeShaders == D.SystemInfo.supportsComputeShaders, "compute");
        Check(SystemInfo.supportsSetConstantBuffer == D.SystemInfo.supportsSetConstantBuffer, "constants");
        Check(SystemInfo.constantBufferOffsetAlignment == D.SystemInfo.constantBufferOffsetAlignment, "alignment");
        Check(SystemInfo.maxConstantBufferSize == D.SystemInfo.maxConstantBufferSize, "uniform range");
        Check(SystemInfo.supportsInstancing == D.SystemInfo.supportsInstancing, "instances");
        Check(SystemInfo.supports32bitsIndexBuffer == D.SystemInfo.supports32bitsIndexBuffer, "indices");
        Check(SystemInfo.supportsHardwareQuadTopology == D.SystemInfo.supportsHardwareQuadTopology, "quads");
        Check(SystemInfo.supportsGeometryShaders == D.SystemInfo.supportsGeometryShaders, "geometry");
        Check(SystemInfo.supportsTessellationShaders == D.SystemInfo.supportsTessellationShaders, "tessellation");
        Check(SystemInfo.supportsIndirectArgumentsBuffer == D.SystemInfo.supportsIndirectArgumentsBuffer, "indirect");
        Check(SystemInfo.supportsMultiview == D.SystemInfo.supportsMultiview, "multiview");
        Check(SystemInfo.supportsRayTracing == D.SystemInfo.supportsRayTracing, "ray tracing");
        for (int i = 0; i <= (int)VertexAttributeFormat.SInt32; i++)
        {
            var format = (VertexAttributeFormat)i;
            for (int dim = 1; dim <= 4; dim++)
                Check(SystemInfo.SupportsVertexAttributeFormat(format, dim) ==
                    D.SystemInfo.SupportsVertexAttributeFormat(format, dim), "attribute");
        }
        Check(D.SystemInfo.SupportsVertexAttributeFormat(VertexAttributeFormat.Float32, 3), "position");
    }

    void Targets()
    {
        Check(SystemInfo.maxTextureSize > 0 && SystemInfo.maxTextureSize == D.SystemInfo.maxTextureSize, "size");
        Check(SystemInfo.npotSupport == D.SystemInfo.npotSupport, "npot");
        Check(SystemInfo.supportedRenderTargetCount == D.SystemInfo.supportedRenderTargetCount, "attachments");
        Check(SystemInfo.supports3DTextures == D.SystemInfo.supports3DTextures, "volume");
        Check(SystemInfo.supports2DArrayTextures == D.SystemInfo.supports2DArrayTextures, "array");
        Check(SystemInfo.supportsAsyncGPUReadback == D.SystemInfo.supportsAsyncGPUReadback, "readback");
        Check(SystemInfo.supportsTextureWrapMirrorOnce == D.SystemInfo.supportsTextureWrapMirrorOnce, "wrap");
        Check(SystemInfo.supportsDynamicResolution == D.SystemInfo.supportsDynamicResolution, "resize");
        Check(SystemInfo.supportsAnisotropicFilter == D.SystemInfo.supportsAnisotropicFilter, "filter");
        Check(SystemInfo.supportsVariableRateShading == D.SystemInfo.supportsVariableRateShading, "shading");
        const RenderTextureFormat rt = RenderTextureFormat.ARGB32;
        Check(SystemInfo.SupportsTextureFormat(TextureFormat.RGBA32) == D.SystemInfo.SupportsTextureFormat(TextureFormat.RGBA32), "sample");
        Check(SystemInfo.SupportsRenderTextureFormat(rt) == D.SystemInfo.SupportsRenderTextureFormat(rt), "draw");
        Check(SystemInfo.SupportsBlendingOnRenderTextureFormat(rt) == D.SystemInfo.SupportsBlendingOnRenderTextureFormat(rt), "blend");
        Check(SystemInfo.SupportsRandomWriteOnRenderTextureFormat(rt) == D.SystemInfo.SupportsRandomWriteOnRenderTextureFormat(rt), "random write");
        Check(SystemInfo.GetGraphicsFormat(DefaultFormat.LDR) == D.SystemInfo.GetGraphicsFormat(DefaultFormat.LDR), "ldr");
        const GraphicsFormat f = GraphicsFormat.R8G8B8A8_UNorm;
        const GraphicsFormatUsage usage = GraphicsFormatUsage.Render;
        Check(SystemInfo.IsFormatSupported(f, usage) && D.SystemInfo.IsFormatSupported(f, usage), "rgba");
        Check(SystemInfo.GetCompatibleFormat(f, usage) == D.SystemInfo.GetCompatibleFormat(f, usage), "fallback");
        Check(SystemInfo.GetTiledRenderTargetStorageSize(f, 1) == D.SystemInfo.GetTiledRenderTargetStorageSize(f, 1), "storage");
        Check(SystemInfo.SupportsTypedUAVShaderLoadStoreOnGraphicsFormat(f, true) ==
            D.SystemInfo.SupportsTypedUAVShaderLoadStoreOnGraphicsFormat(f, true), "load");
        Check(SystemInfo.SupportsTypedUAVShaderLoadStoreOnGraphicsFormat(f, false) ==
            D.SystemInfo.SupportsTypedUAVShaderLoadStoreOnGraphicsFormat(f, false), "store");
        var desc = new RenderTextureDescriptor(128, 128, rt, 0) { msaaSamples = 4 };
        int samples = D.SystemInfo.GetRenderTextureSupportedMSAASampleCount(desc);
        Check(samples == SystemInfo.GetRenderTextureSupportedMSAASampleCount(desc), "multisampling");
        Check(samples == 1 || samples == 2 || samples == 4, "supported count");
    }

    void Resume()
    {
        Application.targetFrameRate = oldRate;
        Check(D.Application.targetFrameRate == oldRate, "restore");
        Check(!Application.exitCancellationToken.IsCancellationRequested, "running");
    }
}
#endif
