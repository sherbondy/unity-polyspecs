using System;
using System.Collections.Generic;
using Unity.Burst;
using Unity.Mathematics;
using Boids;
using Unity.Collections;
using Unity.Collections.LowLevel.Unsafe;
using Unity.Jobs;
using UnityEngine;

// One source file is run in a standalone Unity player and in the Lens.
// Only the output reader and the transport used to save samples differ.
public sealed class StreamTrial : MonoBehaviour
{
    public bool complete;
    [NonSerialized] public string failure;
    public float[] samples=new float[8192];
    public int checks,count;
    void Expect(bool ok){
        if(!ok)throw new Exception("stream check "+checks);
        checks++;
    }
    void Record(float value){samples[count++]=value;}
    void Point(Vector3 value){Record(value.x);Record(value.y);Record(value.z);}
    struct Hit
    {
        public int index;
        public Vector3 point;
        public float weight;
    }

    [BurstCompile]
    struct Scatter:IJobParallelFor
    {
        public NativeStream.Writer writer;
        public void Execute(int index){
            writer.BeginForEachIndex(index);
            for(int j=0;j<index%6;j++){
                var hit=new Hit{
                    index=100*index+j,
                    point=new Vector3(index*.75f,j*.5f,(index-j)*-.25f),
                    weight=(index+j)/8f
                };
                if(j%2==0)writer.Write(hit);
                else writer.Allocate<Hit>()=hit;
            }
            writer.EndForEachIndex();
        }
    }
    [BurstCompile]
    struct Reduce:IJobParallelFor
    {
        [ReadOnly] public NativeStream.Reader reader;
        public NativeArray<Vector3> totals;
        public void Execute(int index){
            int n=reader.BeginForEachIndex(index);
            Vector3 sum=default;
            for(int i=0;i<n;i++){
                Hit h=reader.Read<Hit>();
                sum+=h.point*h.weight;
            }
            reader.EndForEachIndex();
            totals[index]=sum;
        }
    }

    void Parallel(){
        const int groups=40;
        var stream=new NativeStream(groups,Allocator.TempJob);
        var sums=new NativeArray<Vector3>(groups,Allocator.TempJob);
        var gen=new Scatter{writer=stream.AsWriter()};
        var consume=new Reduce{reader=stream.AsReader(),totals=sums};
        var start=gen.Schedule(groups,4);
        var handle=consume.Schedule(groups,3,start);
        handle.Complete();
        var read=stream.AsReader();
        int total=0;
        Expect(read.ForEachCount==groups&&!stream.IsEmpty());
        var flat=stream.ToNativeArray<Hit>(Allocator.Temp);
        for(int i=0;i<groups;i++){
            int n=read.BeginForEachIndex(i);
            Record(n);
            Point(sums[i]);
            Expect(n==i%6);
            for(int j=0;j<n;j++){
                var backup=read;
                Hit peek=read.Peek<Hit>();
                Expect(read.RemainingItemCount==n-j);
                Hit item=read.Read<Hit>();
                Hit earlier=backup.Read<Hit>();
                Expect(item.index==100*i+j&&flat[total].index==item.index&&peek.index==item.index&&earlier.index==item.index);
                Record(item.index);Point(item.point);Record(item.weight);
                Record(read.RemainingItemCount);
                total++;
            }
            read.EndForEachIndex();
        }
        Expect(stream.Count()==total&&read.Count()==total&&total==flat.Length);
        flat.Dispose();
        stream.Dispose(handle).Complete();
        Expect(!stream.IsCreated);
        sums.Dispose();
    }

    unsafe void Fragments(){
        var tape=new NativeStream(3,Allocator.Temp);
        var w=tape.AsWriter();
        Expect(w.ForEachCount==3);
        w.BeginForEachIndex(2);
        w.Write((byte)31);
        var data=w.Allocate(4013);
        for(int i=0;i<4013;i++)data[i]=(byte)((13*i+29)&255);
        w.Write(2.75f);
        var next=w.Allocate(200);
        for(int i=0;i<200;i++)next[i]=(byte)i;
        w.EndForEachIndex();
        w.BeginForEachIndex(0);
        FixedString32Bytes title="Rêve 9";
        var list=new FixedList32Bytes<int>();
        list.Add(101);list.Add(202);
        w.Write(title);w.Write(list);
        w.EndForEachIndex();
        var r=tape.AsReader();
        Expect(r.BeginForEachIndex(0)==2);
        var text=r.Read<FixedString32Bytes>();
        Expect(text.ToString()=="Rêve 9");
        for(int i=0;i<text.Length;i++)Record(text[i]);
        var numbers=r.Read<FixedList32Bytes<int>>();
        Record(numbers[1]);Expect(numbers[0]==101);
        r.EndForEachIndex();
        Expect(r.BeginForEachIndex(1)==0);
        r.EndForEachIndex();
        Expect(r.BeginForEachIndex(2)==4);
        Record(r.Read<byte>());
        var other=r.GetUnsafeReader();
        var checkpoint=other.State;
        Record(other.ReadUnsafePtr(4013)[4009]);
        other.State=checkpoint;
        Record(other.ReadUnsafePtr(4013)[4009]);
        var bytes=r.ReadUnsafePtr(4013);
        for(int i=0;i<4013;i+=29)Record(bytes[i]);
        Record(r.Read<float>());
        var end=r.ReadUnsafePtr(200);
        for(int i=0;i<200;i+=3)Record(end[i]);
        Expect(r.RemainingItemCount==0);
        r.EndForEachIndex();
        tape.Dispose();
        var scratch=new UnsafeStream(4,Allocator.Temp);
        var raw=scratch.AsWriter();
        raw.BeginForEachIndex(1);
        for(int i=0;i<71;i++)raw.Write((short)(-337+i*114));
        raw.EndForEachIndex();
        var array=scratch.ToNativeArray<short>(Allocator.Temp);
        var reader=scratch.AsReader();
        Expect(reader.Count()==71&&reader.BeginForEachIndex(1)==71);
        for(int i=0;i<array.Length;i++){
            var v=reader.Read<short>();
            Record(v);
            Expect(v==array[i]);
        }
        reader.EndForEachIndex();
        array.Dispose();scratch.Dispose();
    }

    unsafe void Owners(){
        var list=new NativeList<int>(24,Allocator.TempJob);
        for(int i=0;i<18;i++)list.Add(i*7);
        var p=NativeListUnsafeUtility.GetUnsafePtr(list);
        var q=NativeListUnsafeUtility.GetUnsafeReadOnlyPtr(list);
        for(int i=0;i<17;i+=2)p[i]=list[i+1]+11;
        for(int i=0;i<18;i++){Record(q[i]);Expect(q[i]==list[i]);}
        var cell=new NativeReference<int>(5,Allocator.TempJob);
        var value=NativeReferenceUnsafeUtility.GetUnsafePtr(cell);
        *value=10;
        Record(*NativeReferenceUnsafeUtility.GetUnsafeReadOnlyPtr(cell));
        Expect(*NativeReferenceUnsafeUtility.GetUnsafePtrWithoutChecks(cell)==cell.Value);
        var counts=new NativeArray<int>(1,Allocator.TempJob);
        counts[0]=6;
        var a=NativeStream.ScheduleConstruct(out NativeStream first,list,default,Allocator.TempJob);
        var b=NativeStream.ScheduleConstruct(out NativeStream second,counts,a,Allocator.TempJob);
        var c=NativeStream.ScheduleConstruct(out NativeStream third,cell,b,Allocator.TempJob);
        c.Complete();
        Record(first.ForEachCount);Record(second.ForEachCount);Record(third.ForEachCount);
        Expect(first.ForEachCount==18&&second.ForEachCount==6&&third.ForEachCount==10);
        first.Dispose();second.Dispose();third.Dispose();
        cell.Dispose();counts.Dispose();list.Dispose();
    }

    void Queues(){
        var native=new NativeQueue<int>(Allocator.TempJob);
        var low=new UnsafeQueue<int>(Allocator.TempJob);
        var a=native.AsParallelWriter();
        var b=low.AsParallelWriter();
        for(int i=0;i<35;i++){a.Enqueue(i);b.Enqueue(i);}
        for(int i=0;i<4;i++)Expect(native.Dequeue()==low.Dequeue());
        var aa=native.AsReadOnly();
        var bb=low.AsReadOnly();
        Record(aa.Count);Record(bb.Count);
        for(int i=0;i<aa.Count;i++){Record(aa[i]);Record(bb[i]);}
        int n=0;
        foreach(int value in aa){Record(value);n++;}
        Record(n);n=0;
        foreach(int value in bb){Record(value);n++;}
        Record(n);
        Expect(native.Peek()==low.Peek());
        var values=low.ToArray(Allocator.Temp);
        while(low.TryDequeue(out int sample)){
            Record(sample);
            Expect(sample==native.Dequeue());
        }
        Expect(low.IsEmpty()&&native.IsEmpty());
        Expect(values.Length==31&&values[0]==4);
        values.Dispose();native.Dispose();low.Dispose(default).Complete();
        Expect(!low.IsCreated&&!native.IsCreated);
    }

