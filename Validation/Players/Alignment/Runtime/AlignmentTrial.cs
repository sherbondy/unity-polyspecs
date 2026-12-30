using System;
using UnityEngine;
using System.Runtime.InteropServices;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AlignmentTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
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

    void Compare<T>(ReadOnlySpan<T> a,ReadOnlySpan<T> b){
        Note(a.Overlaps(b)); Note(a==b);
        try{
            Note(a.Overlaps(b,out var offset));
            Note(offset); Note(false);
        }catch(ArgumentException){
            Note(false);Note(-50);Note(true);
        }
        Note(a.Length);Note(b.Length);End();
    }
    void Start(){
        var track=new byte[48];for(int i=0;i<track.Length;i++)track[i]=(byte)i;
        Span<byte> view=track;
        var origin=MemoryMarshal.Cast<byte,int>(view.Slice(5,16));
        var shift=MemoryMarshal.Cast<byte,int>(view.Slice(9,24));
        var like=MemoryMarshal.Cast<byte,int>(view.Slice(5,16));
        var beyond=MemoryMarshal.Cast<byte,int>(view.Slice(33,8));
        var edge=MemoryMarshal.Cast<byte,int>(view.Slice(21,8));
        var misaligned=MemoryMarshal.Cast<byte,int>(view.Slice(6,16));
        var distant=MemoryMarshal.Cast<byte,int>(view.Slice(26,12));
        Compare<int>(origin,shift);
        Compare<int>(shift,origin);
        Compare<int>(origin,like);
        Compare<int>(origin,beyond);
        Compare<int>(origin,misaligned);
        Compare<int>(origin,distant);
        Compare<int>(origin,edge);
        Compare<int>(origin.Slice(1,0),shift.Slice(0,0));
        Compare<byte>(view.Slice(5),MemoryMarshal.AsBytes(misaligned));
        var pool=new int[12]; Span<int> all=pool;
        Compare<int>(all.Slice(3),MemoryMarshal.Cast<byte,int>(MemoryMarshal.AsBytes(all.Slice(4))));
        Compare<int>(all.Slice(3,4),MemoryMarshal.Cast<byte,int>(MemoryMarshal.AsBytes(all).Slice(5,8)));
        Compare<int>(origin.Slice(1),shift.Slice(0,3));
        Compare<byte>(MemoryMarshal.AsBytes(origin.Slice(1)),MemoryMarshal.AsBytes(like).Slice(2,12));
        origin.CopyTo(misaligned);for(int i=5;i<23;i++)Note(view[i]);
        misaligned.CopyTo(origin);for(int i=5;i<23;i++)Note(view[i]);
        Check(view[5]==5,"move");End();
        complete=true;
    }
}
