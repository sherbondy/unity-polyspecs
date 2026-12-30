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
public sealed class BazaarTrial : MonoBehaviour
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
    void Start(){
        var goods=new ArrayList{10,"Bread",12.5f};
        var c=Bind(goods);
        Note(c.GetItemsCount());Note(ReferenceEquals(goods,c.itemsSource));
        c.AddItems(2);Note(c.GetItemForIndex(3)==null);Note((float)c.GetItemForIndex(2));End();
        c.Move(1,4); Note(c.GetItemForIndex(1) is float);Note((string)c.GetItemForIndex(4)=="Bread");End();
        c.RemoveItem(0);Note(c.GetItemsCount());Note(c.itemsSource[0] is float);End();
        var live=ArrayList.ReadOnly(goods);var watch=Bind(live);
        goods.Add("Iron");Note(watch.GetItemsCount()); Note((string)watch.GetItemForIndex(4)=="Iron");
        try{watch.AddItems(1);Note(0);}catch(InvalidOperationException){Note(1);}catch(NotSupportedException){Note(2);}End();
        c.ClearItems();Note(watch.GetItemsCount());End();
        goods.Add("glass");goods.Add(33); c=Bind(ArrayList.FixedSize(goods));
        c.Move(1,0);Note((int)goods[0]);
        try{c.RemoveItem(0);Note(0);}catch(InvalidOperationException){Note(1);}catch(NotSupportedException){Note(2);}
        Note(c.GetItemsCount());Check(goods.Count==2,"fixed length");End();complete=true;
    }
}
