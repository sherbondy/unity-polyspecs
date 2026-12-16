using System;
using Unity.Collections;
using UnityEngine;

public sealed class VolumeTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[1024];
    public Texture3D source;
    public Texture3D hidden;
    public Texture2DArray tiles;
    public ComputeShader shader;

    // Called only by scene setup. The bridge receives the three assigned
    // textures through serialized fields, including an unreadable volume.
    public void Populate()
    {
        source=new Texture3D(4,4,4,TextureFormat.RGBAFloat,true){name="Lattice"};
        hidden=new Texture3D(4,4,4,TextureFormat.RGBAFloat,false){name="Resident"};
        tiles=new Texture2DArray(4,4,3,TextureFormat.RGBAFloat,true,true){name="Blocks"};
        source.wrapModeU=TextureWrapMode.Clamp;
        source.wrapModeW=TextureWrapMode.Mirror;
        for(int m=0;m<3;m++){
            int n=4>>m;
            var grid=new Color[n*n*n];
            for(int i=0;i<grid.Length;i++)grid[i]=new Color(i+m*.25f,2*i,i*.5f-2,1);
            source.SetPixels(grid,m);
            if(m==0)hidden.SetPixels(grid);
            for(int layer=0;layer<3;layer++){
                var pixels=new Color[n*n];
                for(int i=0;i<pixels.Length;i++)pixels[i]=new Color(4*layer,m,3*i+layer,1);
                tiles.SetPixels(pixels,layer,m);
            }
        }
        source.Apply(false,false);hidden.Apply(false,true);tiles.Apply(false,false);
    }
    void Add(int value){samples[count++]=value;checks++;}
    void Vector(Vector4 value){
        samples[count++]=value.x;samples[count++]=value.y;samples[count++]=value.z;samples[count++]=value.w;checks++;
    }
    void Read(Texture3D t)
    {
        int kernel=shader.FindKernel("Volume");
        using var result=new ComputeBuffer(8,16);
        shader.SetBuffer(kernel,"_Output",result);
        shader.SetTexture(kernel,"_Volume",t);
        shader.SetTexture(kernel,"_Layers",tiles);
        shader.Dispatch(kernel,2,1,1);
        var values=new Vector4[8];result.GetData(values);
        foreach(var v in values)Vector(v);
    }
    void Start()
    {
        try{
            Add(source.depth);Add(tiles.depth);Add(source.mipmapCount);Add(tiles.mipmapCount);
            Add((int)source.wrapModeU);Add((int)source.wrapModeW);
            Add(hidden.isReadable?1:0);Add(source.isReadable?1:0);
            Add((int)source.dimension);Add((int)tiles.dimension);
            Add((int)source.graphicsFormat);Add((int)tiles.graphicsFormat);
            for(int m=0;m<3;m++){
                Vector(source.GetPixel(0,0,0,m));
                Vector(source.GetPixelData<Color>(m)[0]);
                for(int layer=0;layer<3;layer++){
                    Vector(tiles.GetPixels(layer,m)[0]);
                    var pixels=tiles.GetPixelData<Color>(m,layer);
                    Vector(pixels[pixels.Length-1]);
                }
            }
            Read(hidden);Read(source);
            source.SetPixel(0,0,0,new Color(-2,4.5f,6,1));
            Read(source);
            source.Apply(false);
            Read(source);
            var slice=new Texture2D(4,4,TextureFormat.RGBAFloat,false,true);
            var copy=new Texture2DArray(4,4,3,TextureFormat.RGBAFloat,true,true);
            var grid=new Texture3D(4,4,4,TextureFormat.RGBAFloat,true);
            try{
                grid.CopyPixels(source);
                Vector(grid.GetPixel(3,3,3));Vector(grid.GetPixel(1,0,1,1));
                slice.CopyPixels(tiles,1,0,0);
                Vector(slice.GetPixel(3,1));
                copy.CopyPixels(tiles);
                copy.CopyPixels(slice,0,0,1,1,2,2,0,0,1,0);
                foreach(var v in copy.GetPixels(0))Vector(v);
                Graphics.CopyTexture(tiles,2,1,copy,0,1);
                foreach(var v in copy.GetPixels(0,1))Vector(v);
                var replacements=new Color[]{new Color(5,4,3,2)};
                copy.SetPixelData(replacements,2,2);
                Vector(copy.GetPixelData<Color>(2,2)[0]);
                Add(copy.GetPixels(2,1).Length);
            }finally{Destroy(slice);Destroy(copy);Destroy(grid);}
            complete=true;
        }catch(Exception e){failure=e.Message;}
    }
    void OnDestroy(){
        if(source)Destroy(source);
        if(hidden)Destroy(hidden);
        if(tiles)Destroy(tiles);
    }
}
