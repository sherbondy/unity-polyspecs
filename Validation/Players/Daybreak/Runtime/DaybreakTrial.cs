using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DaybreakTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[4096];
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

    public Camera main, eye;
    public Skybox local;
    public Material day, night;
    public ReflectionProbe reflect;
    RenderTexture chart;
    Texture2D pixel;
    Material alternate;
    int tick;
    bool waiting;
    void Sample(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void Inspect()
    {
        Note(RenderSettings.sun==null);
        Note(RenderSettings.skybox==day); Note(RenderSettings.skybox==night);
        Note(local.material==day); Note(local.material==night);
        Note(local.enabled); Note(local.isActiveAndEnabled);
        Note((int)RenderSettings.ambientMode);
        Sample(RenderSettings.ambientSkyColor); Sample(RenderSettings.ambientLight);
        Sample(RenderSettings.ambientEquatorColor); Sample(RenderSettings.ambientGroundColor);
        Note(RenderSettings.ambientIntensity);
        Sample(RenderSettings.subtractiveShadowColor);
        Note(RenderSettings.reflectionBounces); Note(RenderSettings.reflectionIntensity);
        Note((int)RenderSettings.defaultReflectionMode);Note(RenderSettings.defaultReflectionResolution);
        Note(RenderSettings.haloStrength);Note(RenderSettings.flareStrength);Note(RenderSettings.flareFadeSpeed);
        Note(RenderSettings.fog); Note(RenderSettings.fogStartDistance); Note(RenderSettings.fogEndDistance);
        Note(RenderSettings.fogDensity); Note((int)RenderSettings.fogMode);Sample(RenderSettings.fogColor);
        Note(reflect.exposureValue);Note(reflect.intensity);Note((int)reflect.mode);
        var decoder=reflect.textureHDRDecodeValues;
        Note(decoder.x); Note(decoder.y); Note(decoder.z); Note(decoder.w);
        var probe=RenderSettings.ambientProbe;
        for(int i=0;i<3;i++)for(int j=0;j<9;j++)Note(probe[i,j]);
    }
    void ObserveCamera()
    {
        var before=RenderTexture.active;
        RenderTexture.active=chart;
        pixel.ReadPixels(new Rect(15,15,1,1),0,0,false);
        RenderTexture.active=before;
        var c=pixel.GetPixel(0,0);
        Note(c.r>.5f);Note(c.g>.5f);Note(c.b>.5f);
        Check(c.g<.25f&&((stage==8&&c.b>.5f)||(stage==9&&c.r>.5f)),"Camera sky selection");
    }
    void Update()
    {
        if(complete)return;
        tick++;
        if(waiting)
        {
            if(tick%4!=0)return;
            waiting=false;
            ObserveCamera();
            End();
            if(stage==sections.Length){complete=true;return;}
        }
        switch(stage)
        {
            case 0:
                Check(local.material==night&&RenderSettings.skybox==day,"Independent skies");
                break;
            case 1:
                RenderSettings.ambientLight=new Color(.6f,.2f,.7f,1);
                RenderSettings.ambientIntensity=1.5f;
                RenderSettings.haloStrength=.12f;RenderSettings.flareStrength=.77f;
                RenderSettings.flareFadeSpeed=2.3f;
                break;
            case 2:
                RenderSettings.ambientMode=AmbientMode.Trilight;
                RenderSettings.ambientSkyColor=new Color(.7f,.5f,.2f,1);
                RenderSettings.ambientEquatorColor=new Color(.35f,.2f,.5f,1);
                RenderSettings.ambientGroundColor=new Color(.09f,.07f,.05f,1);
                break;
            case 3:
                RenderSettings.ambientMode=AmbientMode.Custom;
                var probe=new SphericalHarmonicsL2();
                probe.AddAmbientLight(new Color(.2f,.3f,.6f));
                probe.AddDirectionalLight(Vector3.up,Color.white,1.3f);
                RenderSettings.ambientProbe=probe;
                RenderSettings.reflectionBounces=4;
                RenderSettings.reflectionIntensity=.9f;
                RenderSettings.defaultReflectionResolution=128;
                RenderSettings.subtractiveShadowColor=Color.magenta;
                break;
            case 4:
                RenderSettings.skybox=night;
                local.material=day;
                local.enabled=false;
                Check(local.material==day&&RenderSettings.skybox==night,"Reassigned skies");
                break;
            case 5:
                alternate=new Material(day);
                alternate.SetFloat("_Exposure",1.25f);
                alternate.SetFloat("_Rotation",100f);
                local.material=alternate;
                local.enabled=true;
                Note(local.material.GetFloat("_Rotation"));Note(day.GetFloat("_Rotation"));
                Note(local.material.GetFloat("_Exposure"));Note(day.GetFloat("_Exposure"));
                break;
            case 6:
                reflect.exposureValue=-2.5f;
                reflect.intensity=2.5f;
                RenderSettings.skybox=day;
                local.material=night;
                break;
            case 7:
                RenderSettings.fog=true;
                RenderSettings.fogMode=FogMode.Linear;
                RenderSettings.fogStartDistance=2;
                RenderSettings.fogEndDistance=64;
                RenderSettings.fogDensity=.09f;
                RenderSettings.fogColor=Color.cyan;
                break;
            case 8:
                RenderSettings.fog=false;
                RenderSettings.ambientMode=AmbientMode.Skybox;
                DynamicGI.UpdateEnvironment();
                chart=new RenderTexture(32,32,16,RenderTextureFormat.ARGB32);
                pixel=new Texture2D(1,1,TextureFormat.RGBA32,false);
                eye.targetTexture=chart;
                eye.Render();
                waiting=true;return;
            case 9:
                local.enabled=false;
                eye.Render();
                waiting=true;return;
        }
        Inspect();
        End();
    }
}
