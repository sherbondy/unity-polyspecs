using System;
using UnityEngine;
using System.Collections;
using System.Collections.Specialized;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
using Unity.Properties;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DocketTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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

    void Hash(int code){ Note(code&65535);Note((int)((uint)code>>16)); }
    void Start() {
        var path=new PropertyPath("mail[\"hello\"].Value[4].stamp");
        var copy=PropertyPath.Combine(new PropertyPath("mail"),new PropertyPath("[\"hello\"].Value[4].stamp"));
        Note(path==copy);Note(path.Length);Note(copy.Equals((object)path));Note(path.ToString()=="mail[\"hello\"].Value[4].stamp");
        Check(copy.Length==5,"count");
        Hash(path.GetHashCode());Hash(path[0].GetHashCode());Hash(path[3].GetHashCode());Hash(path[1].GetHashCode());End();
        var key=PropertyPath.FromKey(4567);
        var other=PropertyPath.FromKey(4567);
        var stringKey=PropertyPath.FromKey("4567");
        Note(key==other);Note(key==stringKey);Note(key.ToString()==stringKey.ToString());
        Note(key[0].IsKey);Note(key[0].Key is int);Note((int)key[0].Key);
        Note(key[0].Equals(other[0]));Note(key[0].Equals((object)other[0]));Note(!key[0].Equals(stringKey[0]));
        Hash(key.GetHashCode());Hash(key[0].GetHashCode());End();
        var p=default(PropertyPath);
        Note(p.IsEmpty);Note(p.ToString()=="");Note(p==new PropertyPath(""));Hash(p.GetHashCode());
        var obj=(object)path;var assigned=obj;
        Note(ReferenceEquals(obj,assigned));Note(obj.Equals((object)copy));Note(obj.ToString()==copy.ToString());Hash(obj.GetHashCode());End();
        try{ Note(PropertyPath.Pop(p).Length); }catch(ArgumentOutOfRangeException){Note(-1);}
        try{ Note(PropertyPath.SubPath(copy,9).Length); }catch(ArgumentOutOfRangeException){Note(-1);}
        try{ Note(PropertyPath.SubPath(copy,2,-1).Length); }catch(ArgumentOutOfRangeException){Note(-1);}
        Note(PropertyPath.SubPath(path,5).IsEmpty);Note(PropertyPath.SubPath(path,1,1).ToString()=="[\"hello\"]");
        Note(PropertyPath.SubPath(path,1).Length);Note(PropertyPath.Pop(path).Length);End();
        try{Note(path[2].Index);}catch(InvalidOperationException){Note(-1);}
        try{Note(path[3].Name==null?1:0);}catch(InvalidOperationException){Note(-1);}
        try{Note(path[5].IsName);}catch(IndexOutOfRangeException){Note(-1);}
        Note(PropertyPath.FromIndex(3)!=PropertyPath.FromKey(3));Note(PropertyPath.FromKey("a\\b")[0].ToString()=="[\"a\\b\"]");
        Note(PropertyPath.FromKey((object)null).ToString()=="[\"\"]");End();
        Note(new PropertyPath(" a.b ").ToString()=="a.b ");
        Note(PropertyPath.FromName("range.data")==new PropertyPath("range.data"));
        var m=PropertyPath.FromName("range");
        var n=PropertyPath.AppendKey(m,9);var name=PropertyPath.AppendName(n,"Value");
        Note(name.Length);Note(name.ToString()=="range[\"9\"].Value");
        Note(PropertyPath.FromPart(path[1])==new PropertyPath("[\"hello\"]"));End();
        complete=true;
    }
}
