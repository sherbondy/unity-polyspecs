using System;
using System.Collections;
using System.Collections.Generic;
using System.Runtime.CompilerServices;
using UnityEngine;

public sealed class TuplesTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[2048];
    void Need(bool value,string label){if(!value)throw new Exception(label);checks++;}
    void Take(int n){samples[count++]=n;}
    void Text(string s){Take(s.Length);foreach(var c in s)Take(c);}
    void Observe(ITuple tuple,int n){
        Need(tuple.Length==n,"arity "+n);
        Take(tuple.Length);
        for(int i=0;i<n;i++)Text(tuple[i]?.ToString()??"");
        bool caught=false;
        try{var invalid=tuple[n];}catch(IndexOutOfRangeException){caught=true;}
        Need(caught,"tuple index bounds");
        Text(tuple.ToString());
    }
    void Run(){
        var a=(1,"north",3,4,5,6,7,8,9,10,11,12,13,14,15);
        var b=a;
        b.Item15=23;
        Need(a.Item15==15&&b.Item15==23&&a.Item8==8,"nested value copy");
        Need(!a.Equals(b)&&a.CompareTo(b)<0&&b.CompareTo(a)>0,"nested comparison");
        object box=a;
        Need(a.Equals(box)&&a.GetHashCode()==box.GetHashCode(),"boxed value");
        Observe(a,15);
        var words=(word:"sky",item:(3,5),enabled:true);
        Observe(words,3);
        var dict=new Dictionary<(int,string),int>{{(1,"x"),7},{(2,"y"),11}};
        Need(dict[(2,"y")]==11&&!dict.ContainsKey((1,"y")),"tuple dictionary");
        var tuples=new[]{(3,4),(1,3),(1,1)};
        Array.Sort(tuples);
        Need(tuples[0].Item1==1&&tuples[0].Item2==1&&tuples[2].Item1==3,"tuple order");
        Observe(ValueTuple.Create(1),1);
        Observe(ValueTuple.Create(1,2),2);
        Observe(ValueTuple.Create(1,2,3),3);
        Observe(ValueTuple.Create(1,2,3,4),4);
        Observe(ValueTuple.Create(1,2,3,4,5),5);
        Observe(ValueTuple.Create(1,2,3,4,5,6),6);
        Observe(ValueTuple.Create(1,2,3,4,5,6,7),7);
        Observe(ValueTuple.Create(1,2,3,4,5,6,7,8),8);
        Observe(ValueTuple.Create(),0);
        var pair=Tuple.Create("map",5);
        Need(pair.Item1=="map"&&pair.Item2==5&&pair.Equals(Tuple.Create("map",5)),"reference tuple");
        Need(((IComparable)pair).CompareTo(Tuple.Create("map",7))<0,"reference ordering");
        Observe(pair,2);
        var eight=Tuple.Create(1,2,3,4,5,6,7,8);
        Need(eight.Rest.Item1==8&&eight.Item7==7,"reference rest");
        Observe(eight,8);
        var converted=eight.ToValueTuple();
        Need(converted.Item8==8&&converted.ToTuple().Equals(eight),"conversion");
        Observe(converted,8);
    }
    void Start(){try{Run();complete=true;}catch(Exception e){failure=e.Message;}}
}
