using System;
using System.Collections;
using UnityEngine;

// A camera and its CPU consumers share a single game tick. Moving the
// reads to the next Update would observe a different scene.
public sealed class ShuttersTrial : HallTrial
{
    public Camera sensor;
    RenderTexture original,copy;
    Texture2D result;
    int sequence,writes,cleanups,filters,faults,loops;
    bool running;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        sensor=new GameObject("Receiver").AddComponent<Camera>();
        sensor.enabled=false;
        sensor.clearFlags=CameraClearFlags.SolidColor;
        sensor.cullingMask=0;
        sensor.allowHDR=false;
        sensor.allowMSAA=false;
    }
#endif
    bool Take(Exception ex,int order){
        filters++;
        return order==1&&ex is InvalidOperationException;
    }
    void Sample(RenderTexture target,Color expected,int order){
        var old=RenderTexture.active;
        int then=Time.frameCount;
        try{
            RenderTexture.active=target;
            result.ReadPixels(new Rect(8,12,12,16),1,1,false);
            Check(RenderTexture.active==target);
            Check(Time.frameCount==then);
            for(int i=0;i<3;i++){
                Color v=result.GetPixel(1+i*5,1+i*7);
                Add(v);
                Check(Mathf.Abs(v.r-expected.r)<.002f&&Mathf.Abs(v.g-expected.g)<.002f&&
                    Mathf.Abs(v.b-expected.b)<.002f&&Mathf.Abs(v.a-expected.a)<.002f);
            }
            writes++;
            if(order==1)throw new InvalidOperationException("after");
        }catch(Exception ex) when(Take(ex,order)){
            Check(ex.Message=="after");
            faults++;
        }finally{
            RenderTexture.active=old;
            cleanups++;
        }
    }
    void Expose(int order,Color color){
        var last=RenderTexture.active;
        sensor.backgroundColor=color;
        sensor.Render();
        if(order==0)Sample(original,color,order);
        else{
            if(order==1)Graphics.CopyTexture(original,copy);
            else Graphics.Blit(original,copy);
            Sample(copy,color,order);
        }
        // Unity leaves the blit destination bound. CopyTexture leaves the old binding.
        Check((order==2?copy:last)==RenderTexture.active);
        RenderTexture.active=last;
        Check(writes==cleanups&&filters==faults);
        Add(order);Add(writes);Add(cleanups);Add(filters);Add(faults);Add(sequence);
    }
    void Run(int offset){
        int frame=Time.frameCount;
        sequence++;
        for(int i=0;i<3;i++){
            int index=(i+offset)%3;
            Expose(index,index==0?Color.red:index==1?Color.green:Color.blue);
            Check(frame==Time.frameCount);
            Mark();
        }
    }
    void Start(){
        try{
            original=new RenderTexture(48,48,24,RenderTextureFormat.ARGB32);
            copy=new RenderTexture(48,48,24,RenderTextureFormat.ARGB32);
            original.Create();copy.Create();
            sensor.targetTexture=original;
            result=new Texture2D(16,24,TextureFormat.RGBA32,false,true);
        }catch(Exception ex){Fail(ex);}
    }
    void Update(){
        if(complete||failure!=null||running||++loops<3)return;
        running=true;
        try{
            Run(0);
            StartCoroutine(Next());
        }catch(Exception ex){Fail(ex);}
    }
    IEnumerator Next(){
        yield return null;
        try{
            Run(1);
            Check(sequence==2&&writes==6&&faults==2&&cleanups==6);
            Add(true);Finish();
        }catch(Exception ex){Fail(ex);}
    }
}
