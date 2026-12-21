using System;
using UnityEngine;
using UnityEngine.Rendering;
#if UNITY_EDITOR
using UnityEditor;
using UnityEngine.Rendering.Universal;
#endif

// Observe the game camera after URP has drawn both the normal opaque
// pass and a second pass chosen by layer. No test reads the physical view.
public sealed class OcclusionTrial : HallTrial
{
    public Camera lens;
    public RenderTexture canvas;
    public Transform strip;
    public Renderer wall;
    Texture2D readback;
    int wait;
    const int Edge=160;

#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var data=CreateRenderer(assets);
        var red=Paint(assets+"/Red",Color.red);
        var green=Paint(assets+"/Green",Color.green);
        var blue=Paint(assets+"/Blue",Color.blue);
        for(int i=0;i<=8;i++){
            var feature=ScriptableObject.CreateInstance<RenderObjects>();
            feature.name="Comparison "+(CompareFunction)i;
            var setup=feature.settings;
            setup.Event=RenderPassEvent.AfterRenderingOpaques;
            setup.filterSettings.LayerMask=1<<(8+i);
            setup.filterSettings.RenderQueueType=RenderQueueType.Opaque;
            setup.overrideMode=RenderObjects.RenderObjectsSettings.OverrideMaterialMode.Material;
            setup.overrideMaterial=red;
            setup.overrideDepthState=true;
            setup.depthCompareFunction=(CompareFunction)i;
            setup.enableWrite=false;
            data.rendererFeatures.Add(feature);
            AssetDatabase.AddObjectToAsset(feature,data);
        }
        InstallRenderer(assets,camera,data);
        camera.name="Occlusion camera";
        camera.backgroundColor=Color.black;
        camera.clearFlags=CameraClearFlags.SolidColor;
        camera.allowHDR=false;
        camera.allowMSAA=false;
        canvas=new RenderTexture(Edge,Edge,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        canvas.filterMode=FilterMode.Point;
        AssetDatabase.CreateAsset(canvas,assets+"/Occlusion.renderTexture");
        camera.targetTexture=canvas;
        camera.aspect=1;
        lens=camera;camera.enabled=false;
        wall=Patch(null,"Screen",0,Vector3.zero,new Vector3(8,8,1),green);
        strip=new GameObject("Tiles").transform;
        for(int i=0;i<=8;i++)
            Patch(strip,"Panel "+i,8+i,new Vector3(.8f*(i-4),0,1),new Vector3(.6f,2,1),blue);
    }
#endif
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++wait<6){lens.Render();return;}
            wait=0;
            if(!readback)readback=new Texture2D(Edge,Edge,TextureFormat.RGBA32,false,true);
            var previous=RenderTexture.active;
            RenderTexture.active=canvas;
            readback.ReadPixels(new Rect(0,0,Edge,Edge),0,0,false);
            RenderTexture.active=previous;
            for(int i=0;i<=8;i++){
                var center=readback.GetPixel(16+16*i,80);
                var margin=readback.GetPixel(16+16*i,120);
                Add(center);Add(margin);
                if(center.r+center.g+center.b<=.98f)
                    throw new InvalidOperationException("No color in "+i+" / "+phase+" ("+center.r+","+center.g+","+center.b+","+center.a+" vs "+margin.g+")");
                Check(center.r+center.g+center.b>.98f);
                Check(margin.g+margin.a>.98f);
            }
            if(phase==0)strip.localPosition=new Vector3(0,0,-2);
            if(phase==1)wall.enabled=false;
            if(phase==2)strip.localPosition=Vector3.zero;
            if(phase==3)wall.enabled=true;
            if(phase==4){Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
