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
public sealed class TaglistTrial : MonoBehaviour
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

    class Empty{}
    class Flags{public int count;}
    sealed class Basket : List<int>,IList<int>{
        public int writes;
        int IList<int>.this[int i]{
            get=>this[i]+10;
            set{writes++;this[i]=value-10;}
        }
    }
    void Start() {
        Note(PropertyBag.Exists<Empty>());
        Note(PropertyBag.GetPropertyBag<Empty>()!=null);
        Note(PropertyBag.Exists<Empty>());End();
        var fields=PropertyBag.GetPropertyBag<Flags>();
        Note(fields!=null); Note(PropertyBag.Exists<Flags>());
        Note(PropertyBag.GetPropertyBag<int>()!=null);
        Note(PropertyBag.GetPropertyBag<string>()!=null);End();
        var bag=new Basket{3,5,7};
        PropertyBag.RegisterIList<Basket,int>();
        var seq=PropertyBag.GetPropertyBag<Basket>();
        foreach(var p in seq.GetProperties(ref bag)){
            Note(((IListElementProperty)p).Index);Note((int)p.GetValue(ref bag));
        }
        Check(bag.Count==3,"basket");End();
        var indexed=(IIndexedProperties<Basket>)seq;
        Note(indexed.TryGetProperty(ref bag,1,out var slot));
        slot.SetValue(ref bag,90); Note(bag[1]); Note(bag.writes);End();
        Note((int)slot.GetValue(ref bag));Note(((IList<int>)bag)[1]);Note((int)((IList)bag)[1]);End();
        Note(PropertyContainer.TryGetValue(ref bag,new PropertyPath("[0]"),out int result));Note(result);
        Note(PropertyContainer.TrySetValue(ref bag,new PropertyPath("[2]"),25));Note(bag[2]); Note(bag.writes);End();
        Note(indexed.TryGetProperty(ref bag,9,out slot));Note(slot==null);
        Note(indexed.TryGetProperty(ref bag,-1,out slot));Note(slot==null);End();complete=true;
    }
}
