using System;
using UnityEngine;
using System.Collections;
using System.Collections.Specialized;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CupboardTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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

    class Feed : List<int>,IList<int>{
        public int visits,lookups,copies,contains;
        public Feed(){Add(17);Add(31);Add(42);}
        int IList<int>.IndexOf(int q){lookups++;return FindIndex(n=>n%10==q%10);}
        bool ICollection<int>.Contains(int q){contains++;return FindIndex(n=>n%10==q%10)>=0;}
        void ICollection<int>.CopyTo(int[] buf,int offset){copies++;base.CopyTo(buf,offset);}
        IEnumerator<int> IEnumerable<int>.GetEnumerator(){visits++;return base.GetEnumerator();}
    }
    class Visible<T>:ReadOnlyCollection<T>{
        public Visible(IList<T> owner):base(owner){}
        public IList<T> Backing=>Items;
    }
    void Start() {
        var feed=new Feed();
        var view=new Visible<int>(feed);
        Note(ReferenceEquals(view.Backing,feed));Note(view.Count); Note(view[2]); End();
        Note(view.Contains(37)); Note(view.IndexOf(21));Note(feed.contains);Note(feed.lookups); End();
        var buf=new int[5];view.CopyTo(buf,1);
        Note(feed.copies);Note(buf[1]);Note(buf[3]);End();
        int sum=0;foreach(int i in view)sum+=i;Note(sum); Note(feed.visits);End();
        var v=view.GetEnumerator();
        Note(v.MoveNext());Note(v.Current);
        feed.Add(64);
        try{Note(v.MoveNext());}catch(InvalidOperationException){Note(-1);}
        v.Dispose();Note(feed.visits);End();
        var nested=new Visible<int>(view);
        Note(ReferenceEquals(nested.Backing,view));Note(ReferenceEquals(nested.Backing,feed));Note(nested[3]);End();
        IList<int> items=nested;
        Note(items.Contains(64));Note(items.IndexOf(72));Note(items.IsReadOnly);
        try{items.RemoveAt(0);Note(false);}catch(NotSupportedException){Note(true);}End();
        IList raw=view;
        Note(raw.Contains(47));Note(raw.IndexOf(11));Note(raw.IndexOf(21f));
        Note((int)raw[0]);Note(raw.Count);Note(raw.IsReadOnly);End();
        Check(sum==90,"sum");Note(feed.lookups);Note(feed.contains);Note(feed.copies);End();
        feed[1]=65; Note(view[1]);Note(nested[1]);Note(raw[1] is int);
        Note(nested.Count);End();
        complete=true;
    }
}
