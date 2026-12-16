using System;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.XR;
using U=UnityEngine.Experimental.Rendering.GraphicsFormatUtility;

// Keep profile facts (formats and conversions) distinct from tested
// capabilities. A Lens does not inherit the desktop GPU feature set.
public sealed class GraphicsTrial:MonoBehaviour
{
    public Camera viewer;
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];

    public static void Configure(GraphicsTrial client,Camera camera)
    {
        camera.tag="MainCamera";
        camera.transform.position=new Vector3(.572f,.365f,-91.345f);
        camera.transform.rotation=Quaternion.Euler(.1f,1.4f,0);
        camera.aspect=4f/3;
        camera.fieldOfView=53;
        camera.nearClipPlane=.125f;
        client.viewer=camera;
    }

    void Add(float v){samples[count++]=v;}
    void Flag(bool v){Add(v?1:0);}
    void Text(string s){Add(s.Length);foreach(char c in s)Add(c);}
    void Vector(Vector3 v){Add(v.x);Add(v.y);Add(v.z);}
    void Matrix(Matrix4x4 m){for(int i=0;i<16;i++)Add(m[i]);checks++;}
    void Inspect(GraphicsFormat format)
    {
        Add((int)U.GetTextureFormat(format));
        Add((int)U.GetDepthBits(format));
        Flag(U.IsSRGBFormat(format));
        Flag(U.IsSwizzleFormat(format));
        Add((int)U.GetSRGBFormat(format));
        Add((int)U.GetLinearFormat(format));
        Add((int)U.GetRenderTextureFormat(format));
        Add((int)U.GetColorComponentCount(format));
        Add((int)U.GetAlphaComponentCount(format));
        Add((int)U.GetComponentCount(format));
        Text(U.GetFormatString(format));
        Flag(U.IsCompressedFormat(format));
        Flag(U.IsPackedFormat(format));
        Flag(U.Is16BitPackedFormat(format));
        Add((int)U.ConvertToAlphaFormat(format));
        Flag(U.IsAlphaOnlyFormat(format));
        Flag(U.IsAlphaTestFormat(format));
        Flag(U.HasAlphaChannel(format));
        Flag(U.IsDepthFormat(format));
        Flag(U.IsStencilFormat(format));
        Flag(U.IsDepthStencilFormat(format));
        Flag(U.IsIEEE754Format(format));
        Flag(U.IsFloatFormat(format));
        Flag(U.IsHalfFormat(format));
        Flag(U.IsUnsignedFormat(format));
        Flag(U.IsSignedFormat(format));
        Flag(U.IsNormFormat(format));
        Flag(U.IsUNormFormat(format));
        Flag(U.IsSNormFormat(format));
        Flag(U.IsIntegerFormat(format));
        Flag(U.IsUIntFormat(format));
        Flag(U.IsSIntFormat(format));
        Flag(U.IsXRFormat(format));
        Flag(U.IsDXTCFormat(format));
        Flag(U.IsRGTCFormat(format));
        Flag(U.IsBPTCFormat(format));
        Flag(U.IsBCFormat(format));
        Flag(U.IsPVRTCFormat(format));
        Flag(U.IsETCFormat(format));
        Flag(U.IsEACFormat(format));
        Flag(U.IsASTCFormat(format));
        Flag(U.IsHDRFormat(format));
        Add((int)U.GetSwizzleR(format));
        Add((int)U.GetSwizzleG(format));
        Add((int)U.GetSwizzleB(format));
        Add((int)U.GetSwizzleA(format));
        Add((int)U.GetBlockSize(format));
        Add((int)U.GetBlockWidth(format));
        Add((int)U.GetBlockHeight(format));
        Add(U.ComputeMipmapSize(6,5,format));
        Add(U.ComputeMipmapSize(6,5,4,format));
        foreach(int levels in new[]{-1,0,1,2,4,6}){
            Add(U.ComputeMipChainSize(6,5,format,levels));
            Add(U.ComputeMipChainSize(6,5,4,format,levels));
        }
        checks++;
    }

    void Inspect(TextureFormat format)
    {
        Flag(U.IsSwizzleFormat(format));
        Add((int)U.GetColorComponentCount(format));
        Add((int)U.GetAlphaComponentCount(format));
        Add((int)U.GetComponentCount(format));
        Text(U.GetFormatString(format));
        Flag(U.IsCompressedFormat(format));
        Flag(U.IsPackedFormat(format));
        Flag(U.Is16BitPackedFormat(format));
        Add((int)U.ConvertToAlphaFormat(format));
        Flag(U.IsAlphaOnlyFormat(format));
        Flag(U.IsAlphaTestFormat(format));
        Flag(U.HasAlphaChannel(format));
        Flag(U.IsUnsignedFormat(format));
        Flag(U.IsSignedFormat(format));
        Flag(U.IsDXTCFormat(format));
        Flag(U.IsRGTCFormat(format));
        Flag(U.IsBPTCFormat(format));
        Flag(U.IsBCFormat(format));
        Flag(U.IsPVRTCFormat(format));
        Flag(U.IsETCFormat(format));
        Flag(U.IsEACFormat(format));
        Flag(U.IsASTCFormat(format));
        Flag(U.IsHDRFormat(format));
        Flag(U.IsCrunchFormat(format));
        Add((int)U.GetSwizzleR(format));
        Add((int)U.GetSwizzleG(format));
        Add((int)U.GetSwizzleB(format));
        Add((int)U.GetSwizzleA(format));
        Add((int)U.GetBlockSize(format));
        Add((int)U.GetBlockWidth(format));
        Add((int)U.GetBlockHeight(format));
        Add((int)U.GetGraphicsFormat(format,true));Add((int)U.GetGraphicsFormat(format,false));
        Add(U.ComputeMipmapSize(7,13,format));
        Add(U.ComputeMipmapSize(7,13,3,format));
        Add(U.ComputeMipChainSize(7,13,format,3));
        Add(U.ComputeMipChainSize(7,13,3,format,-1));
        checks++;
    }

    void Describe(RenderTextureDescriptor d)
    {
        Add(d.width);Add(d.height);Add(d.volumeDepth);Add(d.depthBufferBits);
        Add((int)d.colorFormat);Add((int)d.graphicsFormat);Add((int)d.depthStencilFormat);
        Add((int)d.stencilFormat);Flag(d.sRGB);Add(d.mipCount);Add(d.msaaSamples);
        Add((int)d.dimension);Add((int)d.shadowSamplingMode);Add((int)d.vrUsage);
        Add((int)d.flags);Add((int)d.memoryless);Flag(d.useMipMap);Flag(d.autoGenerateMips);
        Flag(d.enableRandomWrite);Flag(d.bindMS);Flag(d.useDynamicScale);
        Flag(d.useDynamicScaleExplicit);Flag(d.enableShadingRate);checks++;
    }

    void Profile()
    {
        foreach(var f in new[]{GraphicsFormat.R8G8B8A8_UNorm,GraphicsFormat.R8G8B8A8_SRGB,
            GraphicsFormat.R16G16B16A16_SFloat,GraphicsFormat.R32_UInt,GraphicsFormat.R8_SNorm,
            GraphicsFormat.B8G8R8A8_UNorm,GraphicsFormat.RGBA_DXT5_UNorm,GraphicsFormat.RGBA_ASTC6X6_SRGB,
            GraphicsFormat.D32_SFloat_S8_UInt})Inspect(f);
        foreach(var f in new[]{TextureFormat.RGBA32,TextureFormat.Alpha8,TextureFormat.RGB565,TextureFormat.RGHalf,
            TextureFormat.RGBAFloat,TextureFormat.DXT1,TextureFormat.DXT5,TextureFormat.BC4,TextureFormat.ASTC_8x8})Inspect(f);
        foreach(var f in new[]{RenderTextureFormat.ARGB32,RenderTextureFormat.Default,RenderTextureFormat.ARGBHalf,
            RenderTextureFormat.RFloat,RenderTextureFormat.RGB565,RenderTextureFormat.RGInt}){
            Add((int)U.GetGraphicsFormat(f,false));Add((int)U.GetGraphicsFormat(f,true));
            Add((int)U.GetGraphicsFormat(f,RenderTextureReadWrite.Default));
            Add((int)U.GetGraphicsFormat(f,RenderTextureReadWrite.Linear));
            Add((int)U.GetGraphicsFormat(f,RenderTextureReadWrite.sRGB));checks++;
        }
        foreach(int bits in new[]{0,1,8,16,24,32}){
            Add((int)U.GetDepthStencilFormat(bits));Add((int)U.GetDepthStencilFormat(bits,0));
            Add((int)U.GetDepthStencilFormat(bits,8));checks++;
        }
        Flag(SystemInfo.SupportsTextureFormat(TextureFormat.RGBA32));
        Flag(SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGB32));
        Flag(SystemInfo.SupportsBlendingOnRenderTextureFormat(RenderTextureFormat.ARGB32));
        var usage=GraphicsFormatUsage.Sample|GraphicsFormatUsage.Render;
        Flag(SystemInfo.IsFormatSupported(GraphicsFormat.R8G8B8A8_UNorm,usage));
        Add((int)SystemInfo.GetCompatibleFormat(GraphicsFormat.R8G8B8A8_UNorm,usage));
        Add((int)SystemInfo.GetGraphicsFormat(DefaultFormat.LDR));checks++;
    }

    void Descriptors()
    {
        Describe(new RenderTextureDescriptor(64,48));
        Describe(new RenderTextureDescriptor(13,27,RenderTextureFormat.ARGB32));
        Describe(new RenderTextureDescriptor(33,23,RenderTextureFormat.DefaultHDR,16));
        Describe(new RenderTextureDescriptor(17,29,RenderTextureFormat.ARGB32,24,3));
        Describe(new RenderTextureDescriptor(31,21,RenderTextureFormat.ARGB32,8,4,RenderTextureReadWrite.sRGB));
        Describe(new RenderTextureDescriptor(17,29,GraphicsFormat.B8G8R8A8_SRGB,32));
        Describe(new RenderTextureDescriptor(17,29,GraphicsFormat.R8G8B8A8_UNorm,0,2));
        Describe(new RenderTextureDescriptor(17,29,GraphicsFormat.R8G8B8A8_SRGB,GraphicsFormat.D16_UNorm));
        var d=new RenderTextureDescriptor(37,57,GraphicsFormat.R16G16B16A16_SFloat,GraphicsFormat.D32_SFloat_S8_UInt,4);
        Describe(d);
        d.width=41;d.height=25;d.volumeDepth=2;d.dimension=TextureDimension.Tex2DArray;
        d.vrUsage=VRTextureUsage.TwoEyes;d.memoryless=RenderTextureMemoryless.Depth;
        d.useMipMap=true;d.autoGenerateMips=false;d.enableRandomWrite=true;d.bindMS=true;
        d.useDynamicScale=true;d.useDynamicScaleExplicit=true;d.msaaSamples=4;
        d.enableShadingRate=true;d.stencilFormat=GraphicsFormat.R8_UInt;
        Describe(d);
        d.colorFormat=RenderTextureFormat.ARGB32;d.sRGB=true;d.depthBufferBits=16;
        d.shadowSamplingMode=ShadowSamplingMode.None;d.mipCount=-1;Describe(d);
        d.graphicsFormat=GraphicsFormat.R8G8B8A8_UNorm;d.depthStencilFormat=GraphicsFormat.None;Describe(d);
        var rt=RenderTexture.GetTemporary(16,12,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        try{Describe(rt.descriptor);}finally{RenderTexture.ReleaseTemporary(rt);}
    }

    void Cameras()
    {
        Flag(viewer.stereoEnabled);Add((int)viewer.stereoActiveEye);Add((int)viewer.actualRenderingPath);
        Add(ScalableBufferManager.widthScaleFactor);Add(ScalableBufferManager.heightScaleFactor);
        var eye=Camera.StereoscopicEye.Left;
        Matrix(viewer.GetStereoViewMatrix(eye));Matrix(viewer.GetStereoProjectionMatrix(eye));
        viewer.SetStereoProjectionMatrix(eye,Matrix4x4.Scale(new Vector3(1,2,3)));
        viewer.SetStereoViewMatrix(eye,Matrix4x4.Translate(new Vector3(5,6,7)));
        viewer.CopyStereoDeviceProjectionMatrixToNonJittered(eye);
        Matrix(viewer.GetStereoProjectionMatrix(eye));Matrix(viewer.GetStereoNonJitteredProjectionMatrix(eye));
        Matrix(viewer.GetStereoViewMatrix(eye));Matrix(viewer.GetStereoViewMatrix(Camera.StereoscopicEye.Right));
        viewer.ResetStereoProjectionMatrices();viewer.ResetStereoViewMatrices();
        Matrix(viewer.GetStereoProjectionMatrix(eye));Matrix(viewer.GetStereoViewMatrix(eye));
        Flag(XRSettings.enabled);Flag(XRSettings.isDeviceActive);Flag(XRSettings.showDeviceView);
        Add(XRSettings.eyeTextureWidth);Add(XRSettings.eyeTextureHeight);
        Add(XRSettings.eyeTextureResolutionScale);Add(XRSettings.occlusionMaskScale);
        Add(XRSettings.renderViewportScale);Flag(XRSettings.useOcclusionMesh);
        Add((int)XRSettings.gameViewRenderMode);Add((int)XRSettings.deviceEyeTextureDimension);
        Add((int)XRSettings.stereoRenderingMode);Text(XRSettings.loadedDeviceName);
        Add(XRSettings.supportedDevices.Length);Describe(XRSettings.eyeTextureDesc);
        foreach(float x in new[]{0f,.3f,.5f,.91f,1f}){
            var r=viewer.ViewportPointToRay(new Vector3(x,1-x,0));
            Vector(r.origin);Vector(r.direction);checks++;
        }
        viewer.transform.position+=new Vector3(.15f,-.25f,2f);
        viewer.fieldOfView=72;
        var ray=viewer.ViewportPointToRay(new Vector3(.2f,.6f,0));Vector(ray.origin);Vector(ray.direction);checks++;
    }

    void Fog()
    {
        RenderSettings.fogStartDistance=2;RenderSettings.fogEndDistance=110;
        RenderSettings.fogDensity=.01f;RenderSettings.fogColor=new Color(.19f,.57f,.8f,.4f);
        RenderSettings.fog=true;
        foreach(var mode in new[]{FogMode.Exponential,FogMode.ExponentialSquared,FogMode.Linear}){
            RenderSettings.fogMode=mode;
            Flag(RenderSettings.fog);Add((int)RenderSettings.fogMode);
            var c=RenderSettings.fogColor;Add(c.r);Add(c.g);Add(c.b);Add(c.a);
            Add(RenderSettings.fogDensity);Add(RenderSettings.fogStartDistance);Add(RenderSettings.fogEndDistance);
            checks++;
        }
    }

    void Start()
    {
        try{Profile();Descriptors();Cameras();Fog();complete=true;}
        catch(Exception e){failure=e.Message;}
    }
}
