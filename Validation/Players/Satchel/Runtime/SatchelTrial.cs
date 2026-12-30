using System;
using UnityEngine;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SatchelTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    struct Cell {
        public int key;
        public override bool Equals(object obj)=>obj is Cell c && key%5==c.key%5;
        public override int GetHashCode()=>key%5;
    }
    class Route {
        public int key;
        public override bool Equals(object obj)=>obj is Route r && r.key==key;
        public override int GetHashCode()=>key*17;
    }
    struct Segment {
        public Cell x;
        public Route r;
        public decimal weight;
        public TimeSpan start;
    }
    struct Ledger {
        public int id;
        public Segment segment;
        public Vector3 location;
    }
    struct Sku {
        public int code;
        public object attributes;
    }
    void Pair<T>(T a,T b)where T:struct{
        object u=a,v=b;
        var cmp=EqualityComparer<T>.Default;
        Note(cmp.Equals(a,b));Note(a.Equals(b));Note(u.Equals(v));Note(object.Equals(a,b));
        Note(cmp.GetHashCode(a)==a.GetHashCode());
        Note(u.GetHashCode()==a.GetHashCode());
        if(cmp.Equals(a,b))Check(cmp.GetHashCode(a)==cmp.GetHashCode(b),"hash invariant");
        var set=new HashSet<T>(); Note(set.Add(a));Note(set.Contains(b));Note(set.Add(b));Note(set.Count);
        var boxes=new HashSet<object>();Note(boxes.Add(u)); Note(boxes.Contains(v));Note(boxes.Add(v));Note(boxes.Count);
        var d=new Dictionary<T,int>{[a]=37,[b]=24};Note(d.Count);Note(d[a]);Note(d[b]);End();
    }
    void Start() {
        var ray=new Ray(new Vector3(1,-2,3),Vector3.forward);
        Pair(ray,new Ray(new Vector3(1,-2,3),Vector3.forward));
        Pair(new Ray2D(Vector2.right,Vector2.right),new Ray2D(Vector2.right,Vector2.up));
        var s1=new Segment{x=new Cell{key=1},r=new Route{key=7},weight=1.200m,start=TimeSpan.FromHours(2)};
        var s2=new Segment{x=new Cell{key=6},r=new Route{key=7},weight=1.2m,start=TimeSpan.FromMinutes(120)};
        Pair(s1,s2);
        Pair(s1.x,s2.x);
        var copy=s1;
        copy.r=new Route{key=7};Pair(s1,copy);
        copy=s1;copy.x=s2.x;Pair(s1,copy);
        var entry=new Ledger{id=5,segment=s1,location=Vector3.one};
        Pair(entry,new Ledger{id=5,segment=s2,location=Vector3.one});
        s2.start=TimeSpan.FromDays(2);Pair(s1,s2);
        Pair(new Sku{code=1,attributes=s1.x},new Sku{code=1,attributes=s2.x});
        Pair(new Sku{code=1,attributes=s1.r},new Sku{code=1,attributes=s2.r});
        Pair(new Sku{code=1,attributes=1},new Sku{code=1,attributes=1.0f});
        Pair(new Sku{code=1,attributes=entry},new Sku{code=1,attributes=entry});
        complete=true;
    }
}
