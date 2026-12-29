using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PanoramaTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[36];
    public float[] samples = new float[14000];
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
    Texture2D tile, wide, input;
    Texture2DArray array;
    RenderTexture first, second, sky, view;
    CommandBuffer buffer;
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
    void Paint(Texture2D t, int seed)
    {
        for(int y=0;y<t.height;y++)
            for(int x=0;x<t.width;x++)
                t.SetPixel(x,y,new Color32((byte)(seed+10),(byte)(8+32*x),(byte)(12+32*y),255));
        t.Apply();
    }
    void Read(Texture t, int mip = 0, int layer = 0, int stride = 1)
    {
        var r = AsyncGPUReadback.Request(t,mip,format);
        r.WaitForCompletion();
        Check(!r.hasError,"Image readback");
        if (r.hasError) return;
        Note(r.width); Note(r.height); Note(r.layerCount);
        var pixels = r.GetData<byte>(layer);
        Check(pixels.Length==r.width*r.height*4,"RGBA surface extent");
        for (int i=0;i<pixels.Length;i+=4*stride)
            for(int k=0;k<4;k++) Note(pixels[i+k]/255f);
    }
    void Faces(int phase)
    {
        for(int f=0;f<6;f++)
        {
            Paint(input,phase+f*20);
            Graphics.CopyTexture(input,0,0,sky,f,0);
        }
    }
    void Update()
    {
        if(complete)return;
        switch(stage)
        {
            case 0:
                buffer=new CommandBuffer();
                wide=Map(8,4,true);
                tile=Map(4,2);
                Paint(wide,200);Paint(tile,6);
                tile.SetPixel(0,0,Color.red);
                wide.SetPixel(2,1,Color.green);
                Note(tile.GetPixel(0,0).r); Note(wide.GetPixel(2,1).g);
                Read(tile); Read(wide);
                break;
            case 1:
                tile.filterMode=FilterMode.Bilinear;
                Note(Graphics.ConvertTexture(tile,wide));
                Read(wide); Read(wide,1);Read(wide,2);Read(wide,3);
                Note(wide.GetPixel(2,1).g);
                break;
            case 2:
                tile.filterMode=FilterMode.Point;
                array=new Texture2DArray(8,4,3,TextureFormat.RGBA32,false,true);
                array.Apply();
                Note(Graphics.ConvertTexture(tile,0,array,2));
                Read(array,0,2);
                break;
            case 3:
                buffer.ConvertTexture(tile,0,array,1);
                Paint(tile,30);
                Graphics.ExecuteCommandBuffer(buffer);
                buffer.Clear();
                Read(array,0,1); Read(array,0,2);
                break;
            case 4:
                first=Target(8,4);
                second=Target(8,4);
                Note(first.mipmapCount);Note(first.useMipMap);Note(first.autoGenerateMips);
                Graphics.CopyTexture(wide,0,0,first,0,0);
                first.GenerateMips();
                Read(first);Read(first,1);Read(first,2);Read(first,3);
                break;
            case 5:
                Paint(wide,80);
                Graphics.CopyTexture(wide,0,0,second,0,0);
                buffer.GenerateMips(second);
                buffer.CopyTexture(first,0,1,0,0,2,2,second,0,1,1,0);
                Graphics.ExecuteCommandBuffer(buffer);
                buffer.Clear();
                Read(second);Read(second,1);Read(second,2);Read(second,3);
                break;
            case 6:
                input=Map(4,4);
                sky=Target(4,4,true);
                Faces(20);
                sky.GenerateMips();
                for(int f=0;f<6;f++){ Read(sky,0,f,5);Read(sky,1,f);Read(sky,2,f); }
                break;
            case 7:
                view=Target(16,8,false,false);
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Mono);
                Read(view);
                break;
            case 8:
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Left);
                Faces(110);
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Right);
                Read(view);
                break;
            case 9:
                Graphics.CopyTexture(wide,0,0,first,0,0);
                Read(first,1);Read(first,2);Read(first,3);
                first.GenerateMips();
                Read(first,1);Read(first,2);Read(first,3);
                first.Release(); second.Release(); view.Release();
                buffer.Release();
                break;
            case 10:
                view=Target(16,16,false,false);
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Left);
                Faces(40);
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Right);
                Read(view);
                break;
            case 11:
                view.Release(); view=Target(16,8,false,false);
                sky.GenerateMips();
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Left);
                Faces(110); sky.GenerateMips();
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Right);
                Read(view);
                break;
            case 12:
            case 13:
            case 14:
            case 15:
            case 16:
            case 17:
            default:
                // Read every pixel, including poles and face transitions.
                // Keep the freshly uploaded base independent of manual mips.
                if (stage == 15) Faces(30);
                view.Release();
                int w,h;
                switch(stage) {
                    case 18: w=10; h=4; break;
                    case 19: w=12; h=8; break;
                    case 20: w=6; h=10; break;
                    case 21: w=14; h=6; break;
                    case 22: w=9; h=9; break;
                    case 23: w=7; h=10; break;
                    case 24: w=18; h=4; break;
                    case 25: w=8; h=12; break;
                    case 26: w=12; h=12; break;
                    case 27: w=20; h=10; break;
                    case 28: w=20; h=6; break;
                    case 29: w=6; h=12; break;
                    case 30: w=16; h=5; break;
                    case 31: w=5; h=4; break;
                    case 32: w=32; h=4; break;
                    case 33: w=10; h=10; break;
                    case 34: w=4; h=6; break;
                    case 35: w=4; h=4; break;
                    default:
                        w=stage==12?8:stage==13?8:stage==14?16:stage==15?16:stage==16?12:4;
                        h=stage==12?4:stage==13?8:stage==14?2:stage==15?8:stage==16?6:8;
                        break;
                }
                view=Target(w,h,false,false);
                sky.ConvertToEquirect(view,Camera.MonoOrStereoscopicEye.Mono);
                Read(view);
                if (stage+1 == sections.Length) { sky.Release(); view.Release(); complete=true; }
                break;
        }
        End();
    }
}
