using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SolsticeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[30000];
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

    const GraphicsFormat format = GraphicsFormat.R8G8B8A8_UNorm;
    RenderTexture cube;

    static RenderTexture Target(int w, int h, bool cube = false, bool chain = true)
    {
        var desc = new RenderTextureDescriptor(w,h,format,0) {
            dimension = cube ? TextureDimension.Cube : TextureDimension.Tex2D,
            useMipMap = chain, autoGenerateMips = false, mipCount = chain ? -1 : 1
        };
        var rt = new RenderTexture(desc);
        rt.filterMode = FilterMode.Point;
        rt.Create();
        return rt;
    }
    static Texture2D Map(int w, int h, bool levels = false)
    {
        var t = new Texture2D(w,h,TextureFormat.RGBA32,levels,true);
        t.wrapMode = TextureWrapMode.Clamp;
        return t;
    }

    void Start()
    {
        cube = Target(16, 16, true);
        for (int level=0;level<5;level++)
        {
            int side = 16 >> level;
            var tex = Map(side, side);
            var col = new Color32((byte)(level * 60), (byte)(255 - level*60), 64, 255);
            for (int y=0;y<side;y++)
                for(int x=0;x<side;x++) tex.SetPixel(x,y,col);
            tex.Apply();
            for(int f=0;f<6;f++) Graphics.CopyTexture(tex,0,0,cube,f,level);
            Destroy(tex);
        }
    }

    void Sweep(RenderTexture dest, FilterMode mode, float bias)
    {
        cube.filterMode=mode;
        cube.mipMapBias=bias;
        Note((int)cube.filterMode);
        Note(cube.anisoLevel);
        Note(cube.mipMapBias);
        cube.ConvertToEquirect(dest,Camera.MonoOrStereoscopicEye.Mono);
        var r=AsyncGPUReadback.Request(dest,0,format);
        r.WaitForCompletion();
        Check(!r.hasError,"Image readback");
        if (r.hasError) return;
        var pixels = r.GetData<byte>(0);
        Check(pixels.Length==r.width*r.height*4,"Surface extent");
        // Every pixel, including the final lane on odd raster dimensions.
        for(int i=0;i<pixels.Length;i+=4) Note(pixels[i]);
    }

    void Update()
    {
        if (complete) return;
        int n = stage / 2;
        int w = n == 0 ? 8 : n == 1 ? 12 : n == 2 ? 20 : 19;
        int h = n == 0 ? 4 : n == 1 ? 6 : n == 2 ? 10 : 9;
        var dest = Target(w,h,false,false);
        var original = QualitySettings.anisotropicFiltering;
        QualitySettings.anisotropicFiltering = (stage & 1) == 1 ? AnisotropicFiltering.Enable : AnisotropicFiltering.Disable;
        Note(w); Note(h); Note((int)QualitySettings.anisotropicFiltering);
        foreach (int nSamples in new [] { 0, 1, 4 })
        {
            cube.anisoLevel=nSamples;
            foreach (var filter in new [] { FilterMode.Point, FilterMode.Bilinear, FilterMode.Trilinear })
            {
                Sweep(dest,filter,0);
                Sweep(dest,filter,-1);
                Sweep(dest,filter,1);
            }
        }
        QualitySettings.anisotropicFiltering = original;
        dest.Release();
        Destroy(dest);
        End();
        complete = stage == sections.Length;
        if (complete) { cube.Release(); Destroy(cube); }
    }
}
