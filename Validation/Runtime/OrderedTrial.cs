using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

// Exercise the installed framework through the same public interfaces used
// by game code. Capture values in key order for the external comparison.
public sealed class OrderedTrial : MonoBehaviour
{
    public int checks, count;
    public bool complete;
    public float[] samples=new float[12288];

    private struct Tile : IComparable<Tile>
    {
        public int id, grade;
        public int CompareTo(Tile other)
        {
            int c=grade.CompareTo(other.grade);
            return c!=0?c:id.CompareTo(other.id);
        }
    }
    private sealed class Reverse : IComparer<int>
    {
        public int Compare(int a,int b)=>b.CompareTo(a);
    }

    void Need(bool test)
    {
        checks++;
        if(!test)throw new InvalidOperationException("Ordered check "+checks);
    }
    void Take(int v)=>samples[count++]=v;
    void Take(bool v)=>Take(v?1:0);
    void Sequence(IEnumerable<int> values)
    {
        int n=0;
        foreach(int x in values){Take(x);n++;}
        Take(n);
    }
    void Pairs(IEnumerable<KeyValuePair<int,int>> values)
    {
        int n=0;
        foreach(var p in values){Take(p.Key);Take(p.Value);n++;}
        Take(n);
    }
    void Sets()
    {
        var all=new SortedSet<int>();
        for(int i=0;i<256;i++){
            int v=i*37%199;
            Need(all.Add(v)==(i<199));
            Need(all.Count==Math.Min(199,i+1));
        }
        Need(all.Min==0&&all.Max==198&&all.Comparer.Compare(0,1)<0);
        Sequence(all);
        var subset=all.GetViewBetween(22,176);
        var nested=subset.GetViewBetween(32,155);
        Need(subset.Count==155&&nested.Count==124);
        Need(!subset.Contains(20)&&!nested.Remove(156));
        for(int i=0;i<56;i++)Need(nested.Remove(32+i*2));
        Take(subset.Count);Take(all.Count);
        Need(all.Add(34)&&nested.Contains(34));
        Need(nested.Add(36)&&all.Contains(36));
        try{nested.Add(175);Need(false);}catch(ArgumentOutOfRangeException){Take(1);}
        try{subset.GetViewBetween(26,197);Need(false);}catch(ArgumentOutOfRangeException){Take(2);}
        try{all.GetViewBetween(4,3);Need(false);}catch(ArgumentException){Take(3);}
        Take(all.RemoveWhere(x=>x%5==0));
        Need(all.TryGetValue(2,out var found)&&found==2);
        Need(!all.TryGetValue(0,out found)&&found==0);
        Sequence(all.Reverse());Sequence(nested);
        nested.Clear();
        Need(!all.Any(n=>n>=32&&n<=155));
        Sequence(subset);
        var loose=new[]{5,35,32,22,18,7,6,2,3,35,11,0,76};
        var copy=new SortedSet<int>(all);
        Need(copy.SetEquals(all)&&copy.IsSubsetOf(all)&&copy.IsSupersetOf(all));
        copy.UnionWith(loose);
        Need(copy.Overlaps(loose)&&all.IsProperSubsetOf(copy)&&copy.IsProperSupersetOf(all));
        copy.IntersectWith(new SortedSet<int>(loose));
        Sequence(copy);
        copy.SymmetricExceptWith(loose);
        Need(copy.Count==0);
        copy.UnionWith(loose);
        copy.SymmetricExceptWith(new[]{0,1,3,11,9,4,3});
        copy.ExceptWith(new[]{1,8,9,5});
        Sequence(copy);
        var a=new int[14];
        copy.CopyTo(a,1,3);
        Sequence(a);
        var other=new SortedSet<int>(loose,new Reverse());
        Take(other.Min);Take(other.Max);
        Sequence(other.GetViewBetween(32,3));
        var equality=SortedSet<int>.CreateSetComparer();
        Need(equality.Equals(other,new SortedSet<int>(loose)));
        Need(equality.GetHashCode(other)==equality.GetHashCode(new SortedSet<int>(loose)));
        var it=all.GetEnumerator();
        Need(it.MoveNext());
        all.Add(211);
        try{it.MoveNext();Need(false);}catch(InvalidOperationException){Take(4);}
        it.Dispose();
        var t=new SortedSet<Tile>();
        for(int i=0;i<18;i++)t.Add(new Tile{id=i,grade=i%3});
        foreach(var row in t){Take(row.id);Take(row.grade);}
        ISet<int> asSet=other;
        Need(asSet.Add(500)&&asSet.Remove(500));
        asSet.IntersectWith(new[]{5,7,11});
        Sequence(asSet);
    }
    void Maps()
    {
        var map=new SortedDictionary<int,int>(new Reverse());
        for(int i=0;i<72;i++)map.Add(i*37%79,i*i);
        map[66]=401;
        Need(map.Comparer.Compare(1,2)>0&&map.ContainsValue(401));
        Pairs(map);Sequence(map.Keys);Sequence(map.Values);
        var snapshot=new SortedDictionary<int,int>(map);
        Need(map.TryGetValue(66,out var n)&&n==401&&map.ContainsKey(66));
        Need(!map.TryGetValue(-4,out n)&&n==0);
        try{map.Add(66,4);Need(false);}catch(ArgumentException){Take(5);}
        try{Take(map[900]);Need(false);}catch(KeyNotFoundException){Take(6);}
        IDictionary<int,int> table=map;
        var keys=table.Keys;
        var values=table.Values;
        Need(table.Remove(66)&&!keys.Contains(66)&&!values.Contains(401));
        Need(table.Contains(new KeyValuePair<int,int>(0,0)));
        Need(table.Remove(new KeyValuePair<int,int>(0,0)));
        Need(!table.Remove(new KeyValuePair<int,int>(37,2)));
        var a=new KeyValuePair<int,int>[table.Count+2];
        table.CopyTo(a,1);Pairs(a);
        var it=table.GetEnumerator();
        Need(it.MoveNext());
        table.Add(99,-1);
        try{it.MoveNext();Need(false);}catch(InvalidOperationException){Take(7);}
        it.Dispose();
        map.Clear();
        Need(keys.Count==0&&values.Count==0&&snapshot.Count>=72);
        var names=new SortedDictionary<string,int>(StringComparer.OrdinalIgnoreCase);
        names.Add("B",6);names["a"]=2;names["b"]=9;
        Need(names.Count==2&&names["A"]==2&&names["B"]==9);
        foreach(var p in names){Take(p.Key[0]);Take(p.Value);}
        try{names.Add(null,1);Need(false);}catch(ArgumentNullException){Take(8);}
    }
    void Lists()
    {
        var data=new SortedList<int,int>(12,new Reverse());
        for(int i=0;i<54;i++)data[i*53%61]=i*2;
        Take(data.Capacity);Need(data.Comparer.Compare(3,1)<0);
        int j=data.IndexOfKey(53);
        Need(j==data.IndexOfValue(2)&&data.Values[j]==2&&data.Keys[j]==53);
        data.RemoveAt(j);Need(!data.ContainsKey(53)&&!data.ContainsValue(2));
        var copy=new SortedList<int,int>(data);
        data.Clear();data.TrimExcess();Take(data.Capacity);
        data.Capacity=10;Take(data.Capacity);
        Pairs(copy);
        Need(copy.TryGetValue(0,out int q)&&q==0&&copy.Remove(0));
        Need(!copy.TryGetValue(0,out q)&&q==0);
        Sequence(copy.Keys);Sequence(copy.Values);
        try{copy.RemoveAt(copy.Count);Need(false);}catch(ArgumentOutOfRangeException){Take(9);}
        try{copy.Keys[0]=9;Need(false);}catch(NotSupportedException){Take(10);}
        IDictionary legacy=copy;
        legacy.Add(999,101);
        Need((int)legacy[999]==101&&legacy[888]==null);
        legacy.Remove(999);
        var it=legacy.GetEnumerator();
        while(it.MoveNext()){Take((int)it.Key);Take((int)it.Value);}
        var boxed=new System.Collections.SortedList();
        foreach(int key in new[]{7,4,2,9})boxed.Add(key,key*3);
        boxed.SetByIndex(1,47);
        Take((int)boxed.GetByIndex(1));Take((int)boxed.GetKey(1));Take(boxed.IndexOfValue(47));
        foreach(DictionaryEntry entry in boxed){Take((int)entry.Key);Take((int)entry.Value);}
    }
    void Hashes()
    {
        // Hash codes are process local. Compare the overloads to the
        // accumulator within each process and exercise deliberate collisions.
        var h=new HashCode();
        h.Add(1);Need(h.ToHashCode()==HashCode.Combine(1));
        h.Add(12);Need(h.ToHashCode()==HashCode.Combine(1,12));
        h.Add(-2);Need(h.ToHashCode()==HashCode.Combine(1,12,-2));
        h.Add(34);Need(h.ToHashCode()==HashCode.Combine(1,12,-2,34));
        h.Add(0);Need(h.ToHashCode()==HashCode.Combine(1,12,-2,34,0));
        h.Add(41);Need(h.ToHashCode()==HashCode.Combine(1,12,-2,34,0,41));
        h.Add(-10);Need(h.ToHashCode()==HashCode.Combine(1,12,-2,34,0,41,-10));
        h.Add(99);Need(h.ToHashCode()==HashCode.Combine(1,12,-2,34,0,41,-10,99));
        var a=new HashCode();var b=new HashCode();
        a.Add("abc",StringComparer.OrdinalIgnoreCase);
        b.Add("ABc",StringComparer.OrdinalIgnoreCase);
        Need(a.ToHashCode()==b.ToHashCode());
        Need(HashCode.Combine<object>(null)==HashCode.Combine(0));
    }

    public void Run()
    {
        count=checks=0;complete=false;
        Sets();
        Maps();
        Lists();
        Hashes();
        complete=true;
    }
    void Start()=>Run();
}
