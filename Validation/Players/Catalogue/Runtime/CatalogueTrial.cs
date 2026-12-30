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
public sealed class CatalogueTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    void Start() {
        var stock=new SortedDictionary<string,int>(StringComparer.OrdinalIgnoreCase){{"Peach",6},{"bread",3},{"MINT",8}};
        PropertyBag.RegisterIDictionary<SortedDictionary<string,int>,string,int>();
        var seq=PropertyBag.GetPropertyBag<SortedDictionary<string,int>>();
        Note(seq!=null);
        var keyed=seq as IKeyedProperties<SortedDictionary<string,int>,object>;
        Note(keyed!=null);Note(stock.Count);End();
        int n=0;
        foreach(var p in seq.GetProperties(ref stock)){
            var pair=(KeyValuePair<string,int>)p.GetValue(ref stock);
            Note(pair.Key.Length);Note(pair.Value);Note(p.IsReadOnly);
            Note(p.Name==pair.Key); n++;
        }
        Check(n==3,"keys");Note(n);End();
        Note(keyed.TryGetProperty(ref stock,"BREAD",out var slot));
        Note(slot.Name=="BREAD");
        slot.SetValue(ref stock,new KeyValuePair<string,int>("Bread",90));
        Note(stock.Count);Note(stock["bread"]);End();
        Note(keyed.TryGetProperty(ref stock,"plum",out var missing));Note(missing==null);
        var value=(KeyValuePair<string,int>)slot.GetValue(ref stock);
        Note(value.Key=="BREAD");Note(value.Value);End();
        slot.SetValue(ref stock,new KeyValuePair<string,int>("Plum",72));Note(stock.Count);
        Note(stock.ContainsKey("PLUM"));Note(stock["Bread"]);End();
        stock.Remove("MINT");
        n=0;
        foreach(var p in seq.GetProperties(ref stock)){
            n+=((KeyValuePair<string,int>)p.GetValue(ref stock)).Value;
        }
        Note(n);End();
        var ordered=new SortedSet<int>{82,15,53};
        PropertyBag.RegisterISet<SortedSet<int>,int>();
        var numbers=PropertyBag.GetPropertyBag<SortedSet<int>>();
        foreach(var p in numbers.GetProperties(ref ordered)){
            Note(p.IsReadOnly);Note((int)p.GetValue(ref ordered));Note(((ISetElementProperty<int>)p).Key);
        }
        End();
        var test=(IKeyedProperties<SortedSet<int>,object>)numbers;
        Note(test.TryGetProperty(ref ordered,15,out var x));
        Note((int)x.GetValue(ref ordered));Note(test.TryGetProperty(ref ordered,3,out _));
        ordered.Remove(15);Note(test.TryGetProperty(ref ordered,15,out _));End();
        var table=new ReadOnlyDictionary<string,int>(stock);
        PropertyBag.RegisterIDictionary<ReadOnlyDictionary<string,int>,string,int>();
        var bound=(IKeyedProperties<ReadOnlyDictionary<string,int>,object>)PropertyBag.GetPropertyBag<ReadOnlyDictionary<string,int>>();
        Note(bound.TryGetProperty(ref table,"PEACH",out var cell));
        Note(((KeyValuePair<string,int>)cell.GetValue(ref table)).Value);Note(cell.IsReadOnly);
        try{cell.SetValue(ref table,new KeyValuePair<string,int>("Papaya",4));Note(0);}catch(NotSupportedException){Note(1);}catch(InvalidOperationException){Note(2);}
        Note(stock.Count);End();complete=true;
    }
}
