using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Run before residual coding so comparisons are against original CPU
        // bytes. Never alias a live Mesh or a quantized render buffer.
        void PackCollisionMeshes()
        {
            if(!(data["collisionMeshes"] is JArray rows))return;
            var savings=0;
            var updates=new List<(int index,JObject row)>();
            foreach(var pair in collisionMeshIds)
            {
                if(!(rows[pair.Value]?.Value<string>() is string source)||source.Length<4096)continue;
                int id=-1;
                JObject original=null;
                if(!pair.Key.Item2&&editableIds.TryGetValue(pair.Key.Item1,out int edit)){
                    original=editableMeshes[edit] as JObject;
                    id=edit;
                }
                if(!SurfaceArchive.Encode(source,original,id,out var packed))continue;
                int gain=MeshResiduals.Size(source)-MeshResiduals.Size((string)packed["body"]);
                if(gain<=112)continue;
                savings+=gain-112;
                updates.Add((pair.Value,packed));
            }
            if(savings<4096)return;
            foreach(var update in updates)rows[update.index]=update.row;
            data["surfaceArchive"]=1;
        }
    }

    // Store the cooked face order, original triangle numbers and edge flags
    // verbatim in separate byte planes. A median-split BVH is determined by
    // its ordered faces. Check the partition before eliding its nodes.
    internal static class SurfaceArchive
    {
        static bool Shared(byte[] surface,int n,int flags,JObject row,out int skip)
        {
            skip=0;
            if(row==null||(int)row["n"]!=n||((int)row["flags"]&2048)!=0||
               !(row["bytes"]?.Value<string>() is string payload))return false;
            var raw=Convert.FromBase64String(payload);
            int target=20;
            bool Same(int offset,int bytes){
                if(offset+bytes>raw.Length)return false;
                for(int i=0;i<bytes;i++)if(raw[offset+i]!=surface[target++])return false;
                return true;
            }
            if(!Same(0,n*12))return false;
            if((flags&6)==0)return true;
            int f=(int)row["flags"];
            skip=n*4*(((f&1)!=0?3:0)+((f&2)!=0?4:0)+((f&4)!=0?4:0));
            for(int j=0;j<2;j++){
                bool needed=(flags&(2<<j))!=0,has=(f&(8<<j))!=0;
                if(!needed&&j==0&&(flags&4)!=0&&has)return false;
                if(!needed)continue;
                if(!has||!row["layout"].Any(a=>(int)a[0]==4+j&&(int)a[2]==2)||
                   !Same(n*12+skip+(j==1&&(flags&2)!=0?n*8:0),n*8))return false;
            }
            return true;
        }

        internal static bool Encode(string source,JObject original,int id,out JObject row)
        {
            row=null;
            var raw=Convert.FromBase64String(source);
            int Read(int i)=>BitConverter.ToInt32(raw,i);
            if(raw.Length<20||Read(0)!=0x31534d50||!BitConverter.IsLittleEndian)return false;
            int flags=Read(4),n=Read(8),faces=Read(12),length=Read(16);
            if(flags<0||flags>15||n<3||n>131072||faces<1||faces>131072||length<1||length>2*faces)return false;
            int bytes=n*(12+((flags&2)!=0?8:0)+((flags&4)!=0?8:0));
            int stride=((flags&8)!=0?12:6)+((flags&1)==0?4:0);
            int start=20+bytes+32*length;
            if(start+faces*stride!=raw.Length)return false;
            int index=0;
            bool Partition(int first,int count){
                if(index>=length)return false;
                int p=20+bytes+32*index++;
                if(count<=8)return Read(p+24)==first&&Read(p+28)==count;
                int left=count/2;
                return Read(p+28)==0&&Partition(first,left)&&Read(p+24)==index&&Partition(first+left,count-left);
            }
            if(!Partition(0,faces)||index!=length)return false;
            bool shared=Shared(raw,n,flags,original,out var skip);
            int prefix=20+(shared?0:bytes);
            var body=new byte[prefix+faces*stride];
            Buffer.BlockCopy(raw,0,body,0,prefix);
            int pos=prefix;
            for(int j=0;j<stride;j++)
                for(int i=0;i<faces;i++)body[pos++]=raw[start+i*stride+j];
            row=new JObject{{"body",Convert.ToBase64String(body)}};
            if(shared){row["source"]=id;row["skip"]=skip;}
            return true;
        }
    }
}
