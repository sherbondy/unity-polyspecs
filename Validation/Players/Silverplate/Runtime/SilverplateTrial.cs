using System;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using Unity.Collections;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SilverplateTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
    public float[] samples = new float[3072];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public ARCameraManager manager;
    readonly System.Collections.Generic.List<ARCameraFrameEventArgs> frames = new System.Collections.Generic.List<ARCameraFrameEventArgs>();
    XRCpuImage.AsyncConversion conversion;
    bool pending;
    int luminance;
    void Remember(ARCameraFrameEventArgs frame)
    {
        frames.Clear();
        frames.Add(frame);
        if (pending || !manager.TryAcquireLatestCpuImage(out var image)) return;
        try
        {
            if (!image.FormatSupported(TextureFormat.R8) || image.width < 8 || image.height < 8) return;
            var options = new XRCpuImage.ConversionParams(image,TextureFormat.R8,XRCpuImage.Transformation.None) {
                outputDimensions = new Vector2Int(8,8)
            };
            conversion=image.ConvertAsync(options);
            pending=true;
        }
        finally { image.Dispose(); }
    }
    void ReadCompleted()
    {
        if (!pending) return;
        var state=conversion.status;
        if (state==XRCpuImage.AsyncConversionStatus.Pending || state==XRCpuImage.AsyncConversionStatus.Processing) return;
        try
        {
            if (state==XRCpuImage.AsyncConversionStatus.Ready)
            {
                var pixels=conversion.GetData<byte>();
                int sum=0;
                for(int i=0;i<pixels.Length;i++) sum+=pixels[i];
                luminance=sum/pixels.Length;
            }
        }
        finally { conversion.Dispose(); pending=false; }
    }
    void Start() { manager.frameReceived += Remember; }
    void OnDestroy()
    {
        if (manager) manager.frameReceived -= Remember;
        if (pending) conversion.Dispose();
    }

    void RecordCamera()
    {
        Note(manager.permissionGranted);
        Note((int)manager.requestedFacingDirection);
        Note((int)manager.currentFacingDirection);
        Note(manager.currentConfiguration.HasValue);
        Note(manager.TryGetIntrinsics(out var lightmeter));
        Note(lightmeter.focalLength);
        Note(manager.TryAcquireLatestCpuImage(out var image));
        Note(image.valid);
        if (image.valid) image.Dispose();
        using (var modes = manager.GetConfigurations(Allocator.Temp)) Note(modes.Length);
        Note(frames.Count); Note(luminance);
        Check(frames.Count == 0 && !manager.permissionGranted,"Unexpected camera data");
    }
    void RecordSettings()
    {
        var parameters = new XRCpuImage.ConversionParams
        {
            inputRect=new RectInt(2, 4, 8, 6), outputDimensions=new Vector2Int(4, 3),
            outputFormat=TextureFormat.RGBA32, transformation=XRCpuImage.Transformation.MirrorX
        };
        var other=parameters;
        other.transformation = XRCpuImage.Transformation.MirrorY;
        Note(parameters.Equals(other)); Note(parameters != other);
        Note((int)parameters.transformation); Note((int)other.transformation);
        Note(parameters.outputDimensions.x); Note(parameters.inputRect.y);
        Note((int)parameters.outputFormat);
        Note(default(XRCpuImage).valid);
        Note((int)default(XRCpuImage.AsyncConversion).status);
        Check(parameters != other, "Aliased crop parameters");
        var mode = new XRCameraConfiguration(IntPtr.Zero,new Vector2Int(448,336),60,Supported.Unsupported);
        Note(mode.width); Note(mode.height); Note(mode.resolution.y);
        Note(mode.framerate ?? -1); Note((int)mode.depthSensorSupported);
        var lens = new XRCameraIntrinsics(new Vector2(280,285),new Vector2(224,168),mode.resolution);
        Note(lens.focalLength); Note(lens.principalPoint); Note(lens.resolution.x);
        Check(mode.width == 448 && lens.resolution.y == 336, "Camera dimensions");
    }
    void RecordFrame()
    {
        var light=new ARLightEstimationData();
        if (stage == 2) light.averageBrightness=.25f;
        else light.averageIntensityInLumens=1000;
        light.mainLightIntensityLumens=3000;
        light.averageColorTemperature=4700;
        var frame=new ARCameraFrameEventArgs {
            lightEstimation=light, timestampNs=5147483648L,exposureDuration=.002,
            textures=new System.Collections.Generic.List<Texture2D>(),
            propertyNameIds=new System.Collections.Generic.List<int> { 51, 52 }
        };
        light.averageBrightness=.75f;
        Note(frame.lightEstimation.averageIntensityInLumens ?? -1);
        Note(frame.lightEstimation.averageBrightness ?? -1);
        Note(frame.lightEstimation.averageMainLightBrightness ?? -1);
        Note(frame.lightEstimation.averageColorTemperature ?? -1);
        Note(frame.lightEstimation.colorCorrection.HasValue);
        Note(frame.timestampNs==5147483648L);
        Note((float)(frame.exposureDuration ?? -1)); Note(frame.exposureOffset.HasValue);
        Note(frame.displayMatrix.HasValue); Note(frame.projectionMatrix.HasValue);
        Note(frame.propertyNameIds[1]);
        Note(frame.textures.Count);
        Check(frame.timestampNs.HasValue&&frame.lightEstimation.averageBrightness!=.75f,"Frame snapshot");
    }
    void Update()
    {
        if(complete)return;
        ReadCompleted();
        if(stage==0) RecordCamera();
        else if(stage==1)RecordSettings();
        else if(stage<=3)RecordFrame();
        else {
            manager.frameReceived-=Remember;
            manager.requestedFacingDirection=CameraFacingDirection.User;
            RecordCamera();
        }
        End();
        complete=stage==sections.Length;
    }
}
