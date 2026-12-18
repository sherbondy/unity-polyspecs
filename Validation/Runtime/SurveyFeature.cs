using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

// Queue in a deliberately different order. Verify both ties and the
// separation between recording a raster pass and executing its commands.
public sealed class SurveyFeature:ScriptableRendererFeature
{
    public Color finish=Color.yellow;
    public int slot=4;
    [NonSerialized] public List<int> log=new List<int>();
    public void Add(int value){if(log.Count<512)log.Add(value);}
    sealed class Stage:ScriptableRenderPass
    {
        readonly SurveyFeature owner;
        readonly int id;
        public Stage(SurveyFeature owner,int id,RenderPassEvent evt)
        {
            this.owner=owner;this.id=id;
            renderPassEvent=evt;
            requiresIntermediateTexture=true;
        }
        sealed class PassData
        {
            public SurveyFeature owner;
            public int id;
            public Color tint;
        }
        public override void RecordRenderGraph(RenderGraph graph,ContextContainer frameData)
        {
            owner.Add(100+id);
            var camera=frameData.Get<UniversalCameraData>();
            var colors=frameData.Get<UniversalResourceData>();
            owner.Add(camera.cameraTargetDescriptor.width);
            owner.Add(camera.cameraTargetDescriptor.height);
            owner.Add(camera.isSceneViewCamera?1:0);
            owner.Add(camera.camera.cameraType==CameraType.Game?1:0);
            owner.Add(colors.activeColorTexture.IsValid()?1:0);
            var descriptor=camera.cameraTargetDescriptor;
            descriptor.depthBufferBits=0;
            descriptor.msaaSamples=1;
            var texture=new TextureDesc(descriptor);
            texture.clearBuffer=false;
            owner.Add((int)texture.depthBufferBits);
            owner.Add((int)texture.colorFormat);
            var dimensions=texture.CalculateFinalDimensions();
            owner.Add(dimensions.x);
            owner.Add(dimensions.y);
            var next=new TextureDesc(dimensions.x,dimensions.y);
            next.colorFormat=texture.colorFormat;
            next.name="Custom";
            var output=TextureHandle.nullHandle;
            graph.CreateTextureIfInvalid(next,ref output);
            next.width=17;
            graph.CreateTextureIfInvalid(next,ref output);
            var info=graph.GetRenderTargetInfo(output);
            owner.Add(info.width);
            owner.Add(info.height);
            owner.Add((int)info.format);
            owner.Add(info.msaaSamples);
            var duplicate=graph.CreateTexture(output,"Blank",true);
            owner.Add(duplicate.GetDescriptor(graph).clearBuffer?1:0);
            using (var b=graph.AddRasterRenderPass<PassData>("Signal "+id,out var data))
            {
                data.owner=owner;data.id=id;
                data.tint=id==3?owner.finish:id==2?Color.red:Color.green;
                b.SetRenderAttachment(colors.activeColorTexture,0,AccessFlags.Write);
                b.AllowPassCulling(false);
                b.SetRenderFunc<PassData>((pass,context)=>{
                    pass.owner.Add(200+pass.id);
                    context.cmd.ClearRenderTarget(RTClearFlags.Color,pass.tint,1f,0);
                });
            }
        }
#if !UNITY_6000_4_OR_NEWER
#pragma warning disable CS0618,CS0672
        public override void OnCameraSetup(CommandBuffer cmd,ref RenderingData renderingData){owner.Add(300+id);}
        public override void Configure(CommandBuffer cmd,RenderTextureDescriptor desc){owner.Add(400+id);}
        public override void Execute(ScriptableRenderContext context,ref RenderingData renderingData)
        {
            owner.Add(500+id);
            var cmd=CommandBufferPool.Get("Sample clear");
            cmd.ClearRenderTarget(false,true,id==3?Color.green:id==2?Color.red:owner.finish);
            context.ExecuteCommandBuffer(cmd);
            CommandBufferPool.Release(cmd);
        }
        public override void OnCameraCleanup(CommandBuffer cmd){owner.Add(600+id);}
        public override void OnFinishCameraStackRendering(CommandBuffer cmd){owner.Add(700+id);}
#pragma warning restore CS0618,CS0672
#endif
    }
    Stage first,last,tied;
    public override void Create()
    {
        first=new Stage(this,1,RenderPassEvent.AfterRenderingOpaques);
        tied=new Stage(this,2,RenderPassEvent.AfterRenderingOpaques);
        last=new Stage(this,3,RenderPassEvent.AfterRenderingTransparents);
    }
    public override void OnCameraPreCull(ScriptableRenderer renderer,in CameraData cameraData)
    {
        if(cameraData.cameraType==CameraType.Game)Add(1);
    }
    public override void AddRenderPasses(ScriptableRenderer renderer,ref RenderingData renderingData)
    {
        if(renderingData.cameraData.cameraType!=CameraType.Game)return;
        Add(2);
        Add((int)renderingData.cameraData.renderType);
        Add(renderingData.cameraData.cameraTargetDescriptor.width);
        Add(renderingData.cameraData.cameraTargetDescriptor.height);
        Add(renderingData.cameraData.camera.orthographic?1:0);
        Add(renderingData.cameraData.renderer==renderer?1:0);
        Add(renderingData.cameraData.resolveFinalTarget?1:0);
        var camera=renderingData.cameraData.camera;
        if(camera.TryGetCullingParameters(false,out var p))
        {
            Add((int)p.cullingMask);
            Add(p.isOrthographic?1:0);
            Add(p.cullingPlaneCount);
            Add(Mathf.RoundToInt(p.origin.z*100));
            Add(Mathf.RoundToInt(p.GetLayerCullingDistance(22)));
            for(int i=0;i<p.cullingPlaneCount;i++)
            {
                var plane=p.GetCullingPlane(i);
                Add(Mathf.RoundToInt(100*plane.normal.x));
                Add(Mathf.RoundToInt(100*plane.normal.y));
                Add(Mathf.RoundToInt(100*plane.normal.z));
                Add(Mathf.RoundToInt(100*plane.distance));
            }
            var other=p;
            other.cullingMask=1u<<22;
            other.SetLayerCullingDistance(22,5);
            other.SetCullingPlane(0,new Plane(Vector3.up,3));
            Add((int)other.cullingMask);
            Add((int)p.cullingMask);
            Add(Mathf.RoundToInt(other.GetLayerCullingDistance(22)));
            Add(Mathf.RoundToInt(p.GetLayerCullingDistance(22)));
            Add(Mathf.RoundToInt(other.GetCullingPlane(0).distance*10));
            Add(Mathf.RoundToInt(p.GetCullingPlane(0).distance*10));
        }
        renderer.EnqueuePass(last);renderer.EnqueuePass(first);renderer.EnqueuePass(tied);
    }
#if !UNITY_6000_4_OR_NEWER
#pragma warning disable CS0618,CS0672
    public override void SetupRenderPasses(ScriptableRenderer renderer,in RenderingData renderingData){Add(3);}
#pragma warning restore CS0618,CS0672
#endif
}
