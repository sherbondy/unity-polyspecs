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
public sealed class StandTrial : MonoBehaviour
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

    void Start(){
        var track=new ObservableCollection<int>(new[]{2,5,7});
        var list=new ReadOnlyObservableCollection<int>(track);
        Note(list.Count);Note(list[1]);Note(list.Contains(7));Note(list.IndexOf(2));End();
        int score=0;foreach(var n in list)score+=n; Note(score);
        IEnumerator<int> cursor=list.GetEnumerator(); Note(cursor.MoveNext()); Note(cursor.Current);
        track.Insert(0,4);try{Note(cursor.MoveNext());}catch(InvalidOperationException){Note(-1);}
        cursor.Dispose();End();
        IList typed=list;
        Note(typed.Contains(2));Note(typed.Contains((short)2));Note((int)typed[2]);Note(list.Count);
        Note(typed.IndexOf(5)); Note(typed[0] is int);End();
        int mirrored=0,properties=0;
        NotifyCollectionChangedEventHandler change=(o,e)=>{mirrored++;Note(ReferenceEquals(o,list));};
        ((INotifyCollectionChanged)list).CollectionChanged+=change;
        ((INotifyPropertyChanged)list).PropertyChanged+=(o,e)=>properties++;
        track[0]=6;track.Add(1);Note(list.Count);Note(mirrored);Note(properties); End();
        object[] all=new object[7];((ICollection)list).CopyTo(all,1);
        Note(all[1] is int);Note((int)all[3]);Note((int)all[5]);End();
        ((INotifyCollectionChanged)list).CollectionChanged-=change;
        track.Move(0,3);Note(mirrored);Note(properties);Note(list[3]);
        Check(score==14,"sum");End(); complete=true;
    }
}
