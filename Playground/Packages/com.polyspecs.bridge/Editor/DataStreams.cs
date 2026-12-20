using System;
using System.Linq;
using System.Reflection;
using Unity.Collections;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal JArray DataStreams {get;private set;}
        static bool DataStreamType(Type t)=>TypeKey(t) is "Unity.Collections.DataStreamReader" or
            "Unity.Collections.DataStreamWriter" or "Unity.Collections.StreamCompressionModel" or
            "Unity.Collections.LowLevel.Unsafe.DataStreamExtensions";

        // Derive the wire format from public APIs on the installed Unity
        // version. Neither Unity source nor native table pointers are shipped.
        // A row describes [minimum uint, payload bits, prefix bits, prefix].
        static JArray PacketCodes(Assembly asm)
        {
            const string ns="Unity.Collections.";
            var modelType=asm.GetType(ns+"StreamCompressionModel");
            var writerType=asm.GetType(ns+"DataStreamWriter");
            var defaults=modelType?.GetProperty("Default",BindingFlags.Public|BindingFlags.Static)?.GetValue(null);
            var calculate=modelType?.GetMethod("CalculateBucket",new[]{typeof(uint)});
            var size=modelType?.GetMethod("GetCompressedSizeInBits",new[]{typeof(uint)});
            var ctor=writerType?.GetConstructor(new[]{typeof(NativeArray<byte>)});
            var write=writerType?.GetMethods().SingleOrDefault(m=>m.Name=="WritePackedUInt"&&m.GetParameters().Length==2);
            var length=writerType?.GetProperty("LengthInBits");
            if(defaults==null||calculate==null||size==null||ctor==null||write==null||length==null)
                throw new NotSupportedException("The installed Unity version does not expose a default packet model.");
            int Bucket(uint v)=>(int)calculate.Invoke(defaults,new object[]{v});
            int Bits(uint v)=>(int)size.Invoke(defaults,new object[]{v});
            var end=Bucket(uint.MaxValue);
            if(end<1||end>255||Bucket(0)!=0)throw new NotSupportedException("Unsupported packet model size.");
            var first=new ulong[end+2];
            first[end+1]=1UL<<32;
            for(int i=1;i<=end;i++){
                uint lo=0,hi=uint.MaxValue;
                while(lo<hi){
                    var mid=lo+((hi-lo)>>1);
                    if(Bucket(mid)<i)lo=mid+1;else hi=mid;
                }
                first[i]=lo;
            }
            var rows=new JArray();
            using(var storage=new NativeArray<byte>(8,Allocator.Temp)){
                ulong Encode(uint v){
                    var writer=ctor.Invoke(new object[]{storage});
                    if(!(bool)write.Invoke(writer,new object[]{v,defaults})||(int)length.GetValue(writer)!=Bits(v))
                        throw new NotSupportedException("Packed integer size disagrees with Unity's writer.");
                    ulong data=0;
                    for(int n=0;n<8;n++)data|=(ulong)storage[n]<<(8*n);
                    return data&((1UL<<Bits(v))-1);
                }
                for(int i=0;i<=end;i++){
                    int payload=0;
                    ulong range=first[i+1]-first[i];
                    while((1UL<<payload)<range&&payload<32)payload++;
                    uint value=(uint)first[i],last=(uint)(first[i+1]-1);
                    int prefix=Bits(value)-payload;
                    if(range==0||prefix<1||prefix>16||Bits(last)!=Bits(value)||Bucket(value)!=i||Bucket(last)!=i)
                        throw new NotSupportedException("Incompatible packed integer range.");
                    var tag=Encode(value);
                    if(tag>=(1UL<<prefix)||Encode(last)!=(tag|((range-1)<<prefix)))
                        throw new NotSupportedException("Incompatible packed integer code.");
                    foreach(JArray prev in rows){
                        ulong mask=(1UL<<Math.Min(prefix,(int)prev[2]))-1;
                        if((tag&mask)==((ulong)prev[3]&mask))
                            throw new NotSupportedException("Ambiguous packed integer prefixes.");
                    }
                    rows.Add(new JArray(value,payload,prefix,(int)tag));
                }
            }
            return rows;
        }

        string DataStreamCall(MethodBase m,string self,string args)
        {
            var owner=m.DeclaringType;
            var pars=m.GetParameters();
            var name=m.Name;
            UsesBuffers=UsesMemoryViews=true;
            EnableAddresses();
            if(pars.Any(p=>p.ParameterType.IsByRefLike))UsesSpans=true;
            DataStreams??=new JArray();
            if(DataStreams.Count==0&&(name.Contains("Packed")||owner.Name=="StreamCompressionModel"))
                DataStreams=PacketCodes(CollectionProbe(owner).Assembly);
            string result="";
            if(m is MethodInfo info&&InlineStorage(info.ReturnType))result=","+InlineDefault(info.ReturnType);
            return "R.dataStreams.call("+Quote(owner.Name)+","+Quote(name)+","+self+","+args+result+")";
        }
    }
}