    unsafe void Lists(){
        var list=new UnsafeList<int>(3,Allocator.TempJob,NativeArrayOptions.ClearMemory);
        Record(list.Capacity);
        Expect(list.IsCreated&&list.IsEmpty);
        list.Add(-3);list.AddReplicate(14,3);
        list.ElementAt(2)=-5;
        int* start=list.GetUnsafePtr();
        Expect(start==list.Ptr);
        start[1]=1;
        var writer=list.AsParallelWriter();
        Expect(writer.ListData->Length==4);
        writer.AddNoResize(7);
        var fixedList=list.AsParallelReader();
        Expect(fixedList.Length==5&&fixedList.GetUnsafeReadOnlyPtr()[0]==-3);
        writer.AddRangeNoResize(new ReadOnlySpan<int>(new[]{1,8,3}));
        list.AddRangeNoResize(start,3);
        Record(list.m_length);Record(list.m_capacity);
        for(int i=0;i<list.Length;i++)Record(list[i]);
        var alias=new UnsafeList<int>(list.Ptr,list.Length);
        alias[3]=551;
        Expect(list[3]==551);
        alias.Dispose();
        list.InsertRange(1,3);list[1]=66;list[2]=77;list[3]=88;
        list.RemoveAtSwapBack(9);
        list.RemoveRangeSwapBack(2,3);
        list.RemoveAt(1);list.RemoveRange(1,2);
        list.InsertRangeWithBeginEnd(0,2);
        list[0]=4;list[1]=6;
        var view=list.AsReadOnly();
        Expect(!view.IsEmpty&&view.IsCreated);
        Record(view.Length);Record(view.IndexOf(6));
        Record(list.Contains(7)?1:0);
        Record(fixedList.IndexOf(4));
        foreach(var value in view)Record(value);
        var cursor=list.GetEnumerator();
        Expect(cursor.MoveNext());Record(cursor.Current);
        cursor.Reset();Expect(cursor.MoveNext());Record(cursor.Current);
        cursor.Dispose();
        var span=list.AsSpan();
        span[1]+=7;
        var right=new UnsafeList<int>(0,Allocator.TempJob);
        right.CopyFrom(view.AsReadOnlySpan());
        Expect(list.ArraysEqual(right));
        right.AddRange(list);
        right.AddRange(list.GetUnsafeReadOnlyPtr(),list.Length);
        right.AddRange(list.AsReadOnlySpan());
        right.Capacity=64;
        right.AddRangeNoResize(list);
        Record(right.Capacity);
        right.TrimExcess();Record(right.Capacity);
        right.Resize(right.Length+6,NativeArrayOptions.ClearMemory);
        Record(right.Length);Record(right.Capacity);
        foreach(int n in right)Record(n);
        right.Clear();right.SetCapacity(5);Record(right.Capacity);
        right.Length=3;
        right[0]=88;right[1]=-5;right[2]=11;
        ReadOnlySpan<int> tail=right;
        Record(tail.Length);Record(tail[2]);
        var more=UnsafeList<Vector3>.Create(1,Allocator.TempJob);
        more->Add(new Vector3(-1,2,-3));
        for(int i=0;i<19;i++)more->Add(new Vector3(i,i*i,2*i));
        more->Ptr[2].x=5;
        Record(more->Length);Record(more->Capacity);
        for(int i=0;i<more->Length;i++)Point((*more)[i]);
        UnsafeList<Vector3>.Destroy(more);
        right.Dispose(default).Complete();list.Dispose();
        Expect(!list.IsCreated);
    }

    unsafe void Rings(){
        int* storage=stackalloc int[7];
        var borrowed=new UnsafeRingQueue<int>(storage,7);
        var ring=new UnsafeRingQueue<int>(7,Allocator.TempJob);
        Record(borrowed.Capacity);Record(ring.Capacity);
        Expect(ring.IsCreated&&borrowed.IsCreated);
        for(int i=0;i<128;i++){
            if(i%3==0&&!ring.IsEmpty)Expect(ring.Dequeue()==borrowed.Dequeue());
            int v=3*i+1;
            bool left=borrowed.TryEnqueue(v),right=ring.TryEnqueue(v);
            Expect(left==right);
            Record(left?1:0);Record(ring.Length);
        }
        while(ring.TryDequeue(out int value)){Expect(borrowed.Dequeue()==value);Record(value);}
        Expect(ring.IsEmpty&&borrowed.IsEmpty);
        ring.Enqueue(-9);Record(ring.Dequeue());
        for(int i=0;i<7;i++)Record(storage[i]);
        ring.Dispose(default).Complete();borrowed.Dispose();
        Expect(!borrowed.IsCreated&&!ring.IsCreated);
    }

    void Capture(DataStreamWriter writer){
        var array=writer.AsNativeArray();
        Expect(!writer.HasFailedWrites&&writer.Length==array.Length);
        Record(writer.Length);Record(writer.LengthInBits);
        for(int i=0;i<array.Length;i++)Record(array[i]);
    }

    unsafe void Bytes(){
        var backing=new NativeArray<byte>(160,Allocator.Temp);
        var writer=new DataStreamWriter(backing);
        Expect(writer.IsCreated&&DataStreamReader.IsLittleEndian&&DataStreamWriter.IsLittleEndian);
        Record(writer.Capacity);
        writer.WriteByte(97);
        var saved=writer;
        writer.WriteUShort(0);
        writer.WriteShort(-1997);writer.WriteUShort(41112);
        writer.WriteInt(-2100000000);writer.WriteUInt(0xfedc4321u);
        const long a=-0x10123456789ABCDE;
        const ulong b=0xFAA0123456789ABCUL;
        writer.WriteLong(a);writer.WriteULong(b);
        writer.WriteShortNetworkByteOrder(-8911);
        writer.WriteUShortNetworkByteOrder(0xFE10);
        writer.WriteIntNetworkByteOrder(0x8FED112);
        writer.WriteUIntNetworkByteOrder(0xA1BADCC0u);
        writer.WriteFloat(-0.25f);writer.WriteDouble(Math.PI);
        var src=new NativeArray<byte>(new byte[]{78,101,116,33},Allocator.Temp);
        writer.WriteBytes(src);
        var small=new Span<byte>(new byte[]{7,8,9});
        writer.WriteBytes(small);
        byte* address=stackalloc byte[64];
        address[0]=88;address[1]=99;
        writer.WriteBytesUnsafe(address,2);
        saved.WriteUShort((ushort)writer.Length);
        Expect(saved.Length==3);
        Capture(writer);
        var reader=new DataStreamReader(writer.AsNativeArray());
        Expect(reader.IsCreated&&reader.ReadByte()==97&&reader.ReadUShort()==reader.Length);
        var copy=reader;
        Expect(reader.ReadShort()==-1997&&reader.ReadUShort()==41112);
        Expect(reader.ReadInt()==-2100000000&&reader.ReadUInt()==0xfedc4321u);
        Expect(reader.ReadLong()==a&&reader.ReadULong()==b);
        Expect(reader.ReadShortNetworkByteOrder()==-8911&&reader.ReadUShortNetworkByteOrder()==0xFE10);
        Expect(reader.ReadIntNetworkByteOrder()==0x8FED112&&reader.ReadUIntNetworkByteOrder()==0xA1BADCC0u);
        Expect(reader.ReadFloat()==-.25f&&reader.ReadDouble()==Math.PI);
        reader.ReadBytes(src);
        for(int i=0;i<4;i++)Record(src[i]);
        reader.ReadBytes(small);
        for(int i=0;i<3;i++)Record(small[i]);
        reader.ReadBytesUnsafe(address+8,2);
        Record(address[8]);Record(address[9]);
        Expect(reader.GetBytesRead()==writer.Length&&!reader.HasFailedReads);
        Expect(copy.ReadShort()==-1997);
        copy.SeekSet(0);Expect(copy.ReadByte()==97);
        Expect(((byte*)reader.GetUnsafeReadOnlyPtr())[1]==writer.Length);
        writer.Clear();Expect(writer.Length==0);
        var pointed=DataStreamExtensions.Create(address,64);
        pointed.WriteUInt(0xfffeee00u);pointed.WriteByte(8);
        var second=new DataStreamWriter(address+5,59);
        second.WriteByte(251);second.WriteUShort(65000);
        for(int i=0;i<8;i++)Record(address[i]);
        var limited=new DataStreamWriter(3,Allocator.Temp);
        Expect(limited.WriteRawBits(5,3));
        Expect(!limited.WriteInt(9)&&limited.HasFailedWrites);
        Record(limited.LengthInBits);
        limited.Clear();Expect(!limited.HasFailedWrites);
        var over=new DataStreamWriter(5,Allocator.Temp);
        Expect(!over.WritePackedULong(ulong.MaxValue,StreamCompressionModel.Default));
        Record(over.LengthInBits);Expect(over.HasFailedWrites);
        src.Dispose();backing.Dispose();
    }

