using System;
using UnityEngine;
using UnityEngine.UI;

public sealed class MetersTrial : HallTrial
{
    public Camera lens;
    public KartMeter meter;
    public RenderTexture target;
    Texture2D pixels;
    int wait;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        lens=new GameObject("Dashboard").AddComponent<Camera>();
        lens.enabled=false;
        lens.orthographic=true;lens.orthographicSize=2;
        lens.transform.position=new Vector3(0,0,-10);
        lens.backgroundColor=Color.black;
        lens.clearFlags=CameraClearFlags.SolidColor;
        lens.allowHDR=false;lens.allowMSAA=false;
        target=new RenderTexture(128,64,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        UnityEditor.AssetDatabase.CreateAsset(target,assets+"/Gauge.renderTexture");
        lens.targetTexture=target;
        var panel=new GameObject("Gauge",typeof(RectTransform),typeof(Canvas)).GetComponent<Canvas>();
        panel.renderMode=RenderMode.WorldSpace;
        panel.worldCamera=lens;
        panel.transform.position=Vector3.zero;
        panel.transform.localScale=Vector3.one/16f;
        ((RectTransform)panel.transform).sizeDelta=new Vector2(128,64);
        var lamp=new GameObject("Meter",typeof(RectTransform),typeof(CanvasRenderer));
        lamp.transform.SetParent(panel.transform,false);
        meter=lamp.AddComponent<KartMeter>();
        meter.color=Color.green;
        meter.rectTransform.sizeDelta=new Vector2(96,32);
    }
#endif
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(++wait<7)return;
            wait=0;
            Canvas.ForceUpdateCanvases();
            var bounds=meter.GetPixelAdjustedRect();
            Add(bounds.position);Add(bounds.size);
            Add(meter.fuel);Add(meter.color);Add(meter.mainTexture.width>0);
            Add(meter.vertices);Add(meter.indices);Add(meter.builds>0);
            Check(meter.vertices==32&&meter.indices==48&&meter.builds>0);
            if(phase==3)Check(meter.resizes>0);
            if(!pixels)pixels=new Texture2D(128,64,TextureFormat.RGBA32,false,true);
            lens.Render();
            var previous=RenderTexture.active;
            RenderTexture.active=target;
            pixels.ReadPixels(new Rect(0,0,128,64),0,0,false);
            RenderTexture.active=previous;
            for(int i=0;i<8;i++){
                var c=pixels.GetPixel((int)(64+bounds.xMin+(i+.5f)*bounds.width/8),32);
                Add(c);
                Check(i<meter.fuel*8?(phase<2?c.g>.98f:c.b>.98f):c.r>.98f);
            }
            Add(pixels.GetPixel(4,8));Add(pixels.GetPixel(124,48));
            meter.resizes=meter.builds=0;
            if(phase==0){meter.fuel=.375f;meter.SetVerticesDirty();}
            else if(phase==1)meter.color=Color.blue;
            else if(phase==2)meter.rectTransform.sizeDelta=new Vector2(64,22);
            else if(phase==3){meter.fuel=.75f;meter.SetAllDirty();}
            else{Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
