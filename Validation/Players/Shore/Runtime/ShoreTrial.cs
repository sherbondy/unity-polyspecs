using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using Cysharp.Threading.Tasks.Linq;
using System.Collections.Generic;
using System.Threading;
using System.Linq;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ShoreTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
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

    class Tracker<T> { public T point; }
    void Measure<T>(T a,T b){
        var store=new Tracker<T>{point=a};
        var stream=UniTaskAsyncEnumerable.EveryValueChanged(store,p=>p.point);
        // Inspect the comparer chosen by the package without a live player loop.
        var field=stream.GetType().GetField("equalityComparer",BindingFlags.NonPublic|BindingFlags.Instance);
        Check(field!=null,"comparer metadata");
        var cmp=(IEqualityComparer<T>)field.GetValue(stream);
        Check(cmp!=null,"selection");
        Note(cmp.Equals(a,b));Note(cmp.Equals(a,a));Note(cmp.Equals(b,a));
        var h=cmp.GetHashCode(a);
        Note(h>>16);Note(h&65535);
        var map=new Dictionary<T,int>(cmp);map[a]=13;map[b]=52;
        Note(map.Count);Note(map[a]);Note(map[b]);
        store.point=b;Note(map[store.point]);
        End();
    }
    void Start() {
        Measure(new Vector2(1.7f,3.8f),new Vector2(1.700001f,3.8f));
        Measure(new Vector3(3.41f,-.41f,9f),new Vector3(3.41f,-.41f,9f));
        Measure(new Vector4(0,0,1.3f,-2),new Vector4(0,0,1.3f,-2.1f));
        Measure(new Quaternion(1.5f,-3.3f,2f,.25f),new Quaternion(-1.5f,3.3f,-2f,-.25f));
        Measure(new Color(.25f,.75f,.15f,1),new Color(.25f,.75f,.15f,1));
        Measure(new Color32(130,20,255,164),new Color32(130,20,255,163));
        Measure(new Rect(-2,3,7,9),new Rect(-2,3,7,9));
        Measure(new Bounds(new Vector3(2,-3,7),new Vector3(2,3,1)),new Bounds(new Vector3(2,-3,7),new Vector3(2,3,1)));
        Measure(new Vector2Int(100,50),new Vector2Int(100,49));
        Measure(new Vector3Int(11,2,1),new Vector3Int(11,2,1));
        Measure(new RectInt(-4,1,7,3),new RectInt(-4,1,7,3));
        Measure(new BoundsInt(2,3,4,5,6,7),new BoundsInt(2,3,4,5,6,7));
        Measure(new RangeInt(1,23),new RangeInt(3,24));
        Measure(new Vector3(float.NaN,0,1),new Vector3(float.NaN,0,1));
        Measure(new Vector4(-0f,1,0,1),new Vector4(0f,1,0,1));
        Measure(new Vector2(1,float.NaN),new Vector2(1,float.NaN));
        complete=true;
    }
}