    void Unsigned(){
        var m=StreamCompressionModel.Default;
        var writer=new DataStreamWriter(2048,Allocator.Temp);
        Expect(writer.WriteRawBits(5,3));
        int start=writer.LengthInBits;
        for(int i=0;i<=32;i++){
            uint mark=i==32?uint.MaxValue:1u<<i;
            for(int j=-1;j<=1;j++){
                uint value=unchecked(mark+(uint)j);
                int bits=m.GetCompressedSizeInBits(value);
                Record(m.CalculateBucket(value));Record(bits);
                Expect(writer.WritePackedUInt(value,m));
                Expect(writer.LengthInBits==start+bits);
                start=writer.LengthInBits;
            }
        }
        writer.WriteRawBits(0xff453acd,32);
        writer.WriteRawBits(0,0);
        Record(writer.LengthInBits);
        writer.Flush();
        Capture(writer);
        var r=new DataStreamReader(writer.AsNativeArray());
        Expect(r.ReadRawBits(3)==5);
        Record(r.GetBytesRead());Record(r.GetBitsRead());
        for(int i=0;i<=32;i++){
            uint mark=i==32?uint.MaxValue:1u<<i;
            for(int j=-1;j<=1;j++)Expect(r.ReadPackedUInt(m)==unchecked(mark+(uint)j));
        }
        Expect(r.ReadRawBits(32)==0xff453acd);
        Record(r.GetBitsRead());
        r.Flush();
        Expect(r.GetBytesRead()==r.Length&&!r.HasFailedReads);
    }

    void SignedAndDelta(){
        var m=StreamCompressionModel.Default;
        var w=new DataStreamWriter(4096,Allocator.Temp);
        var integers=new[]{0,-1,1,-38241,65537,int.MaxValue,int.MinValue};
        var longs=new[]{0L,127L,-129L,0x1abcdef019876543L,-0x4321111122223333L,long.MinValue,long.MaxValue};
        for(int i=0;i<integers.Length;i++){
            int a=integers[i];
            long b=longs[i];
            Expect(w.WritePackedInt(a,m));
            Expect(w.WritePackedUIntDelta(unchecked((uint)a),0xfc44e367,m));
            Expect(w.WritePackedIntDelta(a,-13000,m));
            Expect(w.WritePackedLong(b,m));
            Expect(w.WritePackedULong(unchecked((ulong)b),m));
            Expect(w.WritePackedLongDelta(b,-0x111222233L,m));
            Expect(w.WritePackedULongDelta(unchecked((ulong)b),0xf123456789012345UL,m));
            Record(w.LengthInBits);
        }
        foreach(float f in new[]{0f,1f,-1f,12.375f,-8.5f}){
            Expect(w.WritePackedFloat(f,m));Expect(w.WritePackedFloatDelta(f,-1f,m));
            Expect(w.WritePackedDouble(f*Math.PI,m));Expect(w.WritePackedDoubleDelta(f*Math.PI,Math.PI,m));
        }
        w.Flush();
        Capture(w);
        var r=new DataStreamReader(w.AsNativeArray());
        for(int i=0;i<integers.Length;i++){
            int a=integers[i];
            long b=longs[i];
            Expect(r.ReadPackedInt(m)==a);
            Expect(r.ReadPackedUIntDelta(0xfc44e367,m)==unchecked((uint)a));
            Expect(r.ReadPackedIntDelta(-13000,m)==a);
            Expect(r.ReadPackedLong(m)==b);
            Expect(r.ReadPackedULong(m)==unchecked((ulong)b));
            Expect(r.ReadPackedLongDelta(-0x111222233L,m)==b);
            Expect(r.ReadPackedULongDelta(0xf123456789012345UL,m)==unchecked((ulong)b));
            Record(r.GetBitsRead());
        }
        foreach(float f in new[]{0f,1f,-1f,12.375f,-8.5f}){
            Expect(r.ReadPackedFloat(m)==f&&r.ReadPackedFloatDelta(-1,m)==f);
            Expect(r.ReadPackedDouble(m)==f*Math.PI&&r.ReadPackedDoubleDelta(Math.PI,m)==f*Math.PI);
        }
        Expect(!r.HasFailedReads);
    }

    unsafe void TextPackets(){
        var m=StreamCompressionModel.Default;
        var writer=new DataStreamWriter(1024,Allocator.Temp);
        const string msg="Deck 7 → 🌱";
        const string prior="Deck 3 ♥";
        var now32=new FixedString32Bytes(msg);
        var was32=new FixedString32Bytes(prior);
        Expect(writer.WriteFixedString32(now32));
        Expect(writer.WritePackedFixedString32Delta(now32,was32,m));
        var now64=new FixedString64Bytes(msg);
        var was64=new FixedString64Bytes(prior);
        Expect(writer.WriteFixedString64(now64));
        Expect(writer.WritePackedFixedString64Delta(now64,was64,m));
        var now128=new FixedString128Bytes(msg);
        var was128=new FixedString128Bytes(prior);
        Expect(writer.WriteFixedString128(now128));
        Expect(writer.WritePackedFixedString128Delta(now128,was128,m));
        var now512=new FixedString512Bytes(msg);
        var was512=new FixedString512Bytes(prior);
        Expect(writer.WriteFixedString512(now512));
        Expect(writer.WritePackedFixedString512Delta(now512,was512,m));
        var now4096=new FixedString4096Bytes(msg);
        var was4096=new FixedString4096Bytes(prior);
        Expect(writer.WriteFixedString4096(now4096));
        Expect(writer.WritePackedFixedString4096Delta(now4096,was4096,m));
        Expect(writer.WritePackedFixedString32Delta(was32,now32,m));
        Expect(writer.WritePackedFixedString32Delta(now32,now32,m));
        Expect(writer.WritePackedFixedString32Delta(default,now32,m));
        Expect(writer.WritePackedFixedString32Delta(now32,default,m));
        writer.Flush();Capture(writer);
        var reader=new DataStreamReader(writer.AsNativeArray());
        var saved=reader;
        Expect(reader.ReadFixedString32().ToString()==msg);
        Expect(reader.ReadPackedFixedString32Delta(was32,m).ToString()==msg);
        Record(reader.GetBitsRead());
        Expect(reader.ReadFixedString64().ToString()==msg);
        Expect(reader.ReadPackedFixedString64Delta(was64,m).ToString()==msg);
        Record(reader.GetBitsRead());
        Expect(reader.ReadFixedString128().ToString()==msg);
        Expect(reader.ReadPackedFixedString128Delta(was128,m).ToString()==msg);
        Record(reader.GetBitsRead());
        Expect(reader.ReadFixedString512().ToString()==msg);
        Expect(reader.ReadPackedFixedString512Delta(was512,m).ToString()==msg);
        Record(reader.GetBitsRead());
        Expect(reader.ReadFixedString4096().ToString()==msg);
        Expect(reader.ReadPackedFixedString4096Delta(was4096,m).ToString()==msg);
        Record(reader.GetBitsRead());
        Expect(reader.ReadPackedFixedString32Delta(now32,m).ToString()==prior);
        Expect(reader.ReadPackedFixedString32Delta(now32,m).ToString()==msg);
        Expect(reader.ReadPackedFixedString32Delta(now32,m).Length==0);
        Expect(reader.ReadPackedFixedString32Delta(default,m).ToString()==msg);
        reader.Flush();Expect(!reader.HasFailedReads&&reader.Length==reader.GetBytesRead());
        var output=new NativeArray<byte>(64,Allocator.Temp);
        var baseline=new NativeArray<byte>(was32.Length,Allocator.Temp);
        for(int i=0;i<baseline.Length;i++)baseline[i]=was32[i];
        Expect(saved.ReadFixedString(output)==now32.Length);
        for(int i=0;i<now32.Length;i++)Record(output[i]);
        Expect(saved.ReadPackedFixedStringDelta(output,baseline,m)==now32.Length);
        for(int i=0;i<now32.Length;i++)Record(output[i]);
        byte* bytes=stackalloc byte[64];
        byte* history=stackalloc byte[64];
        for(int i=0;i<baseline.Length;i++)history[i]=was32[i];
        Expect(saved.ReadFixedStringUnsafe(bytes,64)==now32.Length);
        for(int i=0;i<now32.Length;i++)Record(bytes[i]);
        Expect(saved.ReadPackedFixedStringDeltaUnsafe(bytes,64,history,(ushort)baseline.Length,m)==now32.Length);
        for(int i=0;i<now32.Length;i++)Record(bytes[i]);
        Expect(!saved.HasFailedReads);
        output.Dispose();baseline.Dispose();
    }

    struct Group:IJobNativeParallelMultiHashMapMergedSharedKeyIndices
    {
        [NativeDisableParallelForRestriction] public NativeArray<int> representatives;
        [NativeDisableParallelForRestriction] public NativeArray<int> visits;
        public void ExecuteFirst(int index){
            representatives[index]=index;
            visits[index]+=1;
        }
        public void ExecuteNext(int firstIndex,int index){
            representatives[index]=firstIndex;
            visits[index]+=1;
        }
    }

