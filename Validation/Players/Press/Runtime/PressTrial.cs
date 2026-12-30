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
public sealed class PressTrial : MonoBehaviour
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

    BaseListViewController Bind(IList rows){
        var list=new ListView();
        list.itemsSource=rows;
        return list.viewController;
    }
    class Line : INotifyPropertyChanged {
        public event PropertyChangedEventHandler PropertyChanged;
        int n;
        public int Quantity{get=>n;set{n=value;PropertyChanged?.Invoke(this,new PropertyChangedEventArgs(nameof(Quantity)));}}
    }
    int calls;
    void OnChange(object sender,ListChangedEventArgs e){calls++;Note((int)e.ListChangedType);Note(e.NewIndex);Note(e.OldIndex);}
    void Start(){
        var items=new BindingList<Line>();
        items.ListChanged+=OnChange;
        var view=Bind(items);
        var item=new Line{Quantity=2};items.Add(item);items.Add(new Line{Quantity=12});
        Note(calls);Note(view.GetItemsCount());End();
        item.Quantity=9;Note(((Line)view.GetItemForIndex(0)).Quantity);Note(calls);End();
        view.Move(0,1);Note(ReferenceEquals(item,view.GetItemForIndex(1)));Note(calls);End();
        view.AddItems(1);Note(view.GetItemsCount());Note(items[2]==null);Note(calls);End();
        view.RemoveItem(0);Note(items.Count);item.Quantity=11;Note(calls);End();
        items.ResetBindings();Note(calls);items.ListChanged-=OnChange;
        Check(items.Count==2,"binding");Note(items[0].Quantity);End();
        complete=true;
    }
}
