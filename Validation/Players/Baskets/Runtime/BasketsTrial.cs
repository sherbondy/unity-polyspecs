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
public sealed class BasketsTrial : MonoBehaviour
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

    class Crate {
        public int value;
    }
    class Model {
        public Dictionary<string,List<Crate>> boxes=new Dictionary<string,List<Crate>>(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string,string> labels=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
    }
    void Start() {
        var root=new Model();
        root.boxes["Green"]=new List<Crate>{new Crate{value=5},new Crate{value=7}};
        root.labels["Green"]="Kiln";
        var route=new PropertyPath("boxes[\"GREEN\"].Value[1].value");
        Check(route.Length==5,"parse");
        Note(PropertyContainer.TryGetValue(ref root,route,out int a));Note(a);
        Note(PropertyContainer.TryGetValue(ref root,new PropertyPath("boxes[\"Green\"][1].value"),out int b));Note(b);
        Note(PropertyContainer.TryGetValue(ref root,new PropertyPath("labels[\"green\"].Value"),out string c));Note(c=="Kiln");End();
        Note(PropertyContainer.TrySetValue(ref root,route,97));Note(root.boxes["green"][1].value);
        Note(PropertyContainer.TryGetValue(ref root,new PropertyPath("boxes[\"Green\"].Value[2].value"),out int d));Note(d);
        Note(PropertyContainer.TryGetValue(ref root,new PropertyPath("boxes[\"Green\"].Value[1]"),out Crate v));
        Note(ReferenceEquals(v,root.boxes["green"][1]));End();
        var key=PropertyPath.FromKey("GrEeN");
        Note(PropertyContainer.TryGetValue(ref root.labels,key,out KeyValuePair<string,string> e));
        Note(e.Key=="GrEeN");Note(e.Value=="Kiln");
        Note(PropertyContainer.TryGetValue(ref root.labels,key,out KeyValuePair<string,int> f));Note(f.Value);
        Note(PropertyContainer.TryGetValue(ref root.labels,key,out object item));Note(item is KeyValuePair<string,string>);Note(item is KeyValuePair<string,int>);End();
        Note(PropertyContainer.TrySetValue(ref root.labels,key,new KeyValuePair<string,string>("green","Changed")));
        Note(root.labels["Green"]=="Changed");
        Note(PropertyContainer.TrySetValue(ref root.labels,key,new KeyValuePair<string,int>("green",44)));
        Note(root.labels["green"]=="Changed");End();
        var grid=new Dictionary<int,List<Crate>>{{5,root.boxes["Green"]}};
        var indexed=PropertyPath.AppendName(PropertyPath.FromKey(5),"Value");
        var nested=PropertyPath.AppendIndex(indexed,0);
        Note(PropertyContainer.TryGetValue(ref grid,nested,out Crate order));Note(order==grid[5][0]);
        Note(PropertyContainer.TrySetValue(ref grid,PropertyPath.AppendName(nested,"value"),200));Note(root.boxes["Green"][0].value);End();
        var whole=PropertyPath.FromKey(5);
        var text=PropertyPath.FromKey("5");
        Note(whole.ToString()=="[\"5\"]");Note(whole.ToString()=="[5]");Note(whole.ToString()==text.ToString());
        Note(whole[0].ToString()=="[\"5\"]");Note(whole[0].Key is int);Note(whole==text);Note(whole==PropertyPath.FromKey(5));End();
        complete=true;
    }
}