    void Buckets(){
        const int count=61;
        var pairs=new NativeParallelMultiHashMap<int,int>(count,Allocator.TempJob);
        var ids=new NativeArray<int>(count,Allocator.TempJob);
        var hits=new NativeArray<int>(count,Allocator.TempJob);
        for(int i=0;i<count;i++){
            // Distinct keys share a bucket, and every key has multiple values.
            int n=i%13;
            pairs.Add(n%5+(n/5-1)*256,i);
        }
        var task=new Group{representatives=ids,visits=hits};
        var h=task.Schedule(pairs,3);
        h.Complete();
        int mask=pairs.GetUnsafeBucketData().bucketCapacityMask;
        Record(mask);
        for(int i=0;i<count;i++){
            int n=i%13,key=n%5+(n/5-1)*256;
            Expect(pairs.TryGetFirstValue(key,out int first,out var it));
            Expect(hits[i]==1&&ids[i]==first);
            Expect(first%13==i%13);
            Record(ids[i]);Record(hits[i]);Record(it.GetEntryIndex());
        }
        pairs.Dispose();ids.Dispose();hits.Dispose();
    }

    void Nearest(){
        const int n=32,k=65;
        var targets=new NativeArray<float3>(k,Allocator.TempJob);
        var agents=new NativeArray<float3>(n,Allocator.TempJob);
        var direct=new NativeArray<float3>(n,Allocator.TempJob);
        var parallel=new NativeArray<float3>(n,Allocator.TempJob);
        var sorted=new NativeArray<float3>(n,Allocator.TempJob);
        for(int i=0;i<k;i++)targets[i]=new float3((i*17)%k-25,(i*23)%11-5,(i*31)%23-11);
        for(int i=0;i<n;i++)agents[i]=new float3(i*2.25f-29.0625f,(i%5)*.25f,(i%13)-5.5f);
        var plain=new Tutorials.Jobs.Step2.FindNearestJob{
            TargetPositions=targets,SeekerPositions=agents,NearestTargetPositions=direct
        };
        var each=new Tutorials.Jobs.Step3.FindNearestJob{
            TargetPositions=targets,SeekerPositions=agents,NearestTargetPositions=parallel
        };
        var binary=new Tutorials.Jobs.Step4.FindNearestJob{
            TargetPositions=targets,SeekerPositions=agents,NearestTargetPositions=sorted
        };
        var a=plain.Schedule();var b=each.Schedule(n,4);
        var sort=targets.SortJob(new Tutorials.Jobs.Step4.AxisXComparer());
        var c=sort.Schedule(JobHandle.CombineDependencies(a,b));
        binary.Schedule(n,4,c).Complete();
        for(int i=0;i<k;i++){Record(targets[i].x);Expect(targets[i].x==i-25);}
        for(int i=0;i<n;i++){
            var first=direct[i];var second=parallel[i];var last=sorted[i];
            var distance=math.distancesq(agents[i],first);
            Expect(math.distancesq(agents[i],second)==distance&&math.distancesq(agents[i],last)==distance);
            Record(first.x);Record(first.y);Record(first.z);
            Record(second.x);Record(second.y);Record(second.z);
            Record(last.x);Record(last.y);Record(last.z);
        }
        targets.Dispose();agents.Dispose();direct.Dispose();parallel.Dispose();sorted.Dispose();
    }

    struct Offset:IComparer<int>
    {
        public int direction;
        public int Compare(int a,int b){return direction*a.CompareTo(b);}
    }
    struct Work:IJobParallelForDefer
    {
        public NativeArray<int> values;
        public void Execute(int index){values[index]=index*7+3;}
    }
    unsafe void SharedLists(){
        var list=new NativeList<int>(4,Allocator.TempJob);
        list.Add(17);list.Add(6);
        var writer=list.AsParallelWriter();
        var header=list.GetUnsafeList();
        Expect(header==writer.ListData);
#pragma warning disable CS0618 // Verify the legacy pointer still used by older job libraries.
        Expect(NativeListUnsafeUtility.GetInternalListDataPtrUnchecked(ref list)==header);
#pragma warning restore CS0618
        Expect(writer.Ptr==list.GetUnsafePtr());
        writer.AddNoResize(21);
        Expect(header->Length==list.Length&&header->Ptr[2]==21);
        int* source=stackalloc int[4];
        source[0]=19;source[1]=15;source[2]=2;source[3]=-4;
        writer.AddRangeNoResize(source,2);
        header->AddNoResize(31);
        header->ElementAt(0)=66;
        Expect(list[0]==66&&list.Length==6);
        var old=list.AsReadOnlySpan();
        list.AddRangeNoResize(old.Slice(1,3));
        var more=new UnsafeList<int>(source+2,2);
        writer.AddRangeNoResize(more);
        more.Dispose();
        var small=new NativeList<int>(2,Allocator.TempJob);
        small.Add(7);small.Add(38);
        writer.AddRangeNoResize(small);
        writer.AddRangeNoResize(new ReadOnlySpan<int>(new[]{6,-8}));
        header->Add(10);
        list.AddRange(source,4);
        Expect(list.GetUnsafeReadOnlyPtr()[0]==66&&header->Length==list.Count);
        Expect(header->Capacity==list.Capacity&&header->Ptr==list.GetUnsafePtr());
        Record(list.Count);Record(list.Capacity);
        var reader=list.AsParallelReader();
        for(int i=0;i<reader.Length;i++)Record(reader[i]);
        Span<int> first=list.AsSpan().Slice(0,2);
        first[1]=66;
        ReadOnlySpan<int> all=list;
        Expect(all[0]==66&&all[1]==66);
        small.CopyFrom(all);
        Expect(small.ArraysEqual(list)&&list.ArraysEqual(*small.GetUnsafeList()));
        list.Count=3;
        Expect(header->Length==3);
        header->Resize(9,NativeArrayOptions.ClearMemory);
        Record(list.Length);Record(list[8]);
        small.Dispose();list.Dispose();
    }

    unsafe void Sorting(){
        var order=new Offset{direction=-1};
        var list=new NativeList<int>(2,Allocator.TempJob);
        list.Add(44);list.Add(-10);list.Add(8);list.Add(7);
        var delayed=list.SortJobDefer(order);
        for(int i=0;i<24;i++)list.Add(100+i);
        delayed.Schedule().Complete();
        foreach(var item in list)Record(item);
        Record(list.BinarySearch(8,order));
        var view=new UnsafeList<int>(list.GetUnsafePtr(),list.Length);
        view.Sort();
        Record(view.BinarySearch(8));
        view.SortJob(order).Schedule().Complete();
        Record(view[0]);Record(list[0]);Record(list[list.Length-1]);
        view.Dispose();
        int* ptr=stackalloc int[5];
        for(int i=0;i<5;i++)ptr[i]=(5-i)*7;
        NativeSortExtension.Sort(ptr,5);
        Record(NativeSortExtension.BinarySearch(ptr,5,13));
        NativeSortExtension.SortJob(ptr,5,order).Schedule().Complete();
        for(int i=0;i<5;i++)Record(ptr[i]);
        var raw=new[]{7,-2,5,0,9,1};
        var indices=new[]{3,0,2,1};
        NativeSortExtension.SortIndices<int,Offset>(indices.AsSpan(),new ReadOnlySpan<int>(raw),order);
        for(int i=0;i<indices.Length;i++)Record(indices[i]);
        NativeSortExtension.Sort(raw.AsSpan(),order);
        ReadOnlySpan<int> ro=raw;
        Record(NativeSortExtension.BinarySearch(ro,5,order));
        NativeSortExtension.SortJob(raw.AsSpan()).Schedule().Complete();
        for(int i=0;i<raw.Length;i++)Record(raw[i]);
        list.Dispose();
    }

    unsafe void Deferred(){
        int amount=61;
        var data=new NativeArray<int>(83,Allocator.TempJob);
        var job=new Work{values=data};
        var dep=job.Schedule(&amount,4);
        dep.Complete();
        for(int i=0;i<data.Length;i++)Record(data[i]);
        amount=83;
        job.ScheduleByRef(&amount,3).Complete();
        for(int i=0;i<data.Length;i++)Record(data[i]);
        data.Dispose();
        Expect(!Unity.Jobs.LowLevel.Unsafe.JobsUtility.IsExecutingJob);
        Expect(Unity.Jobs.LowLevel.Unsafe.JobsUtility.ThreadIndex>=0&&
            Unity.Jobs.LowLevel.Unsafe.JobsUtility.ThreadIndex<Unity.Jobs.LowLevel.Unsafe.JobsUtility.ThreadIndexCount);
        Expect(Unity.Jobs.LowLevel.Unsafe.JobsUtility.JobWorkerCount<=Unity.Jobs.LowLevel.Unsafe.JobsUtility.JobWorkerMaximumCount);
        Expect(Unity.Burst.CompilerServices.Hint.Likely(true));
        Expect(!Unity.Burst.CompilerServices.Hint.Unlikely(false));
        Unity.Burst.CompilerServices.Hint.Assume(data.IsCreated==false);
    }

