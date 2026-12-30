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
public sealed class BookcaseTrial : MonoBehaviour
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
        var list=new Dictionary<string,int>(StringComparer.OrdinalIgnoreCase){{"Red",37},{"Green",42}};
        PropertyBag.RegisterDictionary<string,int>();
        var path=PropertyPath.FromKey("Red");
        var folded=PropertyPath.FromKey("RED");
        var nested=new PropertyPath("[\"RED\"].Value");
        Check(list.Count==2,"keys");
        Note(PropertyContainer.TryGetValue(ref list,path,out int a));Note(a);
        Note(PropertyContainer.TryGetValue(ref list,path,out KeyValuePair<string,int> b));Note(b.Key=="Red");Note(b.Value);
        Note(PropertyContainer.TryGetValue(ref list,path,out object c));Note(c is KeyValuePair<string,int>);Note(c is int);End();
        Note(PropertyContainer.TryGetValue(ref list,folded,out int d));Note(d);
        Note(PropertyContainer.TryGetValue(ref list,folded,out KeyValuePair<string,int> e));Note(e.Key=="RED");Note(e.Key=="Red");Note(e.Value);
        Note(PropertyContainer.TryGetValue(ref list,nested,out int f));Note(f);
        Note(PropertyContainer.TryGetValue(ref list,new PropertyPath("[\"rEd\"].Key"),out string g));Note(g=="rEd");End();
        var missing=PropertyPath.FromKey("missing");
        Note(PropertyContainer.TryGetValue(ref list,missing,out int h));Note(h);
        Note(PropertyContainer.TrySetValue(ref list,missing,3));Note(list.Count);
        Note(PropertyContainer.TryGetProperty(ref list,path,out var item));
        if(item!=null){Note(item.Name=="Red");Note(item.IsReadOnly);}else{Note(-1);Note(-1);} End();
        Note(PropertyContainer.TrySetValue(ref list,path,8));Note(list["Red"]);
        Note(PropertyContainer.TrySetValue(ref list,folded,new KeyValuePair<string,int>("Red",91)));Note(list["Red"]);
        Note(PropertyContainer.TrySetValue(ref list,path,new KeyValuePair<string,int>("Green",29)));Note(list["Red"]);Note(list["Green"]);End();
        Note(PropertyContainer.TrySetValue(ref list,nested,77));Note(list["Red"]);
        Note(PropertyContainer.TryGetValue(ref list,nested,out string l));Note(l=="91");End();
        var sorted=new SortedDictionary<string,int>(StringComparer.OrdinalIgnoreCase){{"Red",69}};
        PropertyBag.RegisterIDictionary<SortedDictionary<string,int>,string,int>();
        Note(PropertyContainer.TryGetValue(ref sorted,nested,out int m));Note(m);
        Note(PropertyContainer.TryGetValue(ref sorted,folded,out KeyValuePair<string,int> n));Note(n.Value);
        Note(PropertyContainer.TrySetValue(ref sorted,folded,new KeyValuePair<string,int>("RED",59)));Note(sorted["Red"]);End();
        var values=new HashSet<string>(StringComparer.OrdinalIgnoreCase){"Red"};
        PropertyBag.RegisterHashSet<string>();
        Note(PropertyContainer.TryGetValue(ref values,folded,out string o));Note(o=="Red");Note(o=="RED");
        Note(PropertyContainer.TrySetValue(ref values,folded,"Blue"));Note(values.Contains("Blue"));End();
        var levels=new Dictionary<int,int>{{3,15},{7,8}};
        PropertyBag.RegisterDictionary<int,int>();
        var key=PropertyPath.FromKey(3);
        Note(PropertyContainer.TryGetValue(ref levels,key,out KeyValuePair<int,int> q));Note(q.Key);Note(q.Value);
        Note(PropertyContainer.TryGetValue(ref levels,key,out int r));Note(r);
        try{Note(PropertyContainer.TryGetValue(ref levels,PropertyPath.FromKey("3"),out KeyValuePair<int,int> u));Note(u.Key);Note(u.Value);}
        catch(InvalidCastException){Note(-1);Note(-1);Note(-1);}
        End();
        complete=true;
    }
}
