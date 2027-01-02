using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine.Experimental.Rendering;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // NativeArray<T> over a byte buffer is a view. Use the installed
        // player's real layout, including padding and nested value fields.
        // Raw views of an explicit union operate on bytes. A field access
        // supplies its own offset and codec, so there is no reason to repeat
        // all overlapping views (and their nested aliases) in every instruction.
        readonly System.Collections.Generic.Dictionary<Type,string> aliasLayouts=new();
        string StorageLayout(Type type,bool raw=false)
        {
            if(raw&&aliasLayouts.TryGetValue(type,out var shared))return shared;
            if(type.IsEnum)return StorageLayout(Enum.GetUnderlyingType(type),raw);
            if(type.FullName=="UnityEngine.InputSystem.Utilities.FourCC")
                return "[4,"+Quote(TypeKey(type))+",[[\"code\",0,\"Int32\"]]]";
            if(type.FullName=="UnityEngine.InputSystem.LowLevel.DeviceResetEvent"){
                // This flag aliases byte eight of the timestamp. Write it last.
                var head=StorageLayout(type.GetField("baseEvent").FieldType,raw);
                return "["+UnsafeUtility.SizeOf(type)+","+Quote(TypeKey(type))+
                    ",[[\"baseEvent\",0,"+head+"],[\"hardReset\",8,\"Byte\"]]]";
            }
            if(type.FullName is "UnityEngine.InputSystem.LowLevel.InputEvent" or
                "UnityEngine.InputSystem.LowLevel.IMECompositionString"){
                // Their runtime form differs from their private CLR fields.
                // Keep the installed player's stride for raw and nested views.
                UsesInput=true;
                RequireEventQueue();
                return "["+UnsafeUtility.SizeOf(type)+","+Quote(TypeKey(type))+",[],false,null,\"input\"]";
            }
            // Raw IL and NativeArray spans use the managed stride. Interop
            // blittability would reject nested System.Boolean and Char fields,
            // or give them the size used by a marshaller.
            if(raw&&type==typeof(bool))return Quote("Byte");
            if(raw&&type==typeof(char))return Quote("UInt16");
            if(InlineStorage(type)){
                UsesFixedValues=true;
                var element=type.IsGenericType?type.GetGenericArguments()[0]:typeof(byte);
                int alignment=(int)typeof(UnsafeUtility).GetMethod(nameof(UnsafeUtility.AlignOf),Type.EmptyTypes)
                    .MakeGenericMethod(element).Invoke(null,null);
                var header=Math.Max(2,alignment);
                int capacity=InlineCapacity(type),size=UnsafeUtility.SizeOf(type);
                if(header+capacity*UnsafeUtility.SizeOf(element)+(type.IsGenericType?0:1)>size)
                    throw new NotSupportedException("Unexpected inline collection layout "+type);
                return "["+size+","+Quote(TypeKey(type))+",[],false,["+header+","+capacity+","+RawLayout(element)+"]]";
            }
            if(type==typeof(Guid)){UsesGuid=true;return Quote("Guid");}
            if(ARNamespace(type)&&type.IsValueType)ARType(type);
            if(type.IsPointer||type==typeof(IntPtr)||type==typeof(UIntPtr)||!type.IsValueType||
                (raw?!UnsafeUtility.IsUnmanaged(type):!UnsafeUtility.IsBlittable(type)))
                throw new NotSupportedException("Pixel data requires blittable elements without pointers. Found "+type);
            if(type.IsPrimitive){
                if(type==typeof(long)||type==typeof(ulong))UsesInt64=true;
                return Quote(type.Name);
            }
            var fields=type.GetFields(BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance)
                .Where(f=>type!=typeof(Color32)||f.IsPublic).OrderBy(UnsafeUtility.GetFieldOffset);
            int next=0;bool overlap=false;
            var items=new System.Collections.Generic.List<string>();
            foreach(var field in fields){
                int offset=UnsafeUtility.GetFieldOffset(field);
                if(offset<next){
                    if(!type.IsExplicitLayout)throw new NotSupportedException("Overlapping pixel data fields in "+type);
                    overlap=true;
                }
                // A blittable struct can still hold a raw pointer. Reject
                // unsupported elements before passing them to SizeOf, which
                // asserts in the Editor for non-value types.
                var element=field.FieldType==typeof(IntPtr)&&field.Name=="m_NativePtr"&&
                    type.Namespace=="UnityEngine.XR.ARSubsystems"?Quote("XRNativePtr"):StorageLayout(field.FieldType,raw);
                next=Math.Max(next,offset+UnsafeUtility.SizeOf(field.FieldType));
                items.Add("["+Quote(ARField(type,field.Name))+","+offset+","+element+"]");
            }
            // A CLR fixed buffer declares one field for its first element and
            // reserves the remaining bytes via StructLayout.Size.
            if(raw&&overlap&&type.IsExplicitLayout&&Compiles(type))
                return aliasLayouts[type]="["+UnsafeUtility.SizeOf(type)+","+Quote(TypeKey(type))+",[],true]";
            bool inline=overlap||type.IsDefined(typeof(System.Runtime.CompilerServices.UnsafeValueTypeAttribute),false)||
                items.Count==0&&type.StructLayoutAttribute?.Size>0;
            return "["+UnsafeUtility.SizeOf(type)+","+Quote(TypeKey(type))+",["+string.Join(",",items)+"]"+(inline?",true":"")+"]";
        }

        string PixelOverload(MethodBase method,ParameterInfo[] pars)
        {
            if(method.IsGenericMethod){
                UsesBuffers=true;
                return ","+StorageLayout(method.GetGenericArguments()[0]);
            }
            if(method.Name=="LoadRawTextureData"&&pars.Length==2&&pars[0].ParameterType==typeof(IntPtr)){
                EnableAddresses();
                imports??=new NativeImportTable();
                return ","+Quote("pointer");
            }
            if(method.DeclaringType==typeof(Cubemap)&&method.IsConstructor&&pars.Length>=3){
                if(pars[1].ParameterType==typeof(TextureFormat))
                    return pars[2].ParameterType==typeof(bool)?"":","+Quote("levels");
                return ","+Quote(pars[1].ParameterType==typeof(GraphicsFormat)?"graphics":"default");
            }
            if(method.IsConstructor||method.Name=="Reinitialize"||method.Name=="Resize"){
                if(pars.Length<3)return "";
                if(pars[2].ParameterType==typeof(TextureFormat))
                    return pars[3].ParameterType==typeof(bool)?"":","+Quote("levels");
                return ","+Quote(pars[2].ParameterType==typeof(GraphicsFormat)?"graphics":"default");
            }
            return "";
        }
    }

    internal sealed partial class AssetCompiler
    {
        // Read the actual GPU layout without changing Read/Write or
        // reimporting the asset. A display preview can have a different
        // resolution, mip chain, compression or color format.
        static byte[] CaptureUpload(Texture2D texture,JObject info)
        {
            if(!SystemInfo.supportsAsyncGPUReadback)
                throw new InvalidDataException("GPU readback of a non-readable asset requires a graphics device in the editor.");
            var format=texture.graphicsFormat;
            var levels=new JArray();
            int blockWidth=(int)GraphicsFormatUtility.GetBlockWidth(format);
            int blockHeight=(int)GraphicsFormatUtility.GetBlockHeight(format);
            int stride=(int)GraphicsFormatUtility.GetBlockSize(format);
            if(Math.Min(stride,Math.Min(blockWidth,blockHeight))<1)
                throw new InvalidDataException("Invalid readback format "+format);
            using var stream=new MemoryStream();
            for(int mip=0;mip<texture.mipmapCount;mip++){
                int width=Math.Max(1,texture.width>>mip),height=Math.Max(1,texture.height>>mip);
                long size=((width+blockWidth-1L)/blockWidth)*((height+blockHeight-1L)/blockHeight)*stride;
                if(size<1||size+stream.Length>16777216)throw new InvalidDataException("GPU mip data exceeds 16 MiB.");
                var r=UnityEngine.Rendering.AsyncGPUReadback.Request(texture,mip);
                r.WaitForCompletion();
                if(r.hasError||r.width!=width||r.height!=height||r.layerCount!=1||r.layerDataSize!=size)
                    throw new InvalidDataException("No matching GPU level "+mip+" of "+format+". Check texture streaming and the active mip limit.");
                var raw=r.GetData<byte>().ToArray();
                levels.Add(new JObject{{"width",width},{"height",height},{"offset",stream.Length},{"length",size}});
                stream.Write(raw,0,raw.Length);
            }
            info["gpuLayout"]=new JObject{{"levels",levels},{"stride",stride},{"blockWidth",blockWidth},{"blockHeight",blockHeight}};
            return stream.ToArray();
        }

        void StorePixels(JObject blocks,Texture2D t,JObject info,byte[] raw)
        {
            int length=raw.Length;
            info["byteCount"]=length;
            if(length==0)return;
            bool same=true;
            for(int i=1;i<length;i++)if(raw[i]!=raw[0]){same=false;break;}
            if(same){info["fill"]=(int)raw[0];return;}
            var id=Hash(raw).Substring(0,24);
            info["block"]=id;
            if(blocks[id]!=null)return;
            using var output=new MemoryStream();
            using(var zip=new DeflateStream(output,System.IO.Compression.CompressionLevel.Optimal,true))
                zip.Write(raw,0,length);
            var bytes=output.ToArray();
            if(bytes.Length>=length)bytes=raw;
            blocks[id]=Convert.ToBase64String(bytes);
            report.assets["pixels/"+t.name+"/"+id.Substring(0,8)]=bytes.Length;
        }

        // PolygonCollider2D.CreateFromSprite can request any alpha threshold,
        // including on a texture that game scripts cannot read. Capture only
        // the base mip's alpha and share it across all sprites on an atlas.
        internal void CaptureSpriteMasks(JObject doc)
        {
            var blocks=doc["pixelBlocks"] as JObject??new JObject();
            foreach(var pair in spriteCache){
                var sprite=pair.Key;
                if(!sprite||!sprite.texture)continue;
                var id=(string)sprites[pair.Value]["texture"];
                if(string.IsNullOrEmpty(id)||!(textureInfo[id] is JObject info)||info["spriteAlpha"]!=null)continue;
                var source=sprite.texture;
                try{
                    if(source.width>4096||source.height>4096)throw new InvalidDataException("Sprite masks support up to 4096 pixels per edge.");
                    int size=checked(source.width*source.height);
                    var alpha=new JObject{{"width",source.width},{"height",source.height}};
                    if(!GraphicsFormatUtility.HasAlphaChannel(source.graphicsFormat)){
                        alpha["fill"]=255;
                    }else{
                        var raw=new byte[size];
                        if(source.isReadable){
                            var pixels=source.GetPixels32(0);
                            if(pixels.Length!=size)throw new InvalidDataException("Unexpected base mip dimensions.");
                            for(int i=0;i<size;i++)raw[i]=pixels[i].a;
                        }else{
                            if(!SystemInfo.supportsAsyncGPUReadback)
                                throw new InvalidDataException("Enable Read/Write on the sprite texture or export with a graphics device.");
                            var request=UnityEngine.Rendering.AsyncGPUReadback.Request(source,0,TextureFormat.RGBA32);
                            request.WaitForCompletion();
                            if(request.hasError||request.width!=source.width||request.height!=source.height)
                                throw new InvalidDataException("Cannot read base mip. Check texture streaming and the active mip limit.");
                            var pixels=request.GetData<Color32>();
                            for(int i=0;i<size;i++)raw[i]=pixels[i].a;
                        }
                        StorePixels(blocks,source,alpha,raw);
                    }
                    info["spriteAlpha"]=alpha;
                }catch(Exception e){
                    report.Error("PS342",source.name,"Cannot preserve sprite collision alpha. "+e.GetBaseException().Message);
                }
            }
            if(blocks.Count>0)doc["pixelBlocks"]=blocks;
        }

        // Keep the exact CPU byte layout independently of the resized
        // display image. Do this only after reachability analysis. Reading
        // the authoring texture must never change the importer or asset.
        internal void CapturePixelBlocks(JObject doc,bool textureReadback)
        {
            var blocks=new JObject();
            var defaults=new JObject();
            foreach(DefaultFormat f in Enum.GetValues(typeof(DefaultFormat)))
                defaults[((int)f).ToString()]=(int)SystemInfo.GetGraphicsFormat(f);
            doc["defaultFormats"]=defaults;
            foreach(var pair in textureCache){
                if(pair.Key is Cubemap cube&&cube){
                    CubePixels(cube,(JObject)textureInfo[pair.Value],blocks);
                    continue;
                }
                if(!(pair.Key is Texture2D t)||!t||(!t.isReadable&&!textureReadback))continue;
                var info=(JObject)textureInfo[pair.Value];
                if((int)info["sourceWidth"]==0||(int)info["sourceHeight"]==0){
                    info["byteCount"]=0;
                    continue;
                }
                try{
                    if(t.width>4096||t.height>4096||t.isReadable&&t.GetRawTextureData<byte>().Length>16777216){
                        report.Error("PS342",t.name,"Texture data exceeds 16 MiB or 4096 pixels per edge. Reduce the source resolution.");
                        continue;
                    }
                    byte[] raw=t.isReadable?t.GetRawTextureData():CaptureUpload(t,info);
                    StorePixels(blocks,t,info,raw);
                }catch(Exception ex){
                    report.Error("PS342",t.name,"Could not preserve texture storage. "+ex.GetBaseException().Message);
                }
            }
            if(blocks.Count>0)doc["pixelBlocks"]=blocks;
        }
    }
}