    unsafe void Flags(){
        var data=new NativeBitArray(192,Allocator.TempJob);
        var clone=new UnsafeBitArray(192,Allocator.TempJob);
        Expect(data.IsCreated&&!data.IsEmpty&&clone.IsCreated&&!clone.IsEmpty);
        const ulong word=0xF068AAD55191ABC1ul;
        for(int i=0;i<9;i++){
            int at=i*13;
            data.SetBits(at,word,64);clone.SetBits(at,word,64);
            Expect(data.GetBits(at,64)==word&&clone.GetBits(at,64)==word);
            data.Set(at+5,i%3==0);clone.Set(at+5,i%3==0);
            data.Copy(at+17,at,35);clone.Copy(at+17,at,35);
            data.Copy(at+1,at+11,40);clone.Copy(at+1,at+11,40);
            Record(data.CountBits(0,192));Record(clone.CountBits(0,192));
        }
        var flags=data.AsReadOnly();
        var raw=clone.AsReadOnly();
        Expect(flags.IsCreated&&flags.Length==192&&raw.Length==192);
        for(int i=0;i<192;i++){
            Expect(flags.IsSet(i)==raw.IsSet(i));
            Record(flags.IsSet(i)?1:0);
        }
        for(int i=0;i<128;i+=7){
            Expect(flags.GetBits(i,63)==raw.GetBits(i,63));
            Expect(flags.CountBits(i,40)==raw.CountBits(i,40));
        }
        data.SetBits(0,true,192);
        data.SetBits(61,false,74);
        var alias=data.AsNativeArray<byte>();
        Expect(alias.Length==24&&alias[0]==255&&alias[8]==0);
        Expect(flags.Find(0,74)==61&&flags.Find(0,192,75)==int.MaxValue);
        Expect(flags.TestAll(0,61)&&flags.TestNone(61,74)&&flags.TestAny(60,2));
        alias[10]=0x71;
        Record(data.CountBits(0,192));
        var more=new NativeBitArray(210,Allocator.TempJob);
        more.Copy(5,ref data,7,145);
        Record(more.Length);Record(more.Capacity);
        more.Resize(559,NativeArrayOptions.ClearMemory);
        Record(more.Capacity);Expect(more.TestNone(210,349));
        more.Resize(192);more.TrimExcess();
        Record(more.Length);Record(more.Capacity);Record(more.CountBits(0,192));
        more.SetCapacity(412);Record(more.Capacity);
        more.Clear();Expect(more.TestNone(0,192));
        more.Dispose(default).Complete();
        clone.Clear();clone.SetBits(0,true,192);
        clone.SetBits(33,false,114);
        UnsafeBitArray.Set(clone.Ptr,36,true);
        Expect(raw.Find(0,110)==37&&raw.TestNone(37,110));
        Expect(raw.TestAny(34,3)&&raw.TestAll(147,20));
        ulong* storage=stackalloc ulong[4];
        storage[0]=storage[1]=storage[2]=storage[3]=0;
        var temp=new UnsafeBitArray(storage,32,Allocator.None);
        temp.Copy(11,ref clone,3,180);
        Record(temp.CountBits(0,256));
        temp.SetBits(97,word,64);Expect(temp.GetBits(97,64)==word);
        var view=NativeBitArrayUnsafeUtility.ConvertExistingDataToNativeBitArray(storage,32,Allocator.None);
        Expect(view.GetBits(97,64)==word);
        var plain=view.AsNativeArray<byte>();
        for(int i=0;i<plain.Length;i++)Record(plain[i]);
        view.Dispose();temp.Dispose();
        clone.SetCapacity(300);clone.Resize(222,NativeArrayOptions.ClearMemory);
        clone.TrimExcess();
        Record(clone.Length);Record(clone.Capacity);
        clone.Dispose(default).Complete();data.Dispose();
        Expect(!data.IsCreated&&!clone.IsCreated);
    }

    unsafe void Counters(){
        int* small=stackalloc int[1];
        var a=new UnsafeAtomicCounter32(small);
        a.Reset(9);
        Record(a.Add(6));Record(a.Sub(13));
        Record(a.AddSat(25,20));Record(*small);
        Record(a.SubSat(80,-5));Record(*a.Counter);
        long* wide=stackalloc long[1];
        var b=new UnsafeAtomicCounter64(wide);
        const long baseValue=0x12121212ABCDEFFL;
        b.Reset(baseValue);
        Expect(b.Add(27)==baseValue&&b.Sub(3)==baseValue+27);
        Expect(b.AddSat(13,baseValue+25)==baseValue+24&&*wide==baseValue+25);
        Expect(b.SubSat(110,baseValue)==baseValue+25&&*b.Counter==baseValue);
        b.Reset();a.Reset();
        Expect(*small==0&&*wide==0);
    }

    // Distinct display indices compare equal. Repeated hashes are deliberate.
    struct Cell:IEquatable<Cell>,IEquatable<int>,IComparable<Cell>
    {
        public int id,display;
        public Cell(int n,int label){id=n;display=label;}
        bool IEquatable<Cell>.Equals(Cell other){return id==other.id;}
        public bool Equals(int n){return id==n;}
        public int CompareTo(Cell other){return id.CompareTo(other.id);}
        public override int GetHashCode(){return id&3;}
    }

    unsafe void GridKeys(){
        var cells=new NativeHashMap<Cell,int>(8,Allocator.TempJob);
        var sorted=new NativeParallelMultiHashMap<Cell,int>(32,Allocator.TempJob);
        for(int i=0;i<25;i++){
            var k=new Cell(i%11,100+i);
            Expect(cells.TryAdd(k,i)==(i<11));
            sorted.Add(k,i);
        }
        var read=cells.AsReadOnly();
        for(int i=0;i<11;i++){
            var key=new Cell(i,1000);
            Expect(read.ContainsKey(key)&&read[key]==i);
            cells[key]=44+i;
            Record(cells[key]);
            Record(sorted.CountValuesForKey(key));
        }
        Expect(cells.Remove(new Cell(7,11))&&!cells.Remove(new Cell(7,12)));
        Expect(cells.Count==10&&cells[new Cell(3,0)]==47);
        cells.Add(new Cell(7,66),707);
        Expect(cells[new Cell(7,0)]==707);
        var unique=sorted.GetUniqueKeyArray(Allocator.Temp);
        Expect(unique.Item2==11);
        for(int i=0;i<unique.Item2;i++){Record(unique.Item1[i].id);Expect(unique.Item1[i].id==i);}
        unique.Item1.Dispose();
        var buckets=sorted.GetUnsafeBucketData();
        var heads=(int*)buckets.buckets;
        var next=(int*)buckets.next;
        var keys=(Cell*)buckets.keys;
        var data=(int*)buckets.values;
        int seen=0;
        for(int k=0;k<=buckets.bucketCapacityMask;k++){
            for(int i=heads[k];i>=0;i=next[i]){
                var key=keys[i];
                Expect((key.GetHashCode()&buckets.bucketCapacityMask)==k&&key.id==data[i]%11);
                data[i]+=10;seen++;
            }
        }
        int total=0;
        foreach(var pair in sorted)total+=pair.Value;
        Expect(seen==25&&total==550);
        Record(total);
        sorted.Clear();cells.Clear();
        for(int i=0;i<7;i++){
            sorted.Add(new Cell(i,0),i);
            cells.Add(new Cell(i,0),i);
        }
        Expect(sorted.ContainsKey(new Cell(1,2))&&cells[new Cell(5,0)]==5);
        sorted.Dispose();cells.Dispose();
    }

    unsafe void RawMaps(){
        var map=new UnsafeHashMap<int,int>(2,Allocator.TempJob);
        map.Add(12,100);
        Expect(map.TryAdd(8,110)&&!map.TryAdd(8,111));
        map[23]=50;map[8]=120;
        var lookup=map.AsReadOnly();
        Expect(lookup.ContainsKey(8)&&lookup[23]==50);
        int sum=0;
        foreach(var p in lookup)sum+=p.Value;
        Record(sum);
        Expect(map.Remove(8)&&!map.Remove(8)&&map.Count==2);
        // Keep the old view only for its header. Read entries from
        // a new view after the allocation changes.
        Record(lookup.Count);Record(map.Count);
        map.TrimExcess();
        Record(map.Capacity);
        var pairs=map.AsReadOnly().GetKeyValueArrays(Allocator.Temp);
        Expect(pairs.Length==2);
        for(int i=0;i<pairs.Length;i++)Expect(pairs.Values[i]==map[pairs.Keys[i]]);
        map.Clear();
        Expect(map.IsEmpty&&pairs.Length==2);
        pairs.Dispose();map.Dispose();

        var parallel=new UnsafeParallelHashMap<int,int>(31,Allocator.TempJob);
        var put=parallel.AsParallelWriter();
        Expect(put.ThreadIndex==0&&put.Capacity==31);
        for(int i=0;i<18;i++)Expect(put.TryAdd(i,5*i,0));
        Expect(!put.TryAdd(7,122));
        put.Add(20,99);
        sum=0;
        foreach(var e in parallel.AsReadOnly())sum+=e.Key+e.Value;
        Record(sum);
        var handle=parallel.Dispose(default);
        handle.Complete();

        var multi=new UnsafeParallelMultiHashMap<int,int>(32,Allocator.TempJob);
        var append=multi.AsParallelWriter();
        for(int i=0;i<24;i++)append.Add(i%6,i,0);
        for(int k=0;k<6;k++){
            Expect(multi.CountValuesForKey(k)==4);
            Expect(multi.TryGetFirstValue(k,out int old,out var pos));
            Record(old);
            Expect(pos.GetEntryIndex()>=0&&multi.SetValue(old+40,pos));
            int seen=0;sum=0;
            foreach(var v in multi.GetValuesForKey(k)){seen++;sum+=v;}
            Expect(seen==4);
            Record(sum);
            multi.Remove(pos);
            Expect(multi.CountValuesForKey(k)==3);
        }
        var groups=multi.GetUniqueKeyArray(Allocator.Temp);
        Expect(groups.Item2==6&&groups.Item1.Length==18);
        for(int i=0;i<groups.Item2;i++)Record(groups.Item1[i]);
        groups.Item1.Dispose();
        multi.Dispose();
    }

