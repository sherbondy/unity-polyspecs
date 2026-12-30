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
public sealed class InventoryTrial : MonoBehaviour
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

    void Start() {
        var stock=new ObservableCollection<int>{2,4,8};
        Note(PropertyBag.Exists<ObservableCollection<int>>());
        var first=PropertyBag.GetPropertyBag<ObservableCollection<int>>();
        Note(first!=null);Note(first is IIndexedProperties<ObservableCollection<int>>);End();
        PropertyBag.RegisterIList<ObservableCollection<int>,int>();
        var seq=PropertyBag.GetPropertyBag<ObservableCollection<int>>();
        Note(ReferenceEquals(first,seq));Note(seq is IIndexedProperties<ObservableCollection<int>>);End();
        int n=0;
        foreach(var p in seq.GetProperties(ref stock)){
            n++;Note(p.IsReadOnly); Note((int)p.GetValue(ref stock));Note(((IListElementProperty)p).Index);
        }
        Check(n==3,"initial"); Note(n);End();
        int changes=0;stock.CollectionChanged+=(o,e)=>changes++;
        var indexed=(IIndexedProperties<ObservableCollection<int>>)seq;
        Note(indexed.TryGetProperty(ref stock,1,out var slot));
        slot.SetValue(ref stock,81);Note(stock[1]);Note(changes);End();
        stock.RemoveAt(0);stock.Add(12);stock.Add(13);
        Note(indexed.TryGetProperty(ref stock,3,out slot));Note((int)slot.GetValue(ref stock));Note(changes);End();
        Note(PropertyContainer.TryGetValue(ref stock,new PropertyPath("[2]"),out int result));Note(result);
        Note(PropertyContainer.TrySetValue(ref stock,new PropertyPath("[2]"),25));Note(stock[2]); Note(changes);End();
        var readOnly=new ReadOnlyObservableCollection<int>(stock);
        PropertyBag.RegisterIList<ReadOnlyObservableCollection<int>,int>();
        var ro=PropertyBag.GetPropertyBag<ReadOnlyObservableCollection<int>>();
        n=0;
        foreach(var p in ro.GetProperties(ref readOnly)){n++;Note(p.IsReadOnly);Note((int)p.GetValue(ref readOnly));}
        Note(n);End();
        Note(indexed.TryGetProperty(ref stock,6,out slot));Note(slot==null);
        Note(indexed.TryGetProperty(ref stock,-1,out slot));Note(slot==null);End();complete=true;
    }
}
