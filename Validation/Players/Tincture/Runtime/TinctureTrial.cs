using System;
using System.Collections.Generic;
using UnityEngine;
using RDSystem;

// Sample a private target through Unity's normal active texture and ReadPixels
// APIs. Use both VR Alchemy Lab shaders, then an independent blend and mask test.
[DefaultExecutionOrder(-1000)]
public sealed class TinctureTrial : MonoBehaviour
{
    public CustomRenderTexture surface;
    public Material flow,grade;
    public LiquidDropUpdater pulse;
    public int count, checks, stage;
    public int[] sections = new int[32];
    public float[] samples = new float[32768];
    public string failure;
    public bool complete;
    int frame;
    Texture2D image;

    void Check(bool ok, string reason)
    {
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=reason;
    }
    void Note(float n)
    {
        if(!float.IsFinite(n)&&string.IsNullOrEmpty(failure))failure="non-finite sample";
        samples[count++]=n;
    }
    void End()=>sections[stage++]=count;

    const int Side=17;
    void Awake()
    {
        Time.captureFramerate=60;
        image=new Texture2D(Side,Side,TextureFormat.RGBA32,false,true);
    }
    void Read(RenderTexture src)
    {
        var previous=RenderTexture.active;
        RenderTexture.active=src;
        image.ReadPixels(new Rect(0,0,Side,Side),0,0,false);
        RenderTexture.active=previous;
        var bytes=image.GetPixels32();
        Check(bytes.Length==Side*Side,"pixel count");
        for(int i=0;i<bytes.Length;i++){
            Note(bytes[i].r);Note(bytes[i].g);Note(bytes[i].b);Note(bytes[i].a);
        }
        End();
    }
    // Read both surfaces. The sampled texture and the working
    // target expose different images during a feedback cycle.
    void ReadPair()
    {
        var buffer=surface.GetDoubleBufferRenderTexture();
        if(frame==6)Check(buffer&&buffer.width==Side&&buffer.height==Side,"working target");
        Read(surface);
        Read(buffer);
    }
    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        frame++;
        if(frame==4){
            Check(surface.IsCreated(),"initialization");
            Check(surface.doubleBuffered,"feedback");
            Check(surface.material&&flow,"materials");
            Note((int)surface.updateMode);
            Note((int)surface.initializationMode);
            Note(surface.width);Note(surface.height);
            Note(surface.shaderPass);Note((int)surface.format);Note(surface.sRGB?1:0);
            End();
            ReadPair();
            pulse.hitPosition=new Vector2(.5f,.5f);
            pulse.hitColor=Color.red;
            pulse.simulationDuration=.1f;
            pulse.Hit();
        }
        if(frame==5||frame==6||frame==7){
            ReadPair();
            if(frame==5)Check(image.GetPixel(8,8).a>.9f,"radial center");
            if(frame==6)Check(image.GetPixel(8,8).r>.9f,"feedback");
        }
        if(frame==18){
            surface.material=flow;
            surface.shaderPass=0;
            surface.initializationColor=Color.clear;
            surface.Initialize();
            var zone=new CustomRenderTextureUpdateZone{
                updateZoneCenter=new Vector3(8.5f,8.5f,.5f),updateZoneSize=new Vector3(5,5,1),
                rotation=0,needSwap=true,passIndex=0
            };
            surface.updateZoneSpace=CustomRenderTextureUpdateZoneSpace.Pixel;
            surface.SetUpdateZones(new[]{zone});
            var selected=new List<CustomRenderTextureUpdateZone>();
            surface.GetUpdateZones(selected);
            Check(selected.Count==1&&selected[0].needSwap&&selected[0].updateZoneSize.x==5,"update region");
            surface.Update();
        }
        if(frame==19){
            ReadPair();
            var center=image.GetPixel(8,8);
            Check(center.b>.15f&&center.a>.9f&&image.GetPixel(0,0).a==0,"pixel rectangle");
            surface.ClearUpdateZones();
            surface.Update(2);
        }
        if(frame==20){
            ReadPair();
            Check(image.GetPixel(0,0).a>.9f,"clear zones");
            surface.initializationColor=new Color(.2f,.4f,.6f,.8f);
            surface.Initialize();
        }
        if(frame==21){
            ReadPair();
            Check(Mathf.Abs(image.GetPixel(0,0).a-.8f)<.01f,"reinitialize");
            surface.material=grade;
            surface.shaderPass=0;
            surface.Update();
        }
        if(frame>=22&&frame<=27){
            ReadPair();
            if(frame==27){
                complete=string.IsNullOrEmpty(failure);
                return;
            }
            if(frame==22)surface.shaderPass=1;
            else if(frame==26)surface.shaderPass=3;
            else{
                surface.shaderPass=2;
                grade.SetFloat("_ReadFactor",frame==23?5:1);
                grade.SetFloat("_KeepFactor",frame==23?10:1);
                grade.SetFloat("_Channels",frame==23?13:15);
                grade.SetFloat("_Operation",frame==23?0:frame==24?3:2);
            }
            surface.Update();
        }
    }
}