    unsafe void SetMath(){
        var a=new NativeHashSet<int>(4,Allocator.TempJob);
        var b=new UnsafeParallelHashSet<int>(42,Allocator.TempJob);
        var c=new UnsafeHashSet<int>(4,Allocator.TempJob);
        var d=new NativeParallelHashSet<int>(42,Allocator.TempJob);
        var fixedKeys=new FixedList128Bytes<int>();
        var normal=new NativeArray<int>(10,Allocator.TempJob);
        var list=new NativeList<int>(Allocator.TempJob);
        var source=new UnsafeList<int>(48,Allocator.TempJob);
        var writer=b.AsParallelWriter();
        for(int i=0;i<10;i++){
            fixedKeys.Add(i);normal[i]=i+2;list.Add(i+4);source.Add(i+7);
            Expect(writer.TryAdd(i+5,0)&&!writer.TryAdd(i+5));
        }
        a.UnionWith(fixedKeys);Record(a.Count);
        a.UnionWith(b.AsReadOnly());Record(a.Count);
        c.UnionWith(source);Record(c.Count);
        c.IntersectWith(normal);Record(c.Count);
        d.UnionWith(a);Record(d.Count());
        d.ExceptWith(list);Record(d.Count());
        a.IntersectWith(d.AsReadOnly());Record(a.Count);
        b.ExceptWith(c.AsReadOnly());Record(b.Count());
        d.UnionWith(b);Record(d.Count());
        b.IntersectWith(source);Record(b.Count());
        c.UnionWith(d);Record(c.Count);
        c.ExceptWith(fixedKeys);Record(c.Count);
        for(int i=0;i<18;i++){
            Record(a.Contains(i)?1:0);Record(b.Contains(i)?1:0);
            Record(c.Contains(i)?1:0);Record(d.Contains(i)?1:0);
        }
        var keys=new NativeHashSet<Cell>(4,Allocator.TempJob);
        var additional=new NativeList<Cell>(Allocator.TempJob);
        for(int i=0;i<10;i++){
            keys.Add(new Cell(i,i));additional.Add(new Cell(i+5,-i));
        }
        keys.IntersectWith(additional);
        Expect(keys.Count==5&&keys.Contains(new Cell(7,13)));
        keys.UnionWith(additional);
        Expect(keys.Count==10&&keys.Contains(new Cell(13,1)));
        keys.ExceptWith(additional);
        Expect(keys.IsEmpty);
        keys.Dispose();additional.Dispose();
        a.Dispose();b.Dispose();c.Dispose();d.Dispose();
        source.Dispose();normal.Dispose();list.Dispose();
    }

    unsafe void Queries(){
        var values=new NativeArray<Cell>(6,Allocator.TempJob);
        var right=new NativeArray<Cell>(6,Allocator.TempJob);
        var list=new NativeList<Cell>(8,Allocator.TempJob);
        var raw=new UnsafeList<Cell>(8,Allocator.TempJob);
        var raw2=new UnsafeList<Cell>(8,Allocator.TempJob);
        for(int i=0;i<6;i++){
            var key=new Cell(i*2,i);
            values[i]=key;
            right[i]=new Cell(i*2,500+i);
            list.Add(right[i]);raw.Add(right[i]);raw2.Add(key);
        }
        Expect(values.ArraysEqual(right)&&values.ArraysEqual(list)&&list.ArraysEqual(values));
        Record(raw.ArraysEqual(raw2)?1:0);Record(list.ArraysEqual(raw2)?1:0);
        var other=new Cell(761,121);
        raw2[1]=other;
        Expect(!raw.ArraysEqual(raw2)&&!list.ArraysEqual(raw2));
        var ptr=(Cell*)NativeArrayUnsafeUtility.GetUnsafeReadOnlyPtr(values);
        var span=values.AsReadOnlySpan();
        for(int j=-1;j<13;j++){
            int index=j>=0&&j<12&&j%2==0?j/2:-1;
            Expect(values.IndexOf(j)==index&&values.Contains(j)==(index>=0));
            Expect(values.AsReadOnly().IndexOf(j)==index&&list.IndexOf(j)==index);
            Expect(raw.IndexOf(j)==index&&raw.AsReadOnly().IndexOf(j)==index);
            Expect(raw.AsParallelReader().Contains(j)==(index>=0));
            Expect(NativeArrayExtensions.IndexOf(ptr,6,j)==index);
            Expect(NativeArrayExtensions.Contains(ptr,6,j)==(index>=0));
            // Older Collections clients still call these span overloads.
#pragma warning disable CS0618
            Expect(NativeArrayExtensions.IndexOf<Cell,int>(span,j)==index&&NativeArrayExtensions.Contains<Cell,int>(span,j)==(index>=0));
#pragma warning restore CS0618
            Record(values.IndexOf(new Cell(j,444)));
        }
        var unique=new NativeArray<Cell>(10,Allocator.TempJob);
        for(int k=0;k<10;k++)unique[k]=new Cell(k/2,k*2);
        Expect(unique.Unique()==5);
        for(int i=0;i<5;i++)Record(unique[i].id);
        unique.Dispose();
        var nativeSet=new NativeHashSet<int>(6,Allocator.TempJob);
        var rawSet=new UnsafeHashSet<int>(6,Allocator.TempJob);
        var dst=new NativeArray<int>(6,Allocator.TempJob);
        for(int i=0;i<6;i++){nativeSet.Add(80+i);rawSet.Add(90+i);}
        dst.CopyFrom(nativeSet);
        int sum=0;
        foreach(int v in dst)sum+=v;
        Record(sum);
        dst.CopyFrom(rawSet);
        sum=0;
        foreach(int v in dst)sum+=v;
        Record(sum);
        NativeArrayExtensions.CopyFrom(ref values,list);
        for(int i=0;i<values.Length;i++)Record(values[i].display);
        nativeSet.Dispose();rawSet.Dispose();dst.Dispose();
        list.Dispose();values.Dispose();right.Dispose();raw.Dispose();raw2.Dispose();
    }

    unsafe void Layouts(){
        int[] exponents={int.MinValue,-1,0,1,2,3,4,5,7,8,9,64,3618,int.MaxValue};
        foreach(int n in exponents){
            Record(CollectionHelper.Log2Floor(n));
            Record(CollectionHelper.Log2Ceil(n));
            Record(CollectionHelper.IsPowerOfTwo(n)?1:0);
        }
        const long big=0x123456789ABCDEF;
        for(int shift=0;shift<24;shift++){
            int mask=1<<shift;
            Record(CollectionHelper.Align(777,mask));
            long x=CollectionHelper.Align(big,mask);
            ulong y=CollectionHelper.Align((ulong)big,(ulong)mask);
            Expect(x==((big+mask-1)&-mask)&&(ulong)x==y);
            Expect(CollectionHelper.IsAligned(y,mask));
            Record(x-big);
        }
        byte* data=stackalloc byte[64];
        for(int i=0;i<64;i++){
            data[i]=(byte)(10+i*4);
            uint hash=CollectionHelper.Hash(data,i);
            Record(hash&65535);Record(hash>>16);
            Expect(CollectionHelper.IsAligned(data+i,4)==(i%4==0));
        }
        for(int i=0;i<16;i++){
            UnsafeUtilityExtensions.WriteArrayElementBoundsChecked(data,i,i*712,16);
            Record(UnsafeUtilityExtensions.ReadArrayElementBoundsChecked<int>(data,i,16));
        }
        int n0=503;
        int* address=(int*)UnsafeUtilityExtensions.AddressOf(in n0);
        ref int n1=ref UnsafeUtilityExtensions.AsRef(in n0);
        Expect(*address==n1&&n1==503);
        var borrowed=CollectionHelper.ConvertExistingDataToNativeArray<int>(data,16,Allocator.None);
        Expect(borrowed.Length==16);
        for(int i=0;i<16;i++)Record(borrowed[i]);
        var bytes=NativeArrayExtensions.Reinterpret<int,byte>(borrowed);
        Record(bytes.Length);
        for(int i=0;i<bytes.Length;i++)Record(bytes[i]);
        var clone=CollectionHelper.CreateNativeArray(borrowed,Allocator.TempJob);
        var other=CollectionHelper.CreateNativeArray(exponents,Allocator.TempJob);
        var blank=CollectionHelper.CreateNativeArray<int>(32,Allocator.TempJob);
        borrowed[0]=68;
        Expect(clone[0]==0&&blank.Length==32&&other.Length==exponents.Length);
        var list=new NativeList<int>(4,Allocator.TempJob);
        list.Add(61);list.Add(-42);
        var view=CollectionHelper.ConvertExistingNativeListToNativeArray(ref list,2,Allocator.None);
        Expect(view[0]==61);view[1]=77;
        Record(list[1]);
        list.Dispose();
        CollectionHelper.DisposeNativeArray(clone,Allocator.TempJob);
        CollectionHelper.Dispose(other);CollectionHelper.Dispose(blank);
    }

