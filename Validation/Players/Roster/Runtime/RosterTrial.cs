using System;
using UnityEngine;
using System.Collections;
using System.Collections.Specialized;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RosterTrial : MonoBehaviour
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

    BaseListViewController Bind(IList rows){
        var list=new ListView();
        list.itemsSource=rows;
        return list.viewController;
    }
    int mutated,added,removed,moved,changed;
    void Inspect(BaseListViewController view){
        Note(view.GetItemsCount());Note(added);Note(removed);Note(changed);Note(moved);Note(mutated);
        for(int i=0;i<view.GetItemsCount();i++){
            var item=view.GetItemForIndex(i);
            Note(item is int); Note((int)item);
        }
        End();
    }
    void Start() {
        var rows=new ObservableCollection<int>(new[]{4,9,16,25});
        var view=Bind(rows);
        Note(ReferenceEquals(view.itemsSource,rows));
        Note(view.GetItemForIndex(-1)==null);Note(view.GetItemForIndex(rows.Count)==null);
        Inspect(view);
        rows.CollectionChanged+=(o,e)=>{
            mutated++;Note((int)e.Action);Note(e.OldStartingIndex);Note(e.NewStartingIndex);Note(e.NewItems!=null?(int)e.NewItems[0]:-1);
        };
        view.itemsAdded+=indices=>{added++;foreach(var i in indices)Note(i);};
        view.itemsRemoved+=indices=>{removed++;foreach(var i in indices)Note(i);};
        view.itemIndexChanged+=(a,b)=>{moved++;Note(a);Note(b);};
        view.itemsSourceSizeChanged+=()=>changed++;
        rows.Add(36);rows[1]=7;
        Inspect(view);
        view.Move(1,4);view.Move(2,0);view.Move(-1,1);view.Move(2,2);
        Inspect(view);
        view.AddItems(2);Inspect(view);
        view.RemoveItems(new List<int>{4,1,3});view.RemoveItem(0);Inspect(view);
        view.ClearItems();Check(rows.Count==0,"clear");Inspect(view);
        var readOnly=new ReadOnlyObservableCollection<int>(rows);
        view=Bind(readOnly);rows.Add(38);rows.Add(39);Inspect(view);
        try{view.Move(0,1);Note(0);}catch(NotSupportedException){Note(1);}catch(InvalidOperationException){Note(2);}
        try{view.AddItems(1);Note(0);}catch(NotSupportedException){Note(1);}catch(InvalidOperationException){Note(2);}
        Inspect(view);complete=true;
    }
}
