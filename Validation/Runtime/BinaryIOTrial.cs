using System;
using System.IO;
using System.IO.Hashing;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

public sealed class BinaryIOTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    void Require(bool ok,string msg){ if(!ok)throw new Exception(msg);checks++; }
    void Take(float value){samples[count++]=value;}
    void Bytes(byte[] data){foreach(var b in data)Take(b);}
    sealed class ChunkReader:Stream
    {
        readonly MemoryStream storage;
        public int hits;
        public ChunkReader(byte[] data){storage=new MemoryStream(data,false);}
        public override long Position{ get=>storage.Position;set=>storage.Position=value; }
        public override bool CanRead=>true;
        public override bool CanWrite=>false;
        public override bool CanSeek=>true;
        public override long Length=>storage.Length;
        public override void Flush(){}
        public override void SetLength(long v)=>throw new NotSupportedException();
        public override long Seek(long offset,SeekOrigin from)=>storage.Seek(offset,from);
        public override int Read(byte[] b,int offset,int size){hits++;return storage.Read(b,offset,Math.Min(7,size));}
        public override void Write(byte[] b,int offset,int size)=>throw new NotSupportedException();
        protected override void Dispose(bool closing){if(closing)storage.Dispose();base.Dispose(closing);}
    }
    void Values(){
        using var s=new MemoryStream(3);
        using(var w=new BinaryWriter(s,new UTF8Encoding(false,true),true)){
            w.Write(true);w.Write((sbyte)-65);w.Write((ushort)47851);w.Write(-5263107);
            w.Write(0x81938475FFFF1234UL);w.Write(-9223372036854774912L);
            w.Write(-3.625f);w.Write(7.0/3.0);w.Write(-982451653.0213745M);
            w.Write('λ');w.Write("水 gem 🪐\0ß");
            w.Write(new string('界',99));w.Write(new byte[]{4,5,6,7},1,2);
            w.Flush();
            Require(s.Position==s.Length,"writer position");
        }
        Take(s.Capacity);Take(s.Length);
        var data=s.ToArray();Bytes(data);
        using var chunks=new ChunkReader(data);
        using(var r=new BinaryReader(chunks,Encoding.UTF8,true)){
            Require(r.ReadBoolean()&&r.ReadSByte()==-65&&r.ReadUInt16()==47851,"small");
            Require(r.ReadInt32()==-5263107&&r.ReadUInt64()==0x81938475FFFF1234UL&&r.ReadInt64()==-9223372036854774912L,"long");
            Require(r.ReadSingle()==-3.625f&&r.ReadDouble()==7.0/3.0&&r.ReadDecimal()==-982451653.0213745M,"fraction");
            Require(r.PeekChar()=='λ'&&r.ReadChar()=='λ',"char");
            Require(r.ReadString()=="水 gem 🪐\0ß","UTF8");
            Require(r.ReadString()==new string('界',99),"multi");
            Require(r.ReadByte()==5&&r.ReadByte()==6,"raw");
            bool end=false;
            try{r.ReadInt16();}catch(EndOfStreamException){end=true;}
            Require(end,"truncated");
        }
        Take(chunks.Position);Take(chunks.hits);
        Require(chunks.Position==chunks.Length,"leave open");
        Require(s.Seek(-2,SeekOrigin.End)==s.Length-2,"seek");
        s.SetLength(s.Length+6);
        Require(s.ReadByte()==5&&s.ReadByte()==6&&s.ReadByte()==0,"expand zero");
        Require(s.TryGetBuffer(out var source)&&source.Array==s.GetBuffer(),"buffer");
        using var part=new MemoryStream(source.Array,1,7,true,true);
        Require(part.Position==0&&part.Length==7&&part.ReadByte()==191,"window");
        part.WriteByte(76);
        Require(s.GetBuffer()[2]==76,"alias");
        part.Position=0;
        var dest=new byte[10];
        Require(part.Read(dest.AsSpan(1,8))==7,"span read");Bytes(dest);
        part.Position=1;
        part.Write(new byte[]{17,66}.AsSpan());
        Require(s.GetBuffer()[2]==17&&s.GetBuffer()[3]==66,"span write");
        using var tmp=new MemoryStream();
        part.WriteTo(tmp);
        Require(tmp.Length==part.Length,"write to");
        tmp.Position=0;
        using var buffered=new BufferedStream(tmp,4);
        Require(buffered.ReadByte()==191,"buffer read");
        buffered.Seek(2,SeekOrigin.Current);
        Require(buffered.Position==3,"read ahead");
        buffered.WriteByte(13);
        buffered.Flush();
        Require(tmp.GetBuffer()[3]==13,"write back");
        Bytes(tmp.ToArray());
    }

    async Task Streamed(){
        var bytes=new byte[277];
        for(int i=0;i<bytes.Length;i++)bytes[i]=(byte)(i*i+31*i);
        using var input=new MemoryStream(bytes);
        using var tmp=new MemoryStream();
        await input.CopyToAsync(tmp,16,CancellationToken.None);
        Require(tmp.ToArray().AsSpan().SequenceEqual(bytes),"copy");
        tmp.Position=1;
        var a=new byte[47];
        int n=await tmp.ReadAsync(a.AsMemory(2,31));
        Require(n==31&&a.AsSpan(2,n).SequenceEqual(bytes.AsSpan(1,n)),"read memory");
        await tmp.WriteAsync(a.AsMemory(4,7));
        Require(tmp.GetBuffer()[35]==a[7],"write memory");
        await tmp.FlushAsync();
        tmp.Position=0;
        var h=new XxHash128(73);
        h.Append(tmp);
        var one=h.GetHashAndReset();
        Bytes(one);
        tmp.Position=0;
        await h.AppendAsync(tmp);
        var two=h.GetHashAndReset();
        Require(one.AsSpan().SequenceEqual(two),"async digest");Bytes(two);
        bool stopped=false;
        try{await tmp.ReadAsync(a,0,a.Length,new CancellationToken(true));}
        catch(OperationCanceledException){stopped=true;}
        Require(stopped,"canceled");
        var dead=new MemoryStream(bytes,false);
        dead.Dispose();
        Require(!dead.CanRead&&!dead.CanWrite&&!dead.CanSeek,"dispose");
        Require(dead.ToArray().Length==bytes.Length,"after dispose");
    }
    async void Start(){
        try{Values();await Streamed();complete=true;}catch(Exception e){failure=e.GetType().Name+" "+e.Message;}
    }
}