    void Fields(){
        var a=new BitField32(0x8a1253aa);
        var b=new BitField64(0x42006981e001ad8f);
        for(int i=0;i<32;i++){
            bool flag=i%3!=1;
            a.SetBits(i,flag); b.SetBits(i+32,!flag);
            Expect(a.IsSet(i)==flag&&b.IsSet(i+32)!=flag);
            int length=1+i%8;
            int j=(i*5)%(32-length);
            a.SetBits(j,flag,length); b.SetBits(j+13,flag,length);
            Expect(a.TestAll(j,length)==flag&&b.TestNone(j+13,length)!=flag);
            Record(a.GetBits(j,length));Record(b.GetBits(j+13,length));
            Record(a.CountBits());Record(b.CountBits());
            Record(a.CountLeadingZeros());Record(b.CountLeadingZeros());
            Record(a.CountTrailingZeros());Record(b.CountTrailingZeros());
            Record(a.TestAny(j%27,5)?1:0);Record(b.TestAny(j,11)?1:0);
        }
        a.Clear();b.Clear();
        Expect(a.Value==0&&b.Value==0);
    }

    unsafe void Scalars(){
        const string text="Water · Δ𝄞 田 🌅";
        char* chars=stackalloc char[48];
        char* copy=stackalloc char[48];
        byte* bytes=stackalloc byte[96];
        byte* other=stackalloc byte[96];
        for(int j=0;j<text.Length;j++)chars[j]=text[j];
        int n=0;
        Record((int)Unicode.Utf16ToUtf8(chars,text.Length,bytes,out n,96));
        Record(n);
        for(int k=0;k<n;k++)Record(bytes[k]);
        int count=0;
        Record((int)Unicode.Utf8ToUtf16(bytes,n,copy,out count,48));
        Expect(count==text.Length);
        for(int i=0;i<count;i++)Expect(chars[i]==copy[i]);
        int read=0,written=0;
        while(read<n){
            var status=Unicode.Utf8ToUcs(out var c,bytes,ref read,n);
            Expect(status==ConversionError.None&&Unicode.IsValidCodePoint(c.value));
            Record(c.value&65535);Record(c.LengthInUtf8Bytes());
            Record((int)Unicode.UcsToUtf8(other,ref written,96,c));
        }
        Expect(written==n&&UTF8ArrayUnsafeUtility.EqualsUTF8Bytes(bytes,n,other,written));
        int offset=0;
        for(int j=0;j<text.Length;){
            Record((int)Unicode.Utf16ToUcs(out var c,chars,ref j,text.Length));
            Record((int)Unicode.UcsToUtf16(copy,ref offset,48,c));
        }
        Expect(offset==count);
        Record(UTF8ArrayUnsafeUtility.StrCmp(bytes,n,copy,offset));
        Record(UTF8ArrayUnsafeUtility.StrCmp(chars,count,other,written));
        Record(UTF8ArrayUnsafeUtility.StrCmp(chars,count,copy,offset-1));
        int used=0;
        Record((int)UTF8ArrayUnsafeUtility.Copy(other,out used,10,chars,count));
        Record(used);
        Record((int)UTF8ArrayUnsafeUtility.AppendUTF8Bytes(other,ref used,96,bytes,n));
        Record(used);
        for(int j=0;j<used;j++)Record(other[j]);
        int[] bad={0x81,0xc0,0xf0,0xf6,0xff};
        foreach(int b in bad){
            other[0]=(byte)b;
            int i=0;
            Record((int)Unicode.Utf8ToUcs(out var c,other,ref i,1));
            Record(c.value);Record(i);
        }
    }

    unsafe void InlineViews(){
        FixedList128Bytes<int> a=default;
        int* data=stackalloc int[7];
        for(int i=0;i<7;i++)data[i]=i*17;
        a.AddRange(data,7);
        var b=a;
        a.AddRangeNoResize(b.AsReadOnlySpan().Slice(1,4));
        Expect(b.Length==7&&a.Length==11);
        var span=a.AsSpan();
        var ptr=a.GetUnsafePtr();
        span[3]=156;
        Expect(ptr[3]==156&&a[3]==156&&b[3]==51);
        ptr[4]=987;
        Expect(span[4]==987&&a.GetUnsafeReadOnlyPtr()[4]==987);
        ReadOnlySpan<int> read=a;
        Span<int> write=a;
        Record(write.Length);
        fixed(int* implicitAddress=write)Record(implicitAddress==ptr?1:0);
        span[5]=281;Expect(read[5]==281);
        for(int i=0;i<a.Length;i++)Record(a[i]);
        var fs=new FixedString32Bytes("course");
        byte* p=fs.GetUnsafePtr();
        p[0]=(byte)'C';
        Expect(fs.ToString()=="Course");
        fs[2]=(byte)'a';Record(p[2]);Record(p[fs.Length]);
    }

    unsafe void Formatting(){
        FixedString128Bytes line="  Arc ";
        Record((int)line.Append(-1782));
        Record((int)line.Append(' '));
        Record((int)line.Append(17829U));
        Record((int)line.Append(' '));
        Record((int)line.Append(1.375f,','));
        int at=6,first=0;
        uint second=0;
        float decimalValue=0;
        Record((int)line.Parse(ref at,ref first));Record(at);Record(first);at++;
        Record((int)line.Parse(ref at,ref second));Record(at);Record(second);at++;
        Record((int)line.Parse(ref at,ref decimalValue,','));Record(at);Record(decimalValue);
        Expect(first==-1782&&second==17829&&decimalValue==1.375f);
        var tail=new FixedString32Bytes(" / ");
        Record((int)line.Append(tail));
        Record((int)line.Append("βeta 🌘 "));
        Record((int)line.Append(new Unicode.Rune(0x03b2),3));
        Record((int)line.Append(' '));
        var part=line.Trim();
        Record(part.Length);Record(part.IndexOf(tail));Record(part.LastIndexOf(tail));
        var one=part.Substring(0,3);
        Expect(one.ToString()=="Arc"&&part.StartsWith(one));
        var lower=one.ToLowerAscii();
        var upper=lower.ToUpperAscii();
        Expect(lower.ToString()=="arc"&&upper.ToString()=="ARC");
        var format=new FixedString32Bytes("{1} {0}!");
        var more=new FixedString64Bytes(" ");
        Record((int)more.AppendFormat(format,upper,lower));
        for(int i=0;i<more.Length;i++)Record(more[i]);
        for(int i=0;i<part.Length;i++)Record(part[i]);
    }

    unsafe void GrowingText(){
        var s=new NativeText(15,Allocator.TempJob);
        var shared=s;
        var view=s.AsReadOnly();
        Record(s.Capacity);
        Expect(s.IsCreated&&s.IsEmpty);
        Record((int)s.Append("  Rêve 42 "));
        Expect(view.Length==s.Length&&shared.Length==s.Length);
        byte* ptr=s.GetUnsafePtr();
        Expect(ptr[s.Length]==0);
        shared[2]=(byte)'L';
        ref byte write=ref s.ElementAt(2);
        Expect(ptr[2]=='L'&&view[2]=='L');write=(byte)'R';
        var part=s.Substring(2,5,Allocator.TempJob);
        var own=s.Substring(2,5);
        Expect(own.Equals(part));
        Record(own.Length);
        Record(s.GetHashCode()&65535);
        var fixedValue=new FixedString64Bytes(s.AsReadOnly());
        var clone=new NativeText(fixedValue,Allocator.TempJob);
        Expect(clone.Equals(s)&&s==fixedValue&&view==fixedValue&&s.Equals("  Rêve 42 "));
        Expect(view.Equals(s)&&s.CompareTo(clone)==0);
        int seen=0;
        foreach(var rune in view){Record(rune.value);seen++;}
        Record(seen);
        var trim=s.Trim(Allocator.TempJob);
        Expect(trim.ToString()=="Rêve 42");
        Record(trim.Length);
        var upper=trim.ToUpperAscii(Allocator.TempJob);
        Record(upper.Length);
        Record(upper.CompareTo(trim));Record(trim.CompareTo(upper));
        for(int j=0;j<17;j++){
            var v=new FixedString32Bytes("unit ");
            Record((int)shared.Append(v));s.Add(48);
            Record(s.Length);Record(s.Capacity);
        }
        Expect(s.Length==view.Length&&s[s.Length-1]==48);
        Expect(clone.Length==fixedValue.Length);
        s.Capacity=347;Record(s.Capacity);
        Record(s.AsReadOnly().GetHashCode()&65535);
        Expect(view.GetUnsafePtr()[s.Length]==0);
        clone.Clear();
        Record((int)clone.CopyFrom("日没 🌅"));
        Expect(clone.ToString()=="日没 🌅"&&clone.Length==11);
        foreach(var rune in clone)Record(rune.value);
        clone.Dispose();upper.Dispose();trim.Dispose();part.Dispose();own.Dispose();
        s.Dispose(default).Complete();
        Expect(!s.IsCreated);
    }

