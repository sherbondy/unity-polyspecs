using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal sealed partial class AssetCompiler
    {
        // A basis only predicts bits. Never replace the original mesh with
        // a quantized renderer or use an index remap to reorder CPU data.
        internal string MeshBasis(Mesh mesh)
        {
            foreach(bool tangent in new[]{false,true})
                foreach(bool color in new[]{false,true})
                if(meshCache.TryGetValue((mesh,tangent,color),out var chunks)&&chunks.Count==1&&
                   chunks[0].sub==0&&mesh.subMeshCount==1)return chunks[0].id;
            return null;
        }
    }

    internal sealed partial class SceneCompiler
    {
        void PackEditableMeshes()
        {
            var savings=0;
            var updates=new List<(JObject row,string basis,string payload)>();
            foreach(var pair in editableIds)
            {
                if(!(editableMeshes[pair.Value] is JObject row)||
                   !(row["bytes"]?.Value<string>() is string source)||source.Length<4096)continue;
                var key=assets.MeshBasis(pair.Key);
                var basis=key==null?null:assets.meshes[key] as JObject;
                if(!MeshResiduals.Encode(row,basis,out var packed,out bool used))continue;
                int gain=MeshResiduals.Size(source)-MeshResiduals.Size(packed);
                if(gain<=96)continue;
                savings+=gain-96;
                updates.Add((row,used?key:"",packed));
            }
            // Leave tiny projects untouched. Include the decoder only when
            // the measured reduction also covers its packaged source.
            if(savings<4096)return;
            foreach(var item in updates)
            {
                item.row["basis"]=item.basis;
                item.row["bytes"]=item.payload;
            }
            data["meshResiduals"]=1;
        }
    }

    // The predictor for each float is a reconstruction from the immutable
    // draw chunk, or the preceding word in that component. The signed
    // difference, folded into an unsigned integer, corrects every bit.
    internal static class MeshResiduals
    {
        internal static int Size(string value)
        {
            byte[] bytes=Encoding.ASCII.GetBytes(value);
            using var output=new MemoryStream();
            using(var zip=new DeflateStream(output,System.IO.Compression.CompressionLevel.Fastest,true))
                zip.Write(bytes,0,bytes.Length);
            return checked((int)output.Length);
        }

        internal static bool Encode(JObject row,JObject basis,out string result,out bool used)
        {
            result=null;used=false;
            int n=(int)row["n"],flags=(int)row["flags"];
            int count=((JArray)row["parts"]).Sum(p=>(int)p[0]);
            if(n<=0||n>262144||count<0||count>1572864)return false;
            var raw=Convert.FromBase64String((string)row["bytes"]);
            if(raw.Length%4!=0||!BitConverter.IsLittleEndian)return false;
            var vertices=basis==null?null:Convert.FromBase64String((string)basis["v"]);
            var indices=basis==null?null:Convert.FromBase64String((string)basis["i"]);
            bool predict=vertices!=null&&n<=65535&&vertices.Length==40+14*n&&indices.Length==count*2;
            used=predict;
            var low=new double[5];var range=new double[5];
            if(predict)for(int j=0;j<5;j++){
                low[j]=BitConverter.ToSingle(vertices,j*4);
                range[j]=BitConverter.ToSingle(vertices,20+j*4);
            }
            // The position/UV prediction deliberately uses 2^-16, not
            // 1/65535. Its product with two float inputs is exact in double
            // even if one of the hosts performs a fused multiply and add.
            uint Guess(int channel,int axis,int i,uint prev)
            {
                if(!predict)return prev;
                if(channel==12)return BitConverter.ToUInt16(indices,i*2);
                int offset=40+i*14;
                if(channel==1)return unchecked((uint)BitConverter.SingleToInt32Bits((float)((sbyte)vertices[offset+6+axis]/127.0)));
                if(channel!=0&&(channel!=4||axis>1))return prev;
                int k=channel==0?axis:3+axis;
                ushort code=BitConverter.ToUInt16(vertices,offset+(channel==0?0:10)+2*axis);
                float f=(float)(low[k]+range[k]*(code/65536.0));
                return unchecked((uint)BitConverter.SingleToInt32Bits(f));
            }
            var lanes=new byte[4*Math.Max(n,count)];
            using var output=new MemoryStream();
            int start=0;
            void Block(int kind,int width,int length)
            {
                for(int axis=0;axis<width;axis++){
                    uint prev=0,combined=0;
                    for(int i=0;i<length;i++){
                        var word=BitConverter.ToUInt32(raw,start+4*(width*i+axis));
                        int error=unchecked((int)(word-Guess(kind,axis,i,prev)));
                        uint value=unchecked((uint)((error<<1)^(error>>31)));
                        prev=word;combined|=value;
                        lanes[i]=(byte)value;
                        lanes[length+i]=(byte)(value>>8);
                        lanes[length*2+i]=(byte)(value>>16);
                        lanes[length*3+i]=(byte)(value>>24);
                    }
                    int mask=0;
                    for(int k=0;k<4;k++)if((combined&(255u<<(k*8)))!=0)mask|=1<<k;
                    output.WriteByte((byte)mask);
                    for(int k=0;k<4;k++)if((mask&(1<<k))!=0)output.Write(lanes,length*k,length);
                }
                start+=length*width*4;
            }
            if((flags&2048)==0)Block(0,3,n);
            if((flags&1)!=0)Block(1,3,n);
            if((flags&2)!=0)Block(2,4,n);
            if((flags&4)!=0)Block(3,4,n);
            for(int i=0;i<8;i++)if((flags&(8<<i))!=0){
                var uv=((JArray)row["layout"]).First(d=>(int)d[0]==4+i);
                Block(4+i,Math.Max(2,(int)uv[2]),n);
            }
            Block(12,1,count);
            if(start!=raw.Length)throw new InvalidDataException("Unexpected editable mesh channel layout.");
            if(output.Length>=raw.Length)return false;
            result=Convert.ToBase64String(output.GetBuffer(),0,(int)output.Length);
            return true;
        }
    }
}
