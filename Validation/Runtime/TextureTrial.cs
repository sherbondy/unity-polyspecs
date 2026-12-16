using System;
using Unity.Collections;
using UnityEngine;

// A regular game component. The lab assigns two separate authoring
// textures with identical bytes, then runs this code unchanged in both hosts.
public sealed class TextureTrial : MonoBehaviour
{
    public Texture2D left,right;
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];

    struct Pair { public byte x,y; }
    struct Pixel { public Pair rg; public byte b,a; }

    public static Texture2D Source(string label)
    {
        var image=new Texture2D(32,16,TextureFormat.RGBA32,true,true){name=label};
        var data=new Color32[512];
        for(int i=0;i<data.Length;i++)data[i]=new Color32((byte)(i%17),(byte)(i%8*27),(byte)(i/32),255);
        image.SetPixels32(data);
        image.Apply();
        return image;
    }
    void Check(bool ok,string name)
    {
        if(!ok)throw new Exception(name);
        checks++;
    }
    void Add(float value)=>samples[count++]=value;
    void Read(Color p){Add(p.r);Add(p.g);Add(p.b);Add(p.a);}
    void ReadBytes(Color32 p){Add(p.r);Add(p.g);Add(p.b);Add(p.a);}
    void Start()
    {
        try{Exercise();complete=true;}
        catch(Exception e){failure=e.Message;}
    }
    void Exercise()
    {
        Check(left&&right&&left!=right,"independent images");
        Check(left.name=="A"&&right.name=="B","names");
        Check(left.isReadable&&right.isReadable&&!left.isDataSRGB,"source metadata");
        Check(left.mipmapCount==6&&left.width==32&&left.height==16,"size");
        var all=left.GetRawTextureData();
        var words=left.GetRawTextureData<Color32>();
        var pixels=left.GetPixelData<Pixel>(0);
        var next=left.GetPixelData<byte>(1);
        Check(all.Length==words.Length*4&&pixels.Length==512&&next.Length==512,"view sizes");
        Check(pixels[2].rg.y==54&&next[1]==13,"initial data");
        Add(all.Length);Add(words.Length);
        for(int i=0;i<left.mipmapCount;i++){
            var data=left.GetPixels32(i);
            Add(data.Length);ReadBytes(data[data.Length/2]);ReadBytes(data[data.Length-1]);
        }
        var changed=pixels[2];changed.rg.x=211;changed.rg.y=190;changed.b=54;changed.a=230;
        pixels[2]=changed;
        Check(words[2].r==211&&words[2].g==190,"structure write through");
        Check(all[8]==2&&right.GetPixelData<byte>(0)[8]==2,"independent snapshot");
        Read(left.GetPixel(2,0));
        next[0]=117;next[3]=99;
        Check(words[512].r==117&&words[512].a==99,"mip offset");
        var slice=words.GetSubArray(1,3);
        slice[1]=new Color32(9,32,55,87);
        Check(pixels[2].rg.x==9&&pixels[2].b==55,"subarray");
        left.Apply(false);
        Read(left.GetPixel(0,0,1));
        ReadBytes(left.GetPixels32()[2]);
        var src=right.GetPixelData<Color32>(0);
        left.SetPixelData(src,2,4);
        Check(left.GetPixelData<Color32>(2)[0].r==4,"native to mip");
        var pair=new[]{new Color32(6,8,10,12),new Color32(2,4,6,8),new Color32(10,11,12,13)};
        left.SetPixelData(pair,4,1);
        ReadBytes(left.GetPixels32(4)[1]);
        Check(left.GetPixelData<byte>(4)[0]==2,"array offset");
        left.LoadRawTextureData(right.GetRawTextureData<byte>());
        Check(left.GetPixelData<Pixel>(0)[2].rg.y==54,"reload from native view");
        all[3]=15;left.LoadRawTextureData(all);
        Check(left.GetPixelData<byte>(0)[3]==15,"reload from bytes");
        left.wrapModeU=TextureWrapMode.Clamp;
        left.wrapModeV=TextureWrapMode.Repeat;
        left.SetPixel(-1,17,new Color32(17,34,51,68));
        Read(left.GetPixel(0,1));Read(left.GetPixel(-1,17));
        left.anisoLevel=3;left.mipMapBias=.25f;
        left.filterMode=FilterMode.Point;
        Add((int)left.wrapMode);Add((int)left.wrapModeU);Add((int)left.wrapModeV);Add((int)left.wrapModeW);
        Add(left.anisoLevel);Add(left.mipMapBias);Add((int)left.filterMode);Add((int)right.filterMode);
        left.wrapMode=TextureWrapMode.Clamp;
        Check(left.wrapModeV==TextureWrapMode.Clamp&&left.wrapModeW==TextureWrapMode.Clamp,"all wrap axes");
        Read(left.GetPixelBilinear(.123f,.457f));
        left.Apply(true,false);
        for(int i=0;i<left.mipmapCount;i++){
            ReadBytes(left.GetPixels32(i)[0]);ReadBytes(left.GetPixels32(i)[1%left.GetPixels32(i).Length]);
        }
        Check(left.Reinitialize(8,8,TextureFormat.Alpha8,false),"resize");
        Check(left.isReadable&&left.mipmapCount==1&&left.GetRawTextureData().Length==64,"resized layout");
        left.SetPixel(4,4,new Color(.1f,.2f,.3f,.48f));
        left.Apply(false);
        Read(left.GetPixel(4,4));
        right.Apply(false,true);
        Check(!right.isReadable&&left.isReadable,"release one CPU buffer");

        var formats=new[]{TextureFormat.Alpha8,TextureFormat.ARGB4444,TextureFormat.RGB24,TextureFormat.RGBA32,
            TextureFormat.ARGB32,TextureFormat.RGB565,TextureFormat.R16,TextureFormat.RGBA4444,TextureFormat.BGRA32,
            TextureFormat.RHalf,TextureFormat.RGHalf,TextureFormat.RGBAHalf,TextureFormat.RFloat,TextureFormat.RGFloat,
            TextureFormat.RGBAFloat,TextureFormat.RGB9e5Float,TextureFormat.RG16,TextureFormat.R8,
            TextureFormat.RG32,TextureFormat.RGB48,TextureFormat.RGBA64};
        foreach(var format in formats)RoundTrip(format);
        var linear=new Texture2D(8,8,TextureFormat.RGBA32,3,true);
        Check(linear.mipmapCount==3&&!linear.isDataSRGB,"partial levels");
        linear.SetPixels32(1,1,2,1,new[]{new Color32(5,6,7,8),new Color32(1,2,3,4)},1);
        var region=linear.GetPixels(1,1,2,1,1);
        Check(region.Length==2,"mip region");
        Read(region[0]);Read(region[1]);
        Destroy(linear);
    }
    void RoundTrip(TextureFormat format)
    {
        var t=new Texture2D(2,1,format,false);
        t.SetPixel(0,0,new Color(.222f,.437f,.666f,.929f));
        t.SetPixel(1,0,new Color(.1f,.7f,.303f,.54f));
        var raw=t.GetRawTextureData();
        Check(raw.Length==t.GetPixelData<byte>(0).Length,"format length");
        Add((int)t.format);Add((int)t.graphicsFormat);Add(raw.Length);
        for(int i=0;i<raw.Length;i++)Add(raw[i]);
        Read(t.GetPixel(0,0));
        t.LoadRawTextureData(raw);
        t.Apply(false,false);
        Read(t.GetPixel(1,0));ReadBytes(t.GetPixels32()[1]);
        Destroy(t);
    }
}
