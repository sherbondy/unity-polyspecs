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
public sealed class VaultTrial : MonoBehaviour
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

    struct Item {
        public int quantity;
        public object token;
        public Item(int n,object entry){quantity=n;token=entry;}
    }
    class Package {
        public object top;
        public object[] orders;
        public IReadOnlyList<int> quotas;
    }
    void Start() {
        object first=new Item(11,(short)7);
        object prior=first;
        Check((first is Item),"setup");
        Note(PropertyContainer.TryGetValue(ref first,"quantity",out int q)); Note(q);
        Note(PropertyContainer.TryGetValue(ref first,"token",out short t)); Note(t);
        Note(PropertyContainer.TrySetValue(ref first,"quantity",18)); Note(((Item)first).quantity);
        Note(((Item)prior).quantity);Note(ReferenceEquals(prior,first));End();

        var list=new Package{top=first,orders=new[]{first,prior}};
        Note(PropertyContainer.TryGetValue(ref list,"top",out Item obj));Note(obj.quantity);
        Note(PropertyContainer.TryGetValue(ref list,"top.token",out object value));Note(value is short);
        Note(PropertyContainer.TrySetValue(ref list,"top",new Item(23,prior)));
        Note(list.top is Item);Note(((Item)list.top).quantity);End();

        Note(PropertyContainer.TrySetValue(ref list,"top.token.quantity",62));
        Note(((Item)((Item)list.top).token).quantity);Note(((Item)prior).quantity);
        Note(ReferenceEquals(prior,((Item)list.top).token));
        Note(PropertyContainer.TryGetValue(ref list,"top.token.quantity",out long number));Note(number);
        Note(PropertyContainer.TryGetProperty(ref list,new PropertyPath("top.token.quantity"),out var prop));
        Note(prop!=null&&prop.Name=="quantity");End();

        var route=new PropertyPath("orders[1].token");
        Note(PropertyContainer.TrySetValue(ref list,route,(int?)43));
        Note(((Item)list.orders[1]).token is int); Note(((Item)prior).token is short);
        Note(PropertyContainer.TrySetValue(ref list,route,(int?)null));
        Note(((Item)list.orders[1]).token==null); Note(((Item)prior).token is short);End();

        var map=new Dictionary<string,object>{{"top",list.top}};
        Note(PropertyContainer.TryGetValue(ref map,"[\"top\"].Value.quantity",out byte score)); Note(score);
        Note(PropertyContainer.TrySetValue(ref map,"[\"top\"].Value.quantity",(short)11));
        Note(((Item)map["top"]).quantity);End();

        list.quotas=new ReadOnlyCollection<int>(new List<int>{12,22,32});
        Note(PropertyContainer.TryGetValue(ref list,"quotas[1]",out int goal));Note(goal);
        try{ Note(PropertyContainer.TrySetValue(ref list,"quotas[1]",11)); Note(false); }
        catch(NotSupportedException){ Note(false); Note(true); }
        Note(list.quotas[1]);End();

        list.quotas=new List<int>{12,22,32};
        Note(PropertyContainer.TryGetValue(ref list,"quotas[1]",out int goal2));Note(goal2);
        Note(PropertyContainer.TrySetValue(ref list,"quotas[1]",11)); Note(list.quotas[1]);End();
        complete=true;
    }
}
