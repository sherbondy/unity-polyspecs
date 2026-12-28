using System;
using System.Collections;
using System.IO;
using UnityEngine;

// Sample all four colored tiles and the empty central strip. The client
// reads the game view after camera and UI submission, including file requests.
public sealed class PrintshopTrial : MonoBehaviour
{
    public int stage,checks,count;
    public int[] sections=new int[8];
    public float[] samples=new float[256];
    public bool complete;
    public string failure;
    string path;
    void Check(bool pass,string what){
        checks++;
        if(!pass&&string.IsNullOrEmpty(failure))failure=what;
    }
    void Record(float x)=>samples[count++]=x;
    void Sample(Texture2D shot,int x,int y,Color expected){
        var c=shot.GetPixel(x*shot.width/4,y*shot.height/4);
        Record(c.r);Record(c.g);Record(c.b);
        Check(Mathf.Abs(expected.r-c.r)<=.005f&&Mathf.Abs(expected.g-c.g)<=.005f&&Mathf.Abs(expected.b-c.b)<=.005f,
            "stage "+stage+" pixel "+x+","+y+" got "+c);
    }
    void Inspect(Texture2D shot,int scale,bool renderTarget=false){
        Check(shot&&shot.isReadable,"screenshot");
        if(!shot)return;
        Record((float)shot.width/Screen.width);Record((float)shot.height/Screen.height);
        Check(shot.width==Screen.width*scale&&shot.height==Screen.height*scale,"dimensions");
        // Metal and GL use opposite render-target UV origins. Address
        // the same screen corners in both pipelines, retaining raw RGB.
        int lower=renderTarget&&SystemInfo.graphicsUVStartsAtTop?3:1;
        Sample(shot,1,lower,Color.red);Sample(shot,3,lower,Color.green);
        Sample(shot,1,4-lower,Color.blue);Sample(shot,3,4-lower,Color.yellow);
        Sample(shot,2,2,Color.black);
        sections[stage++]=count;
        Destroy(shot);
    }
    IEnumerator Start(){
#if POLYSPECS_PRINTSHOP_PLAYER && !UNITY_EDITOR
        // The desktop capture must wait for a game frame, including
        // on first launch when Unity displays its startup screen.
        while(!UnityEngine.Rendering.SplashScreen.isFinished)yield return null;
#endif
        Screen.SetResolution(640,360,false);
        for(int i=0;i<4;i++)yield return null;
        var end=new WaitForEndOfFrame();
        yield return end;
        Inspect(ScreenCapture.CaptureScreenshotAsTexture(),1);
        yield return end;
        Inspect(ScreenCapture.CaptureScreenshotAsTexture(2),2);
        yield return end;
        Inspect(ScreenCapture.CaptureScreenshotAsTexture(ScreenCapture.StereoScreenCaptureMode.LeftEye),1);
        yield return end;
        var rt=new RenderTexture(Screen.width,Screen.height,0,RenderTextureFormat.ARGB32);
        Check(rt.Create(),"create output");
        ScreenCapture.CaptureScreenshotIntoRenderTexture(rt);
        var previous=RenderTexture.active;
        var rect=new Rect(0,0,Screen.width,Screen.height);
        try{
            RenderTexture.active=rt;
            var image=new Texture2D(rt.width,rt.height,TextureFormat.RGBA32,false);
            image.ReadPixels(rect,0,0,false);
            Inspect(image,1,true);
        }finally{
            RenderTexture.active=previous;
            rt.Release();
            Destroy(rt);
        }
        yield return end;
        var direct=new Texture2D(Screen.width,Screen.height,TextureFormat.RGBA32,false);
        RenderTexture.active=null;
        direct.ReadPixels(rect,0,0);
        RenderTexture.active=previous;
        Inspect(direct,1);
        for(int i=0;i<3;i++){
            yield return null;
            path=Path.Combine(Application.temporaryCachePath,"polyspecs-print-"+Guid.NewGuid().ToString("N")+".png");
            if(i==0)ScreenCapture.CaptureScreenshot(path);
            if(i==1)ScreenCapture.CaptureScreenshot(path,2);
            if(i==2)ScreenCapture.CaptureScreenshot(path,ScreenCapture.StereoScreenCaptureMode.LeftEye);
            for(int frame=0;frame<300&&!File.Exists(path);frame++)yield return null;
            yield return null;
            Check(File.Exists(path),"save");
            if(!File.Exists(path))yield break;
            var bytes=File.ReadAllBytes(path);
            File.Delete(path);path=null;
            var decoded=new Texture2D(2,2);
            Check(decoded.LoadImage(bytes),"png");
            Inspect(decoded,i==1?2:1);
        }
        complete=true;
    }
    void OnDestroy(){
        if(!string.IsNullOrEmpty(path)&&File.Exists(path))File.Delete(path);
    }
}
