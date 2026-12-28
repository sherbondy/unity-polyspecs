using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using Object=UnityEngine.Object;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        internal static JObject TerrainSurface()=>new JObject{{"name","Terrain layers"},{"color",V(Color.white)},
            {"lit",true},{"metallic",0},{"roughness",.8f}};

        // Read through a transient color target. Imported diffuse textures can
        // stay compressed with Read/Write off and retain their source settings.
        static Texture2D ReadLayer(Texture source,int edge)
        {
            if(!source)return null;
            int w=Math.Min(source.width,edge),h=Math.Min(source.height,edge);
            var prior=RenderTexture.active;
            var color=RenderTexture.GetTemporary(w,h,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
            var result=new Texture2D(w,h,TextureFormat.RGBA32,false,false){wrapMode=TextureWrapMode.Repeat};
            try{
                Graphics.Blit(source,color);
                RenderTexture.active=color;
                result.ReadPixels(new Rect(0,0,w,h),0,0);
                result.Apply(false,false);
                return result;
            }catch{
                Object.DestroyImmediate(result);
                throw;
            }finally{RenderTexture.active=prior;RenderTexture.ReleaseTemporary(color);}
        }

        // A GPU-only source remains non-readable through Texture2D. Keep
        // a separate, bounded color plane for terrain compositing. The
        // pixel block writer shares identical data with readable textures.
        internal void CaptureLayerPixels(JObject doc,IEnumerable<TerrainLayer> layers)
        {
            var blocks=doc["pixelBlocks"] as JObject??new JObject();
            var colors=new JObject();
            var seen=new HashSet<Texture2D>();
            foreach(var layer in layers){
                var source=layer.diffuseTexture;
                if(!source||!seen.Add(source))continue;
                var id=TextureId(source);
                var row=new JObject();
                var image=ReadLayer(source,Mathf.Clamp(limit,16,1024));
                try{
                    row["width"]=image.width;
                    row["height"]=image.height;
                    StorePixels(blocks,source,row,image.GetRawTextureData());
                    colors[id]=row;
                }finally{Object.DestroyImmediate(image);}
            }
            doc["terrainPaint"]["colors"]=colors;
            if(blocks.Count!=0)doc["pixelBlocks"]=blocks;
        }

        internal string TerrainAlbedo(TerrainData tile,TerrainLayer[] layers,int alpha,int channels,byte[] maps)
        {
            int edge=Mathf.Clamp(limit,16,1024);
            var size=tile.size;
            bool linear=QualitySettings.activeColorSpace==ColorSpace.Linear;
            var pixels=new Color[edge*edge];
            var weights=new float[pixels.Length];
            for(int i=0;i<channels;i++){
                var layer=layers[i];if(!layer)continue;
                var scale=layer.tileSize;var offset=layer.tileOffset;
                var min=(Color)layer.diffuseRemapMin;var range=(Color)(layer.diffuseRemapMax-layer.diffuseRemapMin);
                float du=1/Mathf.Max(scale.x,.0001f),dv=1/Mathf.Max(scale.y,.0001f);
                var texture=ReadLayer(layer.diffuseTexture,edge);
                int Index(int x,int y)=>(y*alpha+x)*channels+i;
                try{
                    for(int y=0;y<edge;y++){
                        float v=(y+.5f)/edge;
                        float t=v*(alpha-1);int b=(int)t,c=Math.Min(b+1,alpha-1);
                        float ty=(v*size.z+offset.y)*dv;
                        for(int x=0;x<edge;x++){
                            float u=(x+.5f)/edge;
                            float s=u*(alpha-1);int a=(int)s,d=Math.Min(a+1,alpha-1);
                            float w=Mathf.Lerp(Mathf.Lerp(maps[Index(a,b)],maps[Index(d,b)],s-a),
                                Mathf.Lerp(maps[Index(a,c)],maps[Index(d,c)],s-a),t-b)/255;
                            if(w<=0)continue;
                            var ink=texture?texture.GetPixelBilinear((u*size.x+offset.x)*du,ty):Color.white;
                            if(linear)ink=ink.linear;
                            pixels[y*edge+x]+=w*(min+ink*range);
                            weights[y*edge+x]+=w;
                        }
                    }
                }finally{if(texture)Object.DestroyImmediate(texture);}
            }
            var output=new Texture2D(edge,edge,TextureFormat.RGBA32,false,false){
                name=tile.name+" albedo",wrapMode=TextureWrapMode.Clamp};
            try{
                var packed=new Color32[pixels.Length];
                for(int i=0;i<pixels.Length;i++){
                    Color c=weights[i]>0?pixels[i]/weights[i]:Color.white;
                    if(linear)c=c.gamma;
                    c.a=1;packed[i]=c;
                }
                output.SetPixels32(packed);output.Apply(false,false);
                return TextureId(output);
            }finally{Object.DestroyImmediate(output);}
        }

        // Geometry-only and Play to Lens snapshots use the existing packed
        // mesh path, including the same diagonal and hole convention.
        internal JArray TerrainSnapshot(TerrainData tile)
        {
            int n=tile.heightmapResolution;
            int side=Math.Min(n-1,128),width=side+1,step=(n-1)/side;
            var p=new Vector3[width*width];var normals=new Vector3[p.Length];var uv=new Vector2[p.Length];
            var indices=new List<ushort>(6*side*side);
            var size=tile.size;
            for(int y=0;y<=side;y++)for(int x=0;x<=side;x++){
                float u=(float)x/side,v=(float)y/side;int i=y*width+x;
                p[i]=new Vector3(u*size.x,tile.GetHeight(x*step,y*step),v*size.z);
                uv[i]=new Vector2(u,v);
                normals[i]=tile.GetInterpolatedNormal(u,v);
                if(x==side||y==side||tile.IsHole(x*step+step/2,y*step+step/2))continue;
                indices.Add((ushort)i);indices.Add((ushort)(i+width));indices.Add((ushort)(i+width+1));
                indices.Add((ushort)i);indices.Add((ushort)(i+width+1));indices.Add((ushort)(i+1));
            }
            if(indices.Count==0)return new JArray();
            var part=TerrainSurface();
            part["mesh"]=Store(tile.name,p,normals,uv,indices.ToArray());
            var layers=tile.terrainLayers;
            int channels=Math.Min(layers.Length,8);
            if(channels>0){
                int alpha=Math.Min(tile.alphamapResolution,256),stride=tile.alphamapResolution/alpha;
                var maps=new byte[alpha*alpha*channels];
                for(int y=0;y<alpha;y++){
                    var values=tile.GetAlphamaps(0,y*stride+stride/2,tile.alphamapResolution,1);
                    for(int x=0;x<alpha;x++)for(int i=0;i<channels;i++)
                        maps[(y*alpha+x)*channels+i]=(byte)Mathf.Clamp(Mathf.RoundToInt(values[0,x*stride+stride/2,i]*255),0,255);
                }
                part["texture"]=TerrainAlbedo(tile,layers,alpha,channels,maps);
            }
            return new JArray(part);
        }
    }
}
