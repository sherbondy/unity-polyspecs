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
public sealed class TillTrial : MonoBehaviour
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

    struct Item {public int quantity; public Item(int n){quantity=n;}}
    void Look<T>(T rows) where T:IList{
        var item=PropertyPath.FromIndex(0);
        Note(rows.Count);
        Note(PropertyContainer.TryGetValue(ref rows,"Count",out int count));Note(count);
        Note(PropertyContainer.TryGetValue(ref rows,item,out int units));Note(units);
        Note(PropertyContainer.TryGetValue(ref rows,item,out object boxed));Note(boxed is int); Note(boxed is short);
        Note(ReferenceEquals(boxed,rows[0]));
        Note(PropertyContainer.TryGetValue(ref rows,"[1].quantity",out int qty)); Note(qty);
        var before=rows[1]; Note(PropertyContainer.TrySetValue(ref rows,new PropertyPath("[1].quantity"),12));
        Note(ReferenceEquals(before,rows[1]));Note(((Item)before).quantity);
        Note(((Item)rows[1]).quantity);
        Note(PropertyContainer.TrySetValue(ref rows,item,(short)15));
        Note(rows[0] is int);Note(rows[0] is short);
        Note(PropertyContainer.TrySetValue(ref rows,item,(object)23));
        Note(rows[0] is int);Note(rows[0] is short);Note(Convert.ToInt32(rows[0]));
        Note(PropertyContainer.TryGetValue(ref rows,PropertyPath.FromIndex(2),out int missing)); Note(missing);
        End();
    }
    void Start() {
        var items=new object[]{7,new Item(9)};
        Check(items.Length==2,"length");
        Look(new ArrayList(items));
        Look<IList>(new ArrayList(items));
        Look<IList>(new List<object>(items));
        Look(new object[]{7,new Item(9)});
        Look(new List<object>{(short)7,new Item(9)});
        Look<IList>(new object[]{7,new Item(9)});
        var none=new List<object>();
        Note(PropertyContainer.TryGetValue(ref none,PropertyPath.FromIndex(0),out object absent));Note(absent==null);End();
        Look(ArrayList.Adapter(new List<object>{7,new Item(9)}));
        complete=true;
    }
}
