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
public sealed class NoticeTrial : MonoBehaviour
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

    int edits,props,mirror,guarded;
    void Changed(object sender,NotifyCollectionChangedEventArgs args){
        edits++;
        Note((int)args.Action);Note(args.NewStartingIndex);Note(args.OldStartingIndex);
        Note(args.NewItems?.Count??0);Note(args.OldItems?.Count??0);
        Note(args.NewItems==null?-2:(int)args.NewItems[0]);Note(args.OldItems==null?-2:(int)args.OldItems[0]);
    }
    void Show(IList<int> view){
        Note(edits);Note(props);Note(mirror);Note(guarded);Note(view.Count);
        foreach(var n in view)Note(n); End();
    }
    void Start() {
        var stock=new ObservableCollection<int>(new[]{12,15});
        var pending=new ReadOnlyObservableCollection<int>(stock);
        stock.CollectionChanged+=Changed;
        PropertyChangedEventHandler mark=(o,e)=>{props+=e.PropertyName=="Count"?10:1;};
        ((INotifyPropertyChanged)stock).PropertyChanged+=mark;
        ((INotifyCollectionChanged)pending).CollectionChanged+=(o,e)=>mirror++;
        stock.Add(17);stock.Insert(0,7);Show(pending);
        stock[1]=27;Show(pending);
        stock.Move(2,1);Show(pending);
        NotifyCollectionChangedEventHandler follow=(o,e)=>{
            if(e.Action==NotifyCollectionChangedAction.Add&&stock.Count<6){
                try{stock.Add(101);}catch(InvalidOperationException){guarded++;}
            }
        };
        stock.CollectionChanged+=follow;
        stock.Add(6);stock.CollectionChanged-=follow;Show(pending);
        Check(stock.Contains(27),"current");stock.Remove(27);Show(pending);
        stock.CollectionChanged-=Changed;
        ((INotifyPropertyChanged)stock).PropertyChanged-=mark;
        stock.RemoveAt(0);Show(pending);
        bool readOnly=false;
        try{((IList<int>)pending).Add(36);}catch(NotSupportedException){readOnly=true;}
        Note(readOnly);Note(pending.IndexOf(17));Show(pending);
        stock.Clear();Show(pending);Check(!pending.Any(),"empty"); complete=true;
    }
}
