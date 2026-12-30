using System;
using UnityEngine;
using System.Collections.Generic;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PermitTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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

    sealed class Manifest<T>
    {
        public struct Enumerator {}
        public T target;
        public int rank;
        public Manifest(T value) { target=value; rank=5; }
        public string Name() => "container";
        public static U Token<U>(U value) => value;
    }
    void Read(Type tag)
    {
        RuntimeTypeHandle value=tag.TypeHandle;
        var copy=value;
        object box=copy;
        Note(value.Equals(copy));
        Note(box.Equals(value));
        Note(value==(object)copy);
        Note((object)copy!=value);
        Note(value.Value!=IntPtr.Zero);
        Note(value.GetHashCode()==copy.GetHashCode());
        Note(Type.GetTypeFromHandle(copy)==tag);
        Check(value.Equals(box),"typed handle");
    }
    void Start()
    {
        Read(typeof(Manifest<>)); Read(typeof(Manifest<int>));
        Read(typeof(Manifest<string>)); Read(typeof(int)); Read(typeof(int[]));
        Read(typeof(string)); Read(typeof(Manifest<int>.Enumerator));
        End();
        var a=new Manifest<int>(3);
        var b=new Manifest<string>("hull");
        Note(a.rank); Note(b.target=="hull");
        var type=Type.GetTypeHandle(a);
        Note(type.Equals(a.GetType().TypeHandle));
        Note(type.Equals(Type.GetTypeHandle(b)));
        Note(Type.GetTypeHandle(9).Equals(typeof(int).TypeHandle));
        Note(Type.GetTypeHandle("p").Equals(typeof(string).TypeHandle));
        Note(Type.GetTypeFromHandle(type)==typeof(Manifest<int>));
        bool threw=false;
        try { Type.GetTypeHandle(null); }
        catch(ArgumentNullException) { threw=true; }
        Note(threw); Check(threw,"missing instance");
        End();
        var empty=default(RuntimeTypeHandle);
        Note(empty.Equals(default(RuntimeTypeHandle))); Note(empty.GetHashCode());
        Note(empty.Equals(null)); Note(empty.Value==IntPtr.Zero); Note(Type.GetTypeFromHandle(empty)==null);
        Note(empty!=(object)type); Note(empty.Equals((object)default(RuntimeMethodHandle)));
        End();
        var m=typeof(Manifest<int>).GetMethod("Name");
        var n=typeof(Manifest<string>).GetMethod("Name");
        var key=m.MethodHandle;
        var next=typeof(Manifest<int>).GetMethod("Name").MethodHandle;
        Note(key.Value!=IntPtr.Zero); Note(key==next); Note(key!=n.MethodHandle);
        Note(key.Equals((object)next)); Note(key.GetHashCode()==next.GetHashCode());
        var resolved=MethodBase.GetMethodFromHandle(key,type);
        Note(resolved.Name=="Name"); Note(resolved.DeclaringType==typeof(Manifest<int>));
        Note(default(RuntimeMethodHandle).Value==IntPtr.Zero);
        Check(key.Equals(resolved.MethodHandle),"generic owner");
        End();
        var field=typeof(Manifest<int>).GetField("rank");
        var handle=field.FieldHandle;
        var target=typeof(Manifest<int>).GetField("target").FieldHandle;
        Note(handle.Value!=IntPtr.Zero); Note(handle!=target);
        Note(handle.Equals((object)field.FieldHandle)); Note(handle==field.FieldHandle);
        Note(handle.GetHashCode()==field.FieldHandle.GetHashCode());
        var back=FieldInfo.GetFieldFromHandle(handle,type);
        Note(back.Name=="rank"); Note(back.DeclaringType==typeof(Manifest<int>));
        Note(default(RuntimeFieldHandle).Value==IntPtr.Zero);
        Check(handle==back.FieldHandle,"field owner");
        End();
        var generic=typeof(Manifest<int>).GetMethod("Token");
        var one=generic.MakeGenericMethod(typeof(string));
        var two=generic.MakeGenericMethod(typeof(int));
        Note(generic.MethodHandle!=one.MethodHandle); Note(one.MethodHandle!=two.MethodHandle);
        Note(one.MethodHandle.Value!=IntPtr.Zero); Note(one.MethodHandle.Equals((object)two.MethodHandle));
        Note(MethodBase.GetMethodFromHandle(one.MethodHandle,type).IsGenericMethod);
        Check(one.MethodHandle!=two.MethodHandle,"generic closure");
        End();
        var cache=new Dictionary<RuntimeTypeHandle,int>();
        cache[type]=14;
        cache[Type.GetTypeHandle(b)]=23;
        cache[typeof(Manifest<int>).TypeHandle]+=2;
        Note(cache.Count); Note(cache[a.GetType().TypeHandle]); Note(cache[typeof(Manifest<string>).TypeHandle]);
        Note(cache.ContainsKey(default)); Note(cache.Remove(typeof(Manifest<int>).TypeHandle));
        Note(cache.Count);
        Check(cache.Count==1,"cache identity");
        End();
        complete=true;
    }
}
