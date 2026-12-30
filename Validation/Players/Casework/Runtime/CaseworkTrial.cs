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
public sealed class CaseworkTrial : MonoBehaviour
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
    struct Lot {
        public int value;
        public string id;
        public Lot(int n){value=n;id="Lot"+n;}
    }
    class Row {
        public int quantity;
    }
    void Decode(object value){
        Note(value is Lot); Note(value==null);
        if(value is Lot x){Note(x.value);Note(x.id==null);}
    }
    void Start() {
        var stock=new ObservableCollection<Lot>();
        var c=Bind(stock);
        stock.Add(new Lot(3));stock.Add(new Lot(6));stock.Add(new Lot(9));
        c.AddItems(2); Note(c.GetItemsCount());Decode(c.GetItemForIndex(1));Decode(c.GetItemForIndex(4));End();
        c.Move(4,0); Decode(c.GetItemForIndex(0));Decode(c.GetItemForIndex(2));End();
        c.RemoveItems(new List<int>{0,3});Note(c.GetItemsCount());Decode(c.GetItemForIndex(0));End();
        var rows=new Collection<Row>();
        c=Bind(rows);c.AddItems(2);Note(rows.Count);Note(rows[0]==null);End();
        var row=new Row{quantity=9};rows[1]=row; c.Move(1,0);Note(ReferenceEquals(row,c.GetItemForIndex(0)));Note(rows[0].quantity);End();
        var option=new ObservableCollection<int?>(new int?[]{1,2,null,4});
        c=Bind(option);c.AddItems(1);Note(option.Count);Note(c.GetItemForIndex(4)==null);Note(c.GetItemForIndex(2)==null);End();
        c.Move(1,4);Note((int)c.GetItemForIndex(4));Note(option[1].HasValue);End();
        var group=new ObservableCollection<DayOfWeek>{DayOfWeek.Monday,DayOfWeek.Friday};c=Bind(group);
        c.AddItems(1);Note((int)group[2]); Note(c.GetItemForIndex(1) is DayOfWeek);
        c.Move(0,2);Note(group[2]==DayOfWeek.Monday);Note(c.GetItemForIndex(1) is int);
        Check(rows.Count==2,"length");End();
        complete=true;
    }
}
