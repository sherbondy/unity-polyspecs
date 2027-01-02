using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    public static partial class LensBuild
    {
        // Point light cookies and reflection probes share one atlas
        // convention. These directions match CubemapFace in the Player.
        static void CubeFace(Action<string> emit)
        {
            emit("    vec3 ad = abs(dir);");
            emit("    vec2 faceUV = vec2(0.0);");
            emit("    float faceNo = 0.0;");
            emit("    if (ad.x >= ad.y && ad.x >= ad.z) {");
            emit("        faceNo = dir.x >= 0.0 ? 0.0 : 1.0;");
            emit("        faceUV = vec2(dir.x >= 0.0 ? -dir.z : dir.z,-dir.y);");
            emit("    } else if (ad.y >= ad.z) {");
            emit("        faceNo = dir.y >= 0.0 ? 2.0 : 3.0;");
            emit("        faceUV = vec2(dir.x,dir.y >= 0.0 ? dir.z : -dir.z);");
            emit("    } else {");
            emit("        faceNo = dir.z >= 0.0 ? 4.0 : 5.0;");
            emit("        faceUV = vec2(dir.z >= 0.0 ? dir.x : -dir.x,-dir.y);");
            emit("    }");
            emit("    faceUV = faceUV*(0.5/max(0.0001,max(ad.x,max(ad.y,ad.z))))+0.5;");
        }

        // A probe is one texture, including all its authored levels. The
        // direction convention matches the six CubemapFace values in Unity.
        // Keep the face coordinate inside texel centers at every level.
        static void ProbeLight(Action<string,string> texture,Action<string> emit,int index)
        {
            string map="probeMap"+index;
            texture(map,"Reflection "+(index+1));
            string origin="probeOrigin"+index+"Input",data="probeData"+index+"Input";
            string lo="probeMin"+index+"Input",hi="probeMax"+index+"Input";
            emit("if ("+data+".x > 0.0) {");
            emit("    vec3 dir = reflected;");
            emit("    if ("+origin+".w > 0.5) {");
            emit("        vec3 side = step(vec3(0.0),dir);");
            emit("        vec3 dist = (mix("+lo+".xyz,"+hi+".xyz,side)-P)*(2.0*side-1.0)/max(abs(dir),vec3(0.0001));");
            emit("        dir = P - "+origin+".xyz + dir * min(dist.x,min(dist.y,dist.z));");
            emit("    }");
            CubeFace(emit);
            emit("    float blur = clamp(rough,0.0,1.0);");
            emit("    float lod = min(6.0,"+data+".w)*blur*(1.7-0.7*blur);");
            emit("    vec3 radiance = vec3(0.0);");
            for(int i=0;i<2;i++){
                emit("    if ("+(i==0?"true":"lod > floor(lod)")+") {");
                emit("        float mip = "+(i==0?"floor":"ceil")+"(lod);");
                emit("        float pairId = floor(mip*0.5);");
                emit("        float odd = mip - 2.0*pairId;");
                emit("        float parentSize = exp2(-2.0*pairId);");
                emit("        float levelSize = parentSize*(1.0-0.5*odd);");
                emit("        float cols = 3.0-odd;");
                emit("        float rowId = floor(faceNo/cols);");
                emit("        vec2 offsetUV = vec2(4.0,2.0)*(1.0-parentSize)+vec2(3.0*parentSize*odd,0.0);");
                emit("        float pad = abs("+data+".z)/levelSize;");
                emit("        vec2 facePos = vec2(faceNo-rowId*cols,rowId)+clamp(faceUV,vec2(pad),vec2(1.0-pad));");
                emit("        vec2 packedUV = (offsetUV + levelSize*facePos)*vec2(0.25,0.5);");
                emit("        vec4 value = "+map+"Input.sample(packedUV);");
                emit("        vec3 lit = value.rgb*(value.a*32.0);");
                emit("        if ("+data+".z < 0.0) {");
                emit("            lit=value.rgb;");
                emit("            if (glowInput.w > 0.5) lit=mix(lit/12.92,pow(max((lit+0.055)/1.055,vec3(0.0)),vec3(2.4)),step(vec3(0.04045),lit));");
                emit("        }");
                emit("        radiance = "+(i==0?"lit":"mix(radiance,lit,lod-floor(lod))")+";");
                emit("    }");
            }
            emit("    environment += radiance*("+data+".x*"+data+".y);");
            emit("}");
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal bool UsesCubes {get;private set;}
        internal bool UsesProbes {get;private set;}
        internal bool UsesDefaultCube {get;private set;}
        internal bool NeedsCubeData {get;private set;}

        internal void RequireCubes(bool probes=false)
        {
            UsesCubes=UsesTargets=UsesPixels=UsesValues=true;
            UsesProbes|=probes;
        }
        void CubeOperation(string type,string name)
        {
            if(name=="CopyTexture"||name=="ConvertTexture"||name=="ConvertToEquirect"||name=="BlendCubemap"||name=="CopyPixels"||type=="Rendering.AsyncGPUReadback")
                NeedsCubeData=true;
            if(type=="ReflectionProbe"||(type=="Renderer"||type=="Terrain")&&name=="GetClosestReflectionProbes"||
               type=="RenderSettings"&&(name.Contains("customReflection")||name=="get_defaultReflectionMode"||
               name=="set_defaultReflectionMode"||name.EndsWith("_defaultReflectionResolution",StringComparison.Ordinal))){
                RequireCubes(true);
                if(name=="get_defaultTexture"||name=="get_defaultReflectionMode"||name.EndsWith("_defaultReflectionTexture",StringComparison.Ordinal))
                    UsesDefaultCube=true;
            }
            if(type=="Cubemap"||type=="Camera"&&name=="RenderToCubemap"||
               type=="RenderTexture"&&name=="set_dimension"||type=="RenderTextureDescriptor"&&name=="set_dimension")RequireCubes();
        }
    }

    internal sealed partial class AssetCompiler
    {
        internal bool CubeAssets {get;private set;}
        internal string CookieId(Texture image)
        {
            var id=TextureId(image);
            if(!GraphicsSettings.currentRenderPipeline&&image is Cubemap)textureInfo[id]["maskSource"]=true;
            return id;
        }
        string CubeId(Cubemap cube)
        {
            string id="cube"+textureCache.Count;
            textureCache.Add(cube,id);
            CubeAssets=true;
            textureInfo[id]=new JObject{{"$type","Cubemap"},{"name",cube.name},{"width",cube.width},{"height",cube.height},
                {"filter",(int)cube.filterMode},{"wrap",(int)cube.wrapMode},{"anisoLevel",cube.anisoLevel},
                {"format",(int)cube.format},{"graphicsFormat",(int)cube.graphicsFormat},{"sRGB",cube.isDataSRGB},
                {"readable",cube.isReadable},{"dimension",(int)TextureDimension.Cube},{"mipmapCount",cube.mipmapCount}};
            return id;
        }

        // Some Metal drivers can sample BC6H but cannot asynchronously
        // convert the compressed array. Preserve the authored mip chain
        // when copying a face, then draw to an uncompressed color target.
        static void SampleCube(Cubemap cube,TextureFormat format,GraphicsFormat graphics,MemoryStream data)
        {
            int size=cube.width,count=cube.mipmapCount;
            int stride=format==TextureFormat.RGBAHalf?8:4;
            int bytes=0;
            var offsets=new int[count];
            for(int level=0;level<count;level++){
                offsets[level]=bytes;
                int edge=Math.Max(1,size>>level);
                bytes+=6*edge*edge*stride;
            }
            if(bytes>16777216)throw new InvalidDataException("Uncompressed cube exceeds 16 MiB. Reduce the import size.");
            if((SystemInfo.copyTextureSupport&CopyTextureSupport.DifferentTypes)==0||
                !SystemInfo.IsFormatSupported(cube.graphicsFormat,GraphicsFormatUsage.Sample)||
                !SystemInfo.IsFormatSupported(graphics,GraphicsFormatUsage.Render))
                throw new InvalidDataException("The current graphics device cannot convert "+cube.graphicsFormat+" cubemaps.");
            data.SetLength(bytes);
            var old=RenderTexture.active;
            bool previousWrite=GL.sRGBWrite;
            var face=new Texture2D(size,size,cube.graphicsFormat,count,count>1?TextureCreationFlags.MipChain:TextureCreationFlags.None)
                {wrapMode=TextureWrapMode.Clamp,filterMode=FilterMode.Point};
            try{
                for(int i=0;i<6;i++){
                    Graphics.CopyTexture(cube,i,face,0);
                    for(int level=0;level<count;level++){
                        int edge=Math.Max(1,size>>level);
                        var desc=new RenderTextureDescriptor(edge,edge,graphics,0);
                        var temp=RenderTexture.GetTemporary(desc);
                        Texture2D copy=null;
                        try{
                            GL.sRGBWrite=cube.isDataSRGB;
                            Graphics.Blit(face,temp);
                            RenderTexture.active=temp;
                            copy=new Texture2D(edge,edge,format,false,!cube.isDataSRGB);
                            copy.ReadPixels(new Rect(0,0,edge,edge),0,0,false);
                            var pixels=copy.GetRawTextureData();
                            if(pixels.Length!=edge*edge*stride)throw new InvalidDataException("Unexpected decoded cubemap size.");
                            data.Position=offsets[level]+i*pixels.Length;
                            data.Write(pixels,0,pixels.Length);
                        }finally{
                            RenderTexture.active=old;
                            RenderTexture.ReleaseTemporary(temp);
                            if(copy)UnityEngine.Object.DestroyImmediate(copy);
                        }
                    }
                }
            }finally{
                GL.sRGBWrite=previousWrite;
                RenderTexture.active=old;
                UnityEngine.Object.DestroyImmediate(face);
            }
        }

        // A 4 x 2 atlas fits the entire mip chain. At each pair of
        // levels, six full-size tiles occupy 3 x 2, then six half-size
        // tiles fit on the right. The unoccupied corner contains the next
        // pair. Padding is unnecessary because the shader clamps to centers.
        internal int cubeAtlases;
        internal bool exactCubes;
        byte[] PackReflection(Cubemap cube,byte[] source,bool hdr,JObject info,Vector4? decode,int limitEdge)
        {
            int edge=Math.Min(limitEdge,Math.Min(cube.width,Math.Max(16,limit/4)));
            int levels=Math.Min(cube.mipmapCount,1+Mathf.FloorToInt(Mathf.Log(edge,2)));
            if(!Mathf.IsPowerOfTwo(cube.width)||!Mathf.IsPowerOfTwo(edge))return source;
            int stride=hdr?8:4;
            var atlas=new byte[32*edge*edge];
            var channel=new float[256];
            for(int j=0;j<256;j++)channel[j]=cube.isDataSRGB?Mathf.GammaToLinearSpace(j/255f):j/255f;
            float Component(int index)=>hdr?Mathf.HalfToFloat(BitConverter.ToUInt16(source,index)):channel[source[index]];
            // Unity can store the built-in reflection in RGBM. Its alpha
            // is a multiplier, independent of the RGB texture color space.
            var mul=decode??new Vector4(1,1,0,0);
            int first=0;
            for(int mip=0;mip<levels;mip++){
                int w=edge>>mip,sw=cube.width>>mip;
                int parent=edge>>(mip&~1),columns=(mip&1)==0?3:2;
                int baseX=4*(edge-parent)+(columns==2?3*parent:0),baseY=2*(edge-parent);
                int n=sw/w;
                for(int face=0;face<6;face++){
                    int left=baseX+face%columns*w,bottom=baseY+face/columns*w;
                    for(int y=0;y<w;y++)for(int x=0;x<w;x++){
                        float r=0,g=0,b=0;
                        // Downsample the matching authored level. Starting
                        // from a blurrier mip would erase a mirror finish.
                        for(int dy=0;dy<n;dy++)for(int dx=0;dx<n;dx++){
                            int p=first+((face*sw+y*n+dy)*sw+x*n+dx)*stride;
                            float scaleHDR=mul.x;
                            if(mul.w!=0){
                                float alpha=hdr?Component(p+6):source[p+3]/255f;
                                scaleHDR*=Mathf.Pow(Mathf.Max(0,mul.w*(alpha-1)+1),mul.y);
                            }
                            r+=scaleHDR*Component(p);
                            g+=scaleHDR*Component(p+stride/4);
                            b+=scaleHDR*Component(p+stride/2);
                        }
                        float scale=1f/(n*n);
                        r*=scale;g*=scale;b*=scale;
                        float peak=Mathf.Max(r,Mathf.Max(g,b));
                        int m=Mathf.Clamp(Mathf.CeilToInt(peak*(255f/32)),1,255);
                        float gain=255f*255/(32*m);
                        int at=4*((bottom+y)*4*edge+left+x);
                        atlas[at]=(byte)Mathf.Clamp(Mathf.RoundToInt(r*gain),0,255);
                        atlas[at+1]=(byte)Mathf.Clamp(Mathf.RoundToInt(g*gain),0,255);
                        atlas[at+2]=(byte)Mathf.Clamp(Mathf.RoundToInt(b*gain),0,255);
                        atlas[at+3]=(byte)m;
                    }
                }
                first+=sw*sw*6*stride;
            }
            info["atlasEdge"]=edge;
            info["atlasMips"]=levels;
            info["sourceWidth"]=cube.width;
            info["sourceHeight"]=cube.height;
            cubeAtlases++;
            return atlas;
        }

        // Imported data is mip-major on the bridge. Every level contains
        // +X, -X, +Y, -Y, +Z and -Z, including block-compressed formats.
        byte[] ReadCube(Cubemap cube,JObject info,bool environment)
        {
            if(cube.width>1024||cube.height!=cube.width)
                throw new InvalidDataException("Cubemap display requires square faces up to 1024 pixels per edge.");
            bool raw=cube.isReadable&&!environment;
            bool hdr=GraphicsFormatUtility.IsIEEE754Format(cube.graphicsFormat)||GraphicsFormatUtility.IsHalfFormat(cube.graphicsFormat)||
                cube.format==TextureFormat.BC6H||cube.format==TextureFormat.RGB9e5Float;
            var format=hdr?TextureFormat.RGBAHalf:TextureFormat.RGBA32;
            var graphics=GraphicsFormatUtility.GetGraphicsFormat(format,!cube.isDataSRGB);
            if(raw&&!new[]{1,2,3,4,5,7,9,10,12,13,14,15,16,17,18,19,20,22,26,27,62,63,72,73,74,75,76,77,78,79,80,81,82}.Contains((int)cube.format))
                throw new InvalidDataException("Unsupported readable cubemap format "+cube.format+". Import as RGBA32 or RGBAHalf.");
            if(!raw){
                info["format"]=(int)format;
                info["graphicsFormat"]=(int)graphics;
            }
            using var data=new MemoryStream();
            if(!raw&&(GraphicsFormatUtility.IsCompressedFormat(cube.graphicsFormat)||!SystemInfo.supportsAsyncGPUReadback))
                SampleCube(cube,format,graphics,data);
            else for(int level=0;level<cube.mipmapCount;level++){
                int edge=Math.Max(1,cube.width>>level);
                int bytes=raw?cube.GetPixelData<byte>(level,CubemapFace.PositiveX).Length:edge*edge*(hdr?8:4);
                if(data.Length+bytes*6L>16777216)
                    throw new InvalidDataException("Cubemap data exceeds 16 MiB. Reduce the face size or mip count.");
                var request=default(AsyncGPUReadbackRequest);
                if(!raw){
                    request=AsyncGPUReadback.Request(cube,level,graphics);
                    request.WaitForCompletion();
                    if(request.hasError||request.layerCount!=6){
                        SampleCube(cube,format,graphics,data);
                        break;
                    }
                }
                for(int i=0;i<6;i++){
                    var face=raw?cube.GetPixelData<byte>(level,(CubemapFace)i):request.GetData<byte>(i);
                    if(face.Length!=bytes)throw new InvalidDataException("Unexpected cubemap face layout.");
                    data.Write(face.ToArray(),0,bytes);
                }
            }
            var pixels=data.ToArray();
            if(!raw&&(environment||!exactCubes&&info["maskSource"]==null)){
                Vector4? decode=cube==ReflectionProbe.defaultTexture?ReflectionProbe.defaultTextureHDRDecodeValues:null;
                return PackReflection(cube,pixels,hdr,info,decode,environment?64:256);
            }
            return pixels;
        }

        // Forward lighting needs the glossy environment even in a game
        // with no ReflectionProbe components or texture readback scripts.
        // The bounded mip atlas is the only extra asset in this case.
        internal JObject SceneReflection(Cubemap cube)
        {
            if(!cube)return null;
            var info=new JObject();
            try{
                var pixels=ReadCube(cube,info,true);
                if(info["atlasEdge"]==null)throw new InvalidDataException("Use power-of-two faces.");
                report.assets["environment/"+cube.name]=pixels.Length;
                return new JObject{{"edge",info["atlasEdge"]},{"mips",info["atlasMips"]},
                    {"pixels",Convert.ToBase64String(pixels)}};
            }catch(Exception ex){
                report.Warn("PS465",cube.name,"The glossy environment uses ambient light. "+ex.Message);
                return null;
            }
        }

        void CubePixels(Cubemap cube,JObject info,JObject blocks)
        {
            try{
                var pixels=ReadCube(cube,info,false);
                var id=Hash(pixels).Substring(0,24);
                info["block"]=id;
                info["byteCount"]=pixels.Length;
                if(blocks[id]!=null)return;
                using var output=new MemoryStream();
                using(var zip=new DeflateStream(output,System.IO.Compression.CompressionLevel.Optimal,true))
                    zip.Write(pixels,0,pixels.Length);
                var compressed=output.Length<pixels.Length?output.ToArray():pixels;
                blocks[id]=Convert.ToBase64String(compressed);
                report.assets["cubemap/"+cube.name+"/"+id.Substring(0,8)]=compressed.Length;
            }catch(Exception ex){
                report.Error("PS450",cube.name,ex.Message);
            }
        }
    }

    internal sealed partial class SceneCompiler
    {
        void CaptureReflection(ReflectionProbe probe,JObject node)
        {
            var row=new JObject{
                {"enabled",probe.enabled},{"size",V(probe.size)},{"center",V(probe.center)},
                {"nearClipPlane",probe.nearClipPlane},{"farClipPlane",probe.farClipPlane},{"intensity",probe.intensity},{"exposureValue",probe.exposureValue},
                {"hdr",probe.hdr},{"renderDynamicObjects",probe.renderDynamicObjects},{"shadowDistance",probe.shadowDistance},
                {"resolution",probe.resolution},{"cullingMask",probe.cullingMask},{"clearFlags",(int)probe.clearFlags},
                {"backgroundColor",V(probe.backgroundColor)},{"blendDistance",probe.blendDistance},{"boxProjection",probe.boxProjection},
                {"mode",(int)probe.mode},{"importance",probe.importance},{"refreshMode",(int)probe.refreshMode},
                {"timeSlicingMode",(int)probe.timeSlicingMode}};
            if(probe.bakedTexture)row["bakedTexture"]=assets.TextureId(probe.bakedTexture);
            if(probe.customBakedTexture)row["customBakedTexture"]=assets.TextureId(probe.customBakedTexture);
            if(probe.realtimeTexture&&UnityEditor.EditorUtility.IsPersistent(probe.realtimeTexture))
                row["realtimeTexture"]=assets.TextureId(probe.realtimeTexture);
            node["reflection"]=row;
            scripts.RequireCubes(true);
        }
        void ExportReflections()
        {
            if(!(scripts.UsesCubes||assets.CubeAssets))return;
            // A reflection atlas stores radiance in RGBM. Preserve the
            // original alpha if the built-in pipeline assigns cookies.
            assets.exactCubes=scripts.NeedsCubeData||scripts.UsesTextureReadback||
                !GraphicsSettings.currentRenderPipeline&&scripts.UsesLightCookies;
            data["cubemaps"]=true;
            data["pixels"]=true;
            data["hasDisplay"]=true;
            if(data["targets"]==null)data["targets"]=TargetProfile();
            if(!scripts.UsesProbes)return;
            var info=new JObject{
                {"min",ReflectionProbe.minBakedCubemapResolution},{"max",ReflectionProbe.maxBakedCubemapResolution},
                {"decode",V((Color)ReflectionProbe.defaultTextureHDRDecodeValues)},
                {"defaultReflectionResolution",RenderSettings.defaultReflectionResolution},
                {"defaultReflectionMode",(int)RenderSettings.defaultReflectionMode}
            };
            if(RenderSettings.customReflectionTexture)info["custom"]=assets.TextureId(RenderSettings.customReflectionTexture);
            if(scripts.UsesDefaultCube&&ReflectionProbe.defaultTexture)info["sky"]=assets.TextureId(ReflectionProbe.defaultTexture);
            data["probes"]=info;
            report.Warn("PS451","Reflection probes","Check probe overlap, time slicing and glossy surfaces in Preview. Dynamic captures use six game views, RGBA8 color, a solid sky fallback and approximate roughness. Allow a rendered frame before reading a face.");
        }
    }
}
