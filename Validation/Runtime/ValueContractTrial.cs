using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

// The same source runs in Unity Play Mode and the standalone player.
// The fixture has no dependency on PolySpecs, editor code or package types.
public sealed class ValueContractTrial : MonoBehaviour
{
    public int checks;
    public string failure;
    public bool complete;
    [Serializable] public class Record
    {
        [SerializeField] int id;
        [SerializeField] Vector3 offset;
        public int Id=>id;
        public Vector3 Offset=>offset;
        public void Place(int value,Vector3 p){id=value;offset=p;}
    }
    [Serializable] public class Segment : Record
    {
        [SerializeField] float length;
        public float Length=>length;
        public void Size(float value){length=value;}
    }
    [Serializable] public sealed class Stroke : Segment
    {
        public string name;
    }
    public List<Stroke> strokes;
    public void Configure(){
        strokes=new List<Stroke>();
        var stroke=new Stroke{name="mark"};
        stroke.Place(37,new Vector3(4,8,12));
        stroke.Size(1.25f);
        strokes.Add(stroke);
    }
    int delivered;
    interface IIncrement { int Increment(); }
    struct Counter : IIncrement
    {
        public int count;
        public int Increment() => ++count;
        public override string ToString() => "counter " + count;
        public override int GetHashCode() => 100 + count;
        public override bool Equals(object obj) => obj is Counter c && c.count==count;
    }
    class Label
    {
        public override string ToString() => "label";
        public override int GetHashCode() => 171;
    }
    sealed class Other {}
    sealed class Bucket : IEqualityComparer<int>
    {
        public bool Equals(int a,int b) => a%10==b%10;
        public int GetHashCode(int _) => 0;
    }
    readonly struct Card : IEquatable<Card>, IComparable<Card>
    {
        public readonly int rank, suit;
        public Card(int rank,int suit){this.rank=rank;this.suit=suit;}
        public bool Equals(Card other) => rank==other.rank;
        public override int GetHashCode() => rank%2;
        public int CompareTo(Card other) => rank.CompareTo(other.rank);
    }
    sealed class Key
    {
        public int id;
        public override int GetHashCode() => 7;
        public override bool Equals(object obj) => obj is Key k&&k.id==id;
    }
    [Flags] enum Layers { First=1, Second=2, Both=3, Third=4 }
    static T ConvertValue<T>(object obj) => (T)obj;
    public static int Exchange(ref int before,out int after)
    {
        after=before+1;
        before=-1;
        return after*2;
    }
    public static CounterProxy Identity(CounterProxy value) => value;
    public struct CounterProxy { public int value; }
    void ReadValue(int value) { delivered=value; }
    void Check(bool ok,string label)
    {
        ++checks;
        if(!ok&&string.IsNullOrEmpty(failure))failure=label;
    }
    void Start()
    {
        Check(strokes.Count==1&&strokes[0].name=="mark","nested list");
        Check(strokes[0].Length==1.25f&&strokes[0].Id==37&&strokes[0].Offset.y==8,"inherited private serialized fields");
        object zero=0, single=0f, other=0;
        object flag=false;
        Check(zero!=null && flag!=null && single!=null,"presence");
        Check(zero is int && !(zero is uint) && !(single is int) && flag is bool,"exact types");
        Check(zero.GetType()==typeof(int) && single.GetType()==typeof(float),"type tokens");
        Check(ReferenceEquals(zero,zero) && !ReferenceEquals(zero,other),"identity");
        Check(Equals(zero,other) && !Equals(zero,single) && !Equals(flag,zero),"equality");
        Check(!ConvertValue<bool>(flag) && ConvertValue<float>(single)==0f,"generic unbox");
        int? missing=null, number=13;
        object absent=missing, present=number;
        Check(absent==null && present is int && (int?)present==13 && !(absent is int?),"nullable box");
        Check(ConvertValue<int?>(absent)==null && ConvertValue<int?>(present)==13,"nullable unbox");
        bool caught=false;
        try{ConvertValue<int>(single);}catch(InvalidCastException){caught=true;}
        Check(caught,"invalid unbox");
        caught=false;
        try{ConvertValue<int>(null);}catch(NullReferenceException){caught=true;}
        Check(caught,"null unbox");
        object label=new Label();
        Check(label is Label && label as Other==null && ConvertValue<Label>(null)==null,"safe cast");
        caught=false;
        try{ConvertValue<Other>(label);}catch(InvalidCastException){caught=true;}
        Check(caught,"invalid cast");
        Check(label.ToString()=="label" && label.GetHashCode()==171,"class overrides");
        Counter original=new Counter{count=10};
        object box=original;
        var increment=(IIncrement)box;
        Check(increment.Increment()==11 && original.count==10,"boxed receiver");
        var copy=(Counter)box;
        Check(copy.Increment()==12 && ((Counter)box).count==11,"independent copy");
        Check(box.ToString()=="counter 11" && box.GetHashCode()==111,"struct overrides");
        Check(Equals(box,new Counter{count=11}) && !Equals(box,original),"struct equality");
        Check(string.Format("{0} {1} {2} {3} {4:D3}",box,flag,'x',label,7)=="counter 11 False x label 007","format");
        object mask=Layers.First|Layers.Second|Layers.Third;
        Check(mask is Enum && mask.ToString()=="Both, Third","flag names");
        Check(((Layers)mask).HasFlag(Layers.Both) && !Layers.First.HasFlag(Layers.Second),"flag values");
        var map=new Dictionary<object,string>{{zero,"int"},{single,"float"},{flag,"bool"},{box,"counter"}};
        Check(map.Count==4 && map[other]=="int" && map[0f]=="float" && map[false]=="bool","object keys");
        Check(map[new Counter{count=11}]=="counter","struct key");
        object texts=new string[]{"one","two"};
        Check(texts is object[] && texts is IEnumerable<string> && !(texts is int[]),"array variance");
        object[] objects=(object[])texts;
        caught=false;
        try{objects[1]=single;}catch(ArrayTypeMismatchException){caught=true;}
        Check(caught && (string)objects[1]=="two","array store");
        Array array=new float[]{1,2};
        Check(array.GetValue(1) is float && (float)array.GetValue(1)==2f,"boxed array read");
        array.SetValue(5f,0);
        var clone=(float[])array.Clone();
        Check(clone[0]==5f && clone.GetType()==typeof(float[]),"array clone");
        object items=new List<string>{"abc"};
        Check(items is List<string> && !(items is List<object>) && items is IEnumerable<object>,"generic variance");
        Check(items.GetType()==typeof(List<string>) && items.GetType()!=typeof(List<int>),"closed types");
        gameObject.SendMessage(nameof(ReadValue),17);
        Check(delivered==17,"typed message");
        var exchange=typeof(ValueContractTrial).GetMethod(nameof(Exchange));
        object[] args={3,null};
        object result=exchange.Invoke(null,args);
        Check(result is int && (int)result==8 && (int)args[0]==-1 && (int)args[1]==4,"reflected arguments");
        var identity=typeof(ValueContractTrial).GetMethod(nameof(Identity));
        object proxy=identity.Invoke(null,new object[]{new CounterProxy{value=33}});
        Check(proxy is CounterProxy && ((CounterProxy)proxy).value==33,"reflected struct");
        caught=false;
        try{identity.Invoke(null,new object[]{box});}catch(ArgumentException){caught=true;}
        Check(caught,"reflected mismatch");
        CompareCollections();
        complete=true;
    }
    void CompareCollections()
    {
        var bucket=new Bucket();
        var map=new Dictionary<int,string>(bucket){{1,"a"},{2,"b"}};
        map[11]="z";
        Check(map.Count==2 && map[1]=="z" && map[22]=="b","collisions");
        Check(ReferenceEquals(map.Comparer,bucket) && map.Comparer.Equals(4,14),"retained comparer");
        Check(map.Remove(21) && !map.ContainsKey(11) && map.ContainsKey(12),"remove collision");
        bool caught=false;
        try{map.Add(32,"bad");}catch(ArgumentException){caught=true;}
        Check(caught,"duplicate exception");
        var labels=new Dictionary<string,int>(StringComparer.OrdinalIgnoreCase){{"First",1}};
        labels["fIRST"]=2;
        Check(labels["FIRST"]==2 && labels.Keys.First()=="First","canonical key");
        var set=new HashSet<int>(new[]{1,2,11,3},bucket);
        Check(set.Count==3 && set.SetEquals(new[]{21,22,23}),"set equality");
        Check(set.IsProperSubsetOf(new[]{1,2,3,4}) && set.IsSupersetOf(new[]{12}),"set containment");
        set.SymmetricExceptWith(new[]{1,11,4});
        Check(set.SetEquals(new[]{2,3,4}) && set.RemoveWhere(i=>i%2==0)==2,"symmetric difference");
        var handles=new Dictionary<object,string>{{new Key{id=7},"ok"},{new Key{id=9},"other"}};
        Check(handles[new Key{id=7}]=="ok","object override");
        var cards=new HashSet<Card>{new Card(2,1),new Card(3,1),new Card(2,2),new Card(4,5)};
        Check(cards.Count==3 && cards.Contains(new Card(4,2)),"equatable struct");
        Check(EqualityComparer<Card>.Default.Equals(new Card(5,1),new Card(5,3)),"generic equality");
        var list=new List<Card>{new Card(7,2),new Card(5,6),new Card(2,1)};
        list.Sort();
        Check(list[0].rank==2 && list[2].rank==7 && list.IndexOf(new Card(5,3))==1,"comparison and lookup");
        var reverse=Comparer<Card>.Create((a,b)=>b.rank-a.rank);
        list.Sort(reverse);
        Check(list.BinarySearch(new Card(2,5),reverse)==2 && list.BinarySearch(new Card(4,1),reverse)==~2,"binary search");
        var unique=new[]{2,1,12,4}.Distinct(bucket).ToList();
        Check(unique.Count==3 && unique.SequenceEqual(new[]{22,11,14},bucket),"sequence equality");
        var names=new[]{"Z","a","B"}.OrderBy(s=>s,StringComparer.OrdinalIgnoreCase).ToArray();
        Check(names[0]=="a" && names[2]=="Z","ordered sequence");
        var lengths=names.ToDictionary(s=>s,s=>s.Length,StringComparer.OrdinalIgnoreCase);
        Check(lengths["z"]==1 && lengths["A"]==1,"projected dictionary");
    }
}
