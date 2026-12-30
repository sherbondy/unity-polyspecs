using System;
using UnityEngine;
using System.Collections.Generic;
using Unity.Properties;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class JournalTrial : MonoBehaviour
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

    struct Line
    {
        public int value;
        public float price;
        public string text;
        public object tag;
    }
    void Start()
    {
        var line = new Line {value=9,price=24.5f,text="catalog"};
        Note(PropertyBag.Exists<Line>());
        Note(PropertyBag.Exists(typeof(Line)));
        var record=PropertyBag.GetPropertyBag<Line>();
        Note(record!=null);
        Note(PropertyBag.Exists<Line>());
        Note(PropertyBag.TryGetPropertyBagForValue(ref line,out var boxed));
        Note(ReferenceEquals(record,boxed));
        object runtime=line;
        Note(PropertyBag.TryGetPropertyBagForValue(ref runtime,out boxed));
        Note(ReferenceEquals(record,boxed));
        runtime=null;
        Note(PropertyBag.TryGetPropertyBagForValue(ref runtime,out boxed));
        Note(boxed==null);
        Check(line.value==9,"Line");
        End();

        var list=new List<short>{ 4, 9 };
        Note(PropertyBag.Exists<List<short>>());
        var seq=PropertyBag.GetPropertyBag<List<short>>();
        Note(seq!=null);
        Note(seq is IIndexedProperties<List<short>>);
        Note(PropertyBag.Exists<List<short>>());
        Note(PropertyBag.TryGetPropertyBagForValue(ref list,out var sequence));
        Note(ReferenceEquals(seq,sequence));
        if(seq!=null)foreach(var p in seq.GetProperties(ref list)){
            Note(((IListElementProperty)p).Index);
            Note((short)p.GetValue(ref list));
        }
        Check(list.Count==2,"List");
        End();

        foreach(var p in record.GetProperties(ref line)){
            if(p.Name!="value")continue;
            SetInt(p,ref line,31);
            SetInt(p,ref line,(short)14);
            SetInt(p,ref line,7.625f);
            SetInt(p,ref line,"131");
            SetInt(p,ref line,"x");
            SetInt(p,ref line,null);
        }
        Check(line.text=="catalog","Value");
        End();

        foreach(var p in record.GetProperties(ref line)){
            if(p.Name=="price"){
                int result=0;
                try{p.SetValue(ref line,34);}catch(InvalidCastException){result=1;}catch(InvalidOperationException){result=2;}catch(Exception){result=3;}
                Note(result);Note(line.price);
            }
            if(p.Name=="text"){
                int result=0;
                try{p.SetValue(ref line,51);}catch(InvalidCastException){result=1;}catch(InvalidOperationException){result=2;}catch(Exception){result=3;}
                Note(result);Note(line.text=="51");
            }
            if(p.Name=="tag"){
                p.SetValue(ref line,(ushort)17);
                Note(line.tag is ushort); Note((ushort)line.tag);
            }
        }
        Check(line.tag!=null,"Conversion");
        End();

        var map=new Dictionary<int,string>{{8,"gem"},{14,"coin"}};
        var dictionary=PropertyBag.GetPropertyBag<Dictionary<int,string>>();
        Note(dictionary!=null);
        var keyed=dictionary as IKeyedProperties<Dictionary<int,string>,object>;
        Note(keyed!=null);
        if(keyed!=null){
            Note(keyed.TryGetProperty(ref map,8,out var p));
            Note(keyed.TryGetProperty(ref map,7,out var missing));
            Note(missing==null);
            if(p!=null){
                Note(p.Name=="8");Note(p.IsReadOnly);
                var pair=(KeyValuePair<int,string>)p.GetValue(ref map);
                Note(pair.Key); Note(pair.Value=="gem");
            }
        }
        Check(map.Count==2,"Map");
        End();

        if(dictionary!=null)foreach(var p in dictionary.GetProperties(ref map)){
            var pair=(KeyValuePair<int,string>)p.GetValue(ref map);
            var pairBag=PropertyBag.GetPropertyBag<KeyValuePair<int,string>>();
            Note(pairBag!=null);
            if(pairBag==null)continue;
            foreach(var field in pairBag.GetProperties(ref pair)){
                Note(field.Name=="Key"); Note(field.IsReadOnly);
                if(field.Name=="Key")Note((int)field.GetValue(ref pair));
                else Note((string)field.GetValue(ref pair)=="gem");
            }
        }
        Check(map[8]=="gem","Pair");
        End();

        var set=new HashSet<string>{"blue","cyan"};
        var bag=PropertyBag.GetPropertyBag<HashSet<string>>();
        Note(bag!=null);
        Note(bag is IKeyedProperties<HashSet<string>,object>);
        if(bag!=null)foreach(var p in bag.GetProperties(ref set)){
            Note(p.Name=="blue");Note(p.IsReadOnly);Note((string)p.GetValue(ref set)=="cyan");
        }
        Check(set.Count==2,"Set");
        End();

        var array=new double[]{.5, 1, 1.5};
        var values=PropertyBag.GetPropertyBag<double[]>();
        Note(values!=null);
        Note(values is IIndexedProperties<double[]>);
        if(values!=null)foreach(var p in values.GetProperties(ref array)){
            Note(((IListElementProperty)p).Index);
            Note((float)(double)p.GetValue(ref array));
        }
        Check(array.Length==3,"Array");
        End(); complete=true;
    }
    void SetInt(IProperty<Line> p, ref Line o, object value)
    {
        int result=0;
        try{p.SetValue(ref o,value);}catch(InvalidCastException){result=1;}catch(InvalidOperationException){result=2;}catch(Exception){result=3;}
        Note(result);Note(o.value);
    }
}
