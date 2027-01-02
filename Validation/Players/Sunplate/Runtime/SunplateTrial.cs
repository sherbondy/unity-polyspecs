using System;
using UnityEngine;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SunplateTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    // The exported and desktop comparisons both run in the default
    // mode. Only a separate synthetic test supplies generated pixels.
    public bool capture;
    WebCamTexture source;
    public int value, devices, frames;
    void CameraTick()
    {
        if (!source)
        {
            foreach (var device in WebCamTexture.devices)
            {
                if (device.isFrontFacing || device.availableResolutions == null) continue;
                devices++;
                if (source) continue;
                var modes=device.availableResolutions;
                if (modes.Length==0) continue;
                var first=modes[0];
                source=new WebCamTexture(device.name,first.width,first.height,30);
                source.Play();
            }
        }
        if (!source || !source.isPlaying || !source.didUpdateThisFrame || source.isDepth) return;
        var storage=new Color32[source.width*source.height];
        var pixels=source.GetPixels32(storage);
        var region=source.GetPixels(0,0,1,1);
        var p=source.GetPixel(0,0);
        Check(pixels==storage&&region[0]==p,"Pixel access");
        value=pixels[0].r+pixels[pixels.Length-1].g;
        frames++;
        source.Pause();
        source.Stop();
    }
    void OnDestroy() { if (source) Destroy(source); }

    void Record(WebCamTexture feed)
    {
        Note(feed.deviceName=="World");
        Note(feed.requestedWidth);
        Note(feed.requestedHeight);
        Note(feed.requestedFPS);
        Note(feed.isPlaying);
        Note(feed.isDepth);
        Note(feed.didUpdateThisFrame);
        Note(feed.videoRotationAngle);
        Note(feed.videoVerticallyMirrored);
        Check(!feed.isPlaying,"Unexpected camera activation");
    }
    void Update()
    {
        if (complete) return;
        if (capture) { CameraTick(); return; }
        if (stage==0) source=new WebCamTexture();
        if (stage==1)
        {
            source.deviceName="World";
            source.requestedWidth=1280;
            source.requestedHeight=720;
            source.requestedFPS=30;
        }
        if(stage>=2)
        {
            Destroy(source);
            if(stage==2) source=new WebCamTexture("World");
            if(stage==3) source=new WebCamTexture(640,360);
            if(stage==4) source=new WebCamTexture("World",640,360);
            if(stage==5) source=new WebCamTexture(320,180,60);
            if(stage==6) source=new WebCamTexture("World",320,180,60);
        }
        Record(source);
        End();
        complete=stage==sections.Length;
    }
}