    unsafe void TextBytes(){
        var s=new UnsafeText(31,Allocator.TempJob);
        Record(s.Capacity);
        Expect(s.IsCreated&&s.IsEmpty);
        Record((int)s.Append("-42.5"));
        var copy=s;
        ref byte first=ref s.ElementAt(0);
        first=(byte)'+';
        Expect(copy[0]=='+'&&copy.Length==s.Length);
        float v=0;int at=0;
        Record((int)s.Parse(ref at,ref v));
        Record(v);Record(at);
        Expect(v==42.5f);
        Record((int)s.Append('/'));
        Expect(s.Length==copy.Length+1);
        Expect(s.TryResize(14,NativeArrayOptions.ClearMemory));
        for(int j=6;j<14;j++)Record(s[j]);
        s.Length=6;
        Record((int)s.Append(new Unicode.Rune(0x1f30d)));
        Record((int)s.Append(' '));
        var trim=s.TrimEnd(Allocator.TempJob);
        var str=new FixedString64Bytes(trim);
        Expect(str.Length==10&&str.ToString()=="+42.5/🌍");
        for(int j=0;j<trim.Length;j++)Record(trim[j]);
        s.Clear();
        s.Capacity=90;
        Record(s.Capacity);Record(s.GetUnsafePtr()[0]);
        trim.Dispose();
        s.Dispose(default).Complete();Expect(!s.IsCreated);
    }

    unsafe void ByteOrder(){
        FixedList32Bytes<int> a=default;
        FixedList64Bytes<int> b=default;
        for(int i=0;i<6;i++){a.Add(i*9);b.Add(i*9);}
        Record(a.CompareTo(b));
        Expect(a==b&&a.Equals(b));
        Record(a.GetHashCode()&65535);Record(b.GetHashCode()&65535);
        b[1]=256;
        Expect(a!=b&&!a.Equals(b));
        Record(a.CompareTo(b));Record(b.CompareTo(a));
        Record(b.GetHashCode()&65535);
        var e=new FixedList32Bytes<int>.Enumerator(ref a);
        while(e.MoveNext())Record(e.Current);
        FixedList128Bytes<Cell> cells=default;
        for(int n=0;n<10;n++)cells.Add(new Cell(n*12,n));
        Expect(cells.Contains(36)&&cells.IndexOf(60)==5&&!cells.Contains(1));
        Expect(cells.Remove(36)&&cells.RemoveSwapBack(60));
        cells.Sort();
        for(int i=0;i<cells.Length;i++)Record(cells[i].id);
        var value=new FixedString32Bytes("spark");
        ref var bytes=ref value.AsFixedList();
        bytes[0]=(byte)'S';bytes.Add((byte)'s');
        Expect(value.Length==6&&value.ToString()=="Sparks");
        value[4]=(byte)'K';
        Record(bytes[4]);
        var it=new FixedString32Bytes.Enumerator(value);
        while(it.MoveNext())Record(it.Current.value);
        var reference=new NativeReference<int>(375,Allocator.TempJob);
        var same=new NativeReference<int>(375,Allocator.TempJob);
        Expect(reference.Equals(same)&&reference==same);
        Record(reference.GetHashCode());Record(same.GetHashCode());
        same.Value=-375;
        Expect(reference!=same);
        Record(same.GetHashCode());
        same.Dispose();reference.Dispose();
        var a0=new NativeArray<int>(4,Allocator.TempJob);
        for(int i=0;i<4;i++)a0[i]=i+30;
        var wrapped=a0.AsReadOnly();
        var slice=a0.Slice(1,3);
        var e0=new NativeArray<int>.Enumerator(ref a0);
        var e1=new NativeArray<int>.ReadOnly.Enumerator(wrapped);
        var e2=new NativeSlice<int>.Enumerator(ref slice);
        while(e0.MoveNext())Record(e0.Current);
        while(e1.MoveNext())Record(e1.Current);
        while(e2.MoveNext())Record(e2.Current);
        a0.Dispose();
        var set=new NativeHashSet<int>(4,Allocator.TempJob);
        var set2=new UnsafeParallelHashSet<int>(4,Allocator.TempJob);
        Expect(set.TryAdd(4)&&!set.TryAdd(4)&&set2.TryAdd(9)&&!set2.TryAdd(9));
        Record(set.Count);Record(set2.Count());
        set.Dispose();set2.Dispose();
    }

    unsafe void Appended(){
        var handle=AllocatorManager.ConvertToAllocatorHandle(Allocator.TempJob);
        Expect(handle==AllocatorManager.TempJob&&handle>AllocatorManager.Temp&&handle<AllocatorManager.Persistent);
        Expect(handle.Equals(Allocator.TempJob)&&handle.Handle==handle);
        Expect(handle.CompareTo(AllocatorManager.Temp)>0&&handle.GetHashCode()==handle.Value);
        int* q=AllocatorManager.Allocate<int>(handle,64);
        for(int i=0;i<64;i++)q[i]=i*i-42;
        var buffer=new UnsafeAppendBuffer(0,16,handle);
        Expect(buffer.IsCreated&&buffer.IsEmpty);
        Record(buffer.Capacity);
        buffer.Add((byte)42);
        buffer.Add(new Hit{index=9,point=new Vector3(3.25f,-17,2),weight=0.75f});
        buffer.AddArray<int>(q,64);
        buffer.Add(149);
        Record(buffer.Pop<int>());
        var a0=new NativeArray<Vector2>(6,Allocator.TempJob);
        for(int i=0;i<a0.Length;i++)a0[i]=new Vector2(i+7,11-i);
        buffer.Add<Vector2>(a0);
        Record(buffer.Length);Record(buffer.Capacity);
        var source=buffer.AsReader();
        Record(source.ReadNext<byte>());
        source.ReadNext<Hit>(out var entry);
        Record(entry.index);Point(entry.point);Record(entry.weight);
        int* a1=(int*)source.ReadNextArray<int>(out int count);
        Record(count);
        for(int i=0;i<count;i++){Expect(a1[i]==q[i]);Record(a1[i]);}
        source.ReadNext<Vector2>(out NativeArray<Vector2> restored,AllocatorManager.TempJob);
        Expect(restored.Length==a0.Length);
        for(int i=0;i<restored.Length;i++){
            Expect(restored[i]==a0[i]);Record(restored[i].x);Record(restored[i].y);
        }
        Expect(source.EndOfBuffer);
        restored.Dispose();a0.Dispose();
        buffer.Reset();Expect(buffer.IsCreated&&buffer.IsEmpty);
        buffer.Add(q,16);
        buffer.Pop(q+16,16);
        for(int i=0;i<4;i++)Expect(q[i]==q[16+i]);
        buffer.ResizeUninitialized(20);
        buffer.SetCapacity(4096);Record(buffer.Length);Record(buffer.Capacity);
        buffer.Dispose(default).Complete();
        Expect(!buffer.IsCreated);
        var view=new UnsafeAppendBuffer(q,256);
        Expect(view.Allocator==AllocatorManager.None);
        view.Add(2255);
        Expect(q[0]==2255);
        view.Dispose();Expect(!view.IsCreated&&q[0]==2255);
        AllocatorManager.Free(handle,q,64);
        var owner=new UnsafeAppendBuffer(32,4,handle);
        for(short i=0;i<12;i++)owner.Add(i);
        var copy=new UnsafeAppendBuffer.Reader(owner.Ptr,owner.Length);
        while(!copy.EndOfBuffer)Record(copy.ReadNext<short>());
        owner.Dispose();
    }
    public int phase;
    public int[] phaseChecks=new int[30];
    public int[] phaseValues=new int[30];
    void Update(){
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            switch(phase){
                case 0: Parallel();break;
                case 1: Fragments();break;
                case 2: Owners();break;
                case 3: Queues();break;
                case 4: Lists();break;
                case 5: Rings();break;
                case 6: Bytes();break;
                case 7: Unsigned();break;
                case 8: SignedAndDelta();break;
                case 9: TextPackets();break;
                case 10: Buckets();break;
                case 11: Nearest();break;
                case 12: SharedLists();break;
                case 13: Sorting();break;
                case 14: Deferred();break;
                case 15: Flags();break;
                case 16: Counters();break;
                case 17: GridKeys();break;
                case 18: RawMaps();break;
                case 19: SetMath();break;
                case 20: Queries();break;
                case 21: Layouts();break;
                case 22: Fields();break;
                case 23: Scalars();break;
                case 24: InlineViews();break;
                case 25: Formatting();break;
                case 26: GrowingText();break;
                case 27: TextBytes();break;
                case 28: ByteOrder();break;
                case 29: Appended();break;
                default:throw new Exception("Unexpected collection phase");
            }
            phaseChecks[phase]=checks;
            phaseValues[phase]=count;
            complete=++phase==30;
        }catch(Exception e){failure=e.ToString();Debug.LogError(failure);}
    }
}
