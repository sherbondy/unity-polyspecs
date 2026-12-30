using System;
using UnityEngine;
using System.Collections;
using System.Collections.Specialized;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class WalletTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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

    void Start(){
        var backing=new Dictionary<string,int>(StringComparer.OrdinalIgnoreCase);
        var map=new ReadOnlyDictionary<string,int>(backing);
        var keys=map.Keys;var values=map.Values;
        backing["Amber"]=23;backing["Sky"]=34;
        Note(map.Count);Note(map["AMBER"]); Note(map.ContainsKey("SKY"));
        Note(map.TryGetValue("other",out int n));Note(n);End();
        Note(keys.Count);Note(values.Count);
        Note(ReferenceEquals(keys,map.Keys));Note(ReferenceEquals(values,map.Values));End();
        backing["sky"]=71;backing["Earth"]=5;
        Note(keys.Count);Note(values.Count);Note(map["sKy"]);Note(values.Contains(71));End();
        IDictionary erased=map;
        Note(erased.Contains("EARTH"));Note((int)erased["earth"]);Note(erased[7]==null);End();
        int sum=0;foreach(var e in map){sum+=e.Value;Note(e.Key.Length);}
        Note(sum);Check(sum==99,"sum");End();
        var rows=map.OrderBy(e=>e.Value).Select((e,i)=>e.Value*(i+1)).ToArray();
        foreach(var v in rows)Note(v);End();
        int blocked=0;
        try{((IDictionary<string,int>)map).Add("Tin",23);}catch(NotSupportedException){blocked++;}
        try{erased.Clear();}catch(NotSupportedException){blocked++;}
        try{((ICollection<int>)values).Clear();}catch(NotSupportedException){blocked++;}
        Note(blocked);End();
        backing.Remove("sky");Note(map.Count);Note(keys.Count);Note(values.Count);End();
        complete=true;
    }
}
