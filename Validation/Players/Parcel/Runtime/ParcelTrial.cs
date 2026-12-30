using System;
using UnityEngine;
using System.Buffers;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.Runtime.InteropServices;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ParcelTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    struct Waypoint{
        public short x,y;
        public int time;
    }
    void Dump(ReadOnlySpan<byte> bytes){
        Note(bytes.Length);
        foreach(var b in bytes)Note(b);
    }
    void Start() {
        var raw=new byte[48];Span<byte> packet=raw;
        packet.Fill(0x0f);
        var payload=packet.Slice(3,40);
        var cells=MemoryMarshal.Cast<byte,Waypoint>(payload);
        cells[0]=new Waypoint { x=-153,y=704,time=1800 };
        cells[1]=new Waypoint { x=-145,y=550,time=2600 };
        cells[2]=new Waypoint { x=140,y=236,time=3102 };
        cells[3]=cells[1];cells[4]=cells[0];
        BinaryPrimitives.WriteUInt16BigEndian(packet.Slice(1,2), (ushort)cells.Length);
        packet[0]=17;
        Dump(packet);
        Check(cells.Length==5,"typed view");End();
        var copy=MemoryMarshal.Cast<byte,Waypoint>(packet.Slice(11,24));
        Note(cells.Overlaps(copy,out int start));Note(start);
        Note(copy.Overlaps(cells,out int back));Note(back);
        var bytes=MemoryMarshal.AsBytes(copy);
        Note(packet.Overlaps(bytes,out int off));Note(off);
        Note(payload.Overlaps(bytes,out int rel));Note(rel);
        Note(bytes==payload.Slice(8,24));
        Note(cells.Slice(1,3)==copy);End();
        copy[0].x=-19;
        ref var point=ref cells[2];
        point.time+=8;
        Note(cells[1].x);Note(copy[1].time);
        cells.Slice(0,3).CopyTo(copy);
        Dump(payload);End();
        cells.Reverse();
        copy.Slice(1,2).Fill(new Waypoint{x=19,y=44,time=300});
        Dump(payload);End();
        ReadOnlySpan<byte> data=packet.Slice(3,40);
        Note(MemoryMarshal.Read<Waypoint>(data).time);
        Note(MemoryMarshal.TryRead<Waypoint>(data.Slice(35),out var shortRead));
        Note(shortRead.x);Note(shortRead.time);
        Note(BinaryPrimitives.ReadUInt16BigEndian(packet.Slice(1)));
        Check(BinaryPrimitives.TryReadInt32LittleEndian(data.Slice(4),out var first),"read");
        Note(first); End();
        var last=new Waypoint{x=-4,y=-7,time=3641};
        Note(MemoryMarshal.TryWrite(payload.Slice(33),ref last));
        Note(MemoryMarshal.TryWrite(payload.Slice(32),ref last));
        Note(cells[4].x);Note(cells[4].time);
        Dump(data);End();
        Memory<byte> all=raw;
        ReadOnlyMemory<byte> area=all.Slice(3,40);
        Note(MemoryMarshal.TryGetArray(area,out ArraySegment<byte> segment));
        Note(ReferenceEquals(raw,segment.Array));Note(segment.Offset);Note(segment.Count);
        area.Span.Slice(8,20).CopyTo(packet.Slice(13));Dump(data);End();
        int[] steps={2,5,9,13,16,19,23,30};
        ReadOnlySpan<int> keys=steps;
        Note(keys.Slice(1,6).BinarySearch(16));Note(keys.BinarySearch(3));
        Note(keys.IndexOfAny(3,8,19)); Note(keys.LastIndexOfAny(13,16,17));
        Note(keys.IndexOf(keys.Slice(2,2)));Note(keys.LastIndexOf(keys.Slice(6,0)));
        Check(keys.SequenceEqual(steps),"ordered keys");End();
        ReadOnlySpan<char> title="  STAGE 4  ";
        Note(title.Trim().ToString()=="STAGE 4"); Note(title.Trim().Length);
        Note(title.IndexOf("age".AsSpan(),StringComparison.OrdinalIgnoreCase));
        Note(title.TrimEnd().LastIndexOf(' '));End();
        int faults=0;
        try{packet.Slice(-1);}catch(ArgumentOutOfRangeException){faults++;}
        try{packet.Slice(30,19);}catch(ArgumentOutOfRangeException){faults++;}
        try{var value=cells[5].x;Note(value);}catch(IndexOutOfRangeException){faults++;}
        try{BinaryPrimitives.ReadInt32LittleEndian(packet.Slice(47));}catch(ArgumentOutOfRangeException){faults++;}
        Note(faults);Note(payload.TryCopyTo(packet.Slice(10)));Note(packet.Length);End();
        complete=true;
    }
}
