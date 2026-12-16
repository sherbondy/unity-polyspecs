using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

public sealed class LinqTrial:MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];
    void Need(bool ok,string label){if(!ok)throw new Exception(label);checks++;}
    void Take(float x){samples[count++]=x;}
    void Record(IEnumerable<int> items){
        int total=0;
        foreach(var v in items){Take(v);total++;}
        Take(total);
    }
    sealed class Magnitude:IEqualityComparer<int>,IComparer<int>{
        public int Compare(int x,int y)=>Math.Abs(x).CompareTo(Math.Abs(y));
        public bool Equals(int x,int y)=>Math.Abs(x)==Math.Abs(y);
        public int GetHashCode(int x)=>Math.Abs(x);
    }
    int seen,closed;
    IEnumerable<int> Sequence(int n){
        try{for(int i=0;i<n;i++){seen++;yield return i;}}
        finally{closed++;}
    }
    void Flow(){
        var seq=Sequence(4096).Where(n=>n%2!=0).Select((x,i)=>x*2+i);
        Need(seen==0,"deferred");
        Record(seq.Take(3));
        Need(seen==6&&closed==1,"stop");
        Need(seq.First()==2&&seen==8&&closed==2,"restarted");
        Need(seq.Any()&&seq.Any(n=>n==2)&&closed==4,"any");
        Need(!seq.All(n=>n==7)&&closed==5,"all");
        Need(seq.Skip(1).FirstOrDefault()==7&&closed==6,"skip");
        Need(Sequence(9).Count()==9&&Sequence(6).Count(n=>n%2==1)==3,"count");
        Need(Sequence(10).LongCount()==10L&&Sequence(6).LongCount(n=>n>1)==4L,"long count");
        Need(Sequence(8).ElementAt(5)==5&&Sequence(7).ElementAtOrDefault(7)==0,"element");
        Need(Sequence(7).Last()==6&&Sequence(6).Last(x=>x<4)==3&&Sequence(8).LastOrDefault()==7&&Sequence(8).LastOrDefault(x=>x<4)==3,"last");
        Need(Sequence(8).First(x=>x>2)==3&&Sequence(10).FirstOrDefault(x=>x>6)==7,"first");
        Need(Sequence(1).Single()==0&&Sequence(7).Single(x=>x==3)==3,"single");
        Need(Enumerable.Empty<int>().SingleOrDefault()==0&&Sequence(3).SingleOrDefault(n=>n>1)==2,"single default");
        bool duplicate=false;
        try{Sequence(3).Single();}catch(InvalidOperationException){duplicate=true;}
        Need(duplicate,"multiple matches");
        var arr=Enumerable.Range(10,11).ToArray();
        Need(arr.AsEnumerable()==arr,"identity");
        Record(arr.Where((x,i)=>i%3==1&&x>11));
        Record(arr.SkipWhile(x=>x<12).TakeWhile(x=>x<16));
        Record(seq.SkipWhile((x,i)=>i<3).TakeWhile((x,i)=>i<4));
        Record(arr.TakeLast(3).Concat(arr.SkipLast(8)).Append(7).Prepend(-3));
        Record(Enumerable.Empty<int>().DefaultIfEmpty(12).Concat(Sequence(0).DefaultIfEmpty()));
        Record(arr.SelectMany(n=>Enumerable.Repeat(n,2)).Reverse().Take(7));
        Record(arr.SelectMany((n,i)=>new[]{n,i}).Take(5));
        Record(arr.SelectMany(n=>new[]{n,5},(x,y)=>x*y).Take(4));
        Record(arr.SelectMany((n,i)=>new[]{n,i},(x,y)=>x-y).Take(6));
        Record(new object[]{null,17,3,false,5L,"a",21}.OfType<int>());
        Record(((IEnumerable)new object[]{4,8,-6}).Cast<int>());
        Record(arr.Zip(Sequence(4),(v,i)=>v*i));
        Need(arr.Aggregate((x,y)=>x+y)==165&&arr.Aggregate(10,(x,y)=>x+y)==175,"aggregate");
        Need(arr.Aggregate(1,(x,y)=>x+y,x=>x*2)==332,"reduce");
        Need(arr.Contains(14)&&Sequence(7).SequenceEqual(Enumerable.Range(0,7)),"contains");
        Take(closed);Take(seen);
    }
    struct Cursor:IEnumerator<int>{
        LinqTrial owner;
        int i;
        public Cursor(LinqTrial owner){this=default;this.owner=owner;}
        int IEnumerator<int>.Current=>i*i;
        object IEnumerator.Current=>-i;
        bool IEnumerator.MoveNext(){owner.seen++;return ++i<=5;}
        void IDisposable.Dispose(){owner.closed++;}
        void IEnumerator.Reset(){i=0;}
    }
    sealed class Squares:IEnumerable<int>{
        readonly LinqTrial owner;
        public Squares(LinqTrial owner){this.owner=owner;}
        IEnumerator<int> IEnumerable<int>.GetEnumerator()=>new Cursor(owner);
        IEnumerator IEnumerable.GetEnumerator()=>new Cursor(owner);
    }
    IEnumerable<int> Failure(){
        try{yield return 8;throw new FormatException("cursor");}
        finally{closed++;}
    }
    void Consumers(){
        closed=seen=0;
        var stream=new Squares(this);
        var list=new List<int>(stream);
        Record(list);
        Need(list.Count==5&&list[4]==25&&seen==6&&closed==1,"struct enumerator");
        list.AddRange(Sequence(5).Select(i=>i*3));
        list.InsertRange(2,Sequence(4));
        Record(list);
        Need(closed==3&&seen==15,"ranges");
        Record(Sequence(10).Where(n=>n%3==0).ToList());
        Need(closed==4&&seen==25,"materialize");
        var set=new HashSet<int>(Sequence(4));
        Need(set.Count==4&&set.Contains(3)&&closed==5,"set from iterator");
        Need(string.Join(":",stream)=="1:4:9:16:25"&&closed==6,"join");
        bool fault=false;
        try{new List<int>(Failure());}catch(FormatException){fault=true;}
        Need(fault&&closed==7,"exception cleanup");
        fault=false;
        try{Sequence(4).Select(v=>v==2?throw new FormatException():v).ToArray();}
        catch(FormatException){fault=true;}
        Need(fault&&closed==8,"selector cleanup");
        var pairs=stream.Zip(Sequence(3),(a,b)=>a+b);
        Need(pairs.First()==1&&closed==10,"both sources");
        Take(seen);Take(closed);
        Record(Enumerable.Range(1,15).Skip(3).Take(4).Select(y=>y*y).ToList());
        Record(stream.Select(x=>-x).Where(x=>x%2!=0).Select(x=>x+10).ToArray());
        Record(Sequence(8).Concat(stream).Concat(new[]{-1,-2}).Reverse().ToArray());
        Record(Sequence(9).GroupBy(n=>n%3).SelectMany(g=>g.OrderByDescending(x=>x)).ToList());
        var projected=Enumerable.Range(0,7).Select(x=>x==0?0:x%3).Distinct().ToHashSet();
        Need(projected.Count==3&&projected.Contains(0),"projected hashset");
        var order=Sequence(19).OrderBy(i=>i%5).ThenByDescending(i=>i%4);
        Record(order.Skip(4).Take(7).ToArray());
        Record(order.Skip(3).Take(6).ToList());
        Record(Sequence(11).Where(x=>x>1).Where(x=>x<10).Select(x=>x+2).Select(x=>x*x).ToList());
        bool modified=false;
        try{foreach(var value in list.Where(x=>x<9)){list.Add(value);}}
        catch(InvalidOperationException){modified=true;}
        Need(modified,"collection versioning");
        Take(seen);Take(closed);
    }
    void Keys(){
        var a=new[]{-3,1,-1,2,-3,9,-2,4,1};var b=new[]{3,7,4,1,2};var cmp=new Magnitude();
        Record(a.Distinct());Record(a.Distinct(cmp));
        Record(a.Union(b));Record(a.Union(b,cmp));
        Record(a.Intersect(b));Record(a.Intersect(b,cmp));
        Record(a.Except(b));Record(a.Except(b,cmp));
        Need(a.Contains(3,cmp)&&new[]{2,-4}.SequenceEqual(new[]{-2,4},cmp),"comparer");
        Record(a.OrderBy(x=>x).ThenByDescending(x=>x));
        Record(a.OrderBy(x=>x,cmp).ThenBy(x=>x));
        Record(a.OrderByDescending(x=>x).ThenBy(x=>x,cmp));
        Record(a.OrderByDescending(x=>x,cmp).ThenByDescending(x=>x,cmp));
        Record(a.Join(b,x=>x,y=>y,(x,y)=>x+y));Record(a.Join(b,x=>x,y=>y,(x,y)=>x+y,cmp));
        Record(b.GroupJoin(a,x=>x,y=>y,(x,g)=>x+g.Count()));Record(b.GroupJoin(a,x=>x,y=>y,(x,g)=>x+g.Count(),cmp));
        Record(a.GroupBy(x=>x).Select(g=>g.Key*g.Count()));
        Record(a.GroupBy(x=>x,cmp).Select(g=>g.Sum()));
        Record(a.GroupBy(x=>x,x=>x+1).Select(g=>g.First()));
        Record(a.GroupBy(x=>x,x=>x+1,cmp).Select(g=>g.Sum()));
        Record(a.GroupBy(x=>x,(k,g)=>k*g.Sum()));
        Record(a.GroupBy(x=>x,(k,g)=>k*g.Sum(),cmp));
        Record(a.GroupBy(x=>x,x=>x+1,(k,g)=>k*g.Sum()));
        Record(a.GroupBy(x=>x,x=>x+1,(k,g)=>k*g.Sum(),cmp));
        var lk=a.ToLookup(x=>x,cmp);
        Need(lk.Count==5&&lk.Contains(2)&&!lk.Contains(8)&&!lk[8].Any(),"lookup");
        Record(lk[1]);Record(a.ToLookup(x=>x)[1]);Record(a.ToLookup(x=>x,x=>x-1)[1]);Record(a.ToLookup(x=>x,x=>x+2,cmp)[-3]);
        Need(b.ToDictionary(x=>x)[3]==3&&b.ToDictionary(x=>x,cmp)[-3]==3,"dictionary");
        Need(b.ToDictionary(x=>x,x=>x*2)[3]==6&&b.ToDictionary(x=>x,x=>x*2,cmp)[-3]==6,"map");
        Need(a.ToHashSet().Count==7&&a.ToHashSet(cmp).Count==5,"set");
        Need(a.ToList().Count==9,"list");
    }
    void Totals(){
        int[] values0={3, -1, 8, 2, 4};
        Take((float)(values0.Sum()));
        Take((float)(values0.Sum(x=>x)));
        Take((float)(values0.Average()));
        Take((float)(values0.Average(x=>x)));
        Take((float)(values0.Min()));
        Take((float)(values0.Min(x=>x)));
        Take((float)(values0.Max()));
        Take((float)(values0.Max(x=>x)));
        int?[] values0N={3, -1, null, 8, 2, 4};
        Take((float)(values0N.Sum()??0));
        Take((float)(values0N.Sum(x=>x)??0));
        Take((float)(values0N.Average()??0));
        Take((float)(values0N.Average(x=>x)??0));
        Take((float)(values0N.Min()??0));
        Take((float)(values0N.Min(x=>x)??0));
        Take((float)(values0N.Max()??0));
        Take((float)(values0N.Max(x=>x)??0));
        Need(new int?[]{null,null}.Average()==null,"nullable average");
        Need(new int?[]{null,null}.Sum()==0,"nullable sum");
        long[] values1={3, -1, 8, 2, 4};
        Take((float)(values1.Sum()));
        Take((float)(values1.Sum(x=>x)));
        Take((float)(values1.Average()));
        Take((float)(values1.Average(x=>x)));
        Take((float)(values1.Min()));
        Take((float)(values1.Min(x=>x)));
        Take((float)(values1.Max()));
        Take((float)(values1.Max(x=>x)));
        long?[] values1N={3, -1, null, 8, 2, 4};
        Take((float)(values1N.Sum()??0));
        Take((float)(values1N.Sum(x=>x)??0));
        Take((float)(values1N.Average()??0));
        Take((float)(values1N.Average(x=>x)??0));
        Take((float)(values1N.Min()??0));
        Take((float)(values1N.Min(x=>x)??0));
        Take((float)(values1N.Max()??0));
        Take((float)(values1N.Max(x=>x)??0));
        Need(new long?[]{null,null}.Average()==null,"nullable average");
        Need(new long?[]{null,null}.Sum()==0,"nullable sum");
        float[] values2={3, -1, 8, 2, 4};
        Take((float)(values2.Sum()));
        Take((float)(values2.Sum(x=>x)));
        Take((float)(values2.Average()));
        Take((float)(values2.Average(x=>x)));
        Take((float)(values2.Min()));
        Take((float)(values2.Min(x=>x)));
        Take((float)(values2.Max()));
        Take((float)(values2.Max(x=>x)));
        float?[] values2N={3, -1, null, 8, 2, 4};
        Take((float)(values2N.Sum()??0));
        Take((float)(values2N.Sum(x=>x)??0));
        Take((float)(values2N.Average()??0));
        Take((float)(values2N.Average(x=>x)??0));
        Take((float)(values2N.Min()??0));
        Take((float)(values2N.Min(x=>x)??0));
        Take((float)(values2N.Max()??0));
        Take((float)(values2N.Max(x=>x)??0));
        Need(new float?[]{null,null}.Average()==null,"nullable average");
        Need(new float?[]{null,null}.Sum()==0,"nullable sum");
        double[] values3={3, -1, 8, 2, 4};
        Take((float)(values3.Sum()));
        Take((float)(values3.Sum(x=>x)));
        Take((float)(values3.Average()));
        Take((float)(values3.Average(x=>x)));
        Take((float)(values3.Min()));
        Take((float)(values3.Min(x=>x)));
        Take((float)(values3.Max()));
        Take((float)(values3.Max(x=>x)));
        double?[] values3N={3, -1, null, 8, 2, 4};
        Take((float)(values3N.Sum()??0));
        Take((float)(values3N.Sum(x=>x)??0));
        Take((float)(values3N.Average()??0));
        Take((float)(values3N.Average(x=>x)??0));
        Take((float)(values3N.Min()??0));
        Take((float)(values3N.Min(x=>x)??0));
        Take((float)(values3N.Max()??0));
        Take((float)(values3N.Max(x=>x)??0));
        Need(new double?[]{null,null}.Average()==null,"nullable average");
        Need(new double?[]{null,null}.Sum()==0,"nullable sum");
        decimal[] values4={3, -1, 8, 2, 4};
        Take((float)(values4.Sum()));
        Take((float)(values4.Sum(x=>x)));
        Take((float)(values4.Average()));
        Take((float)(values4.Average(x=>x)));
        Take((float)(values4.Min()));
        Take((float)(values4.Min(x=>x)));
        Take((float)(values4.Max()));
        Take((float)(values4.Max(x=>x)));
        decimal?[] values4N={3, -1, null, 8, 2, 4};
        Take((float)(values4N.Sum()??0));
        Take((float)(values4N.Sum(x=>x)??0));
        Take((float)(values4N.Average()??0));
        Take((float)(values4N.Average(x=>x)??0));
        Take((float)(values4N.Min()??0));
        Take((float)(values4N.Min(x=>x)??0));
        Take((float)(values4N.Max()??0));
        Take((float)(values4N.Max(x=>x)??0));
        Need(new decimal?[]{null,null}.Average()==null,"nullable average");
        Need(new decimal?[]{null,null}.Sum()==0,"nullable sum");
        string[] data={"d","c","a","z"};
        Need(data.Min()=="a"&&data.Max()=="z"&&data.Min(x=>x)=="a"&&data.Max(x=>x)=="z","generic");
        bool overflow=false;
        try{new[]{int.MaxValue,1}.Sum();}catch(OverflowException){overflow=true;}
        Need(overflow,"overflow");
    }
    IEnumerator Start(){
        try{Flow();}catch(Exception e){failure="flow "+e.GetType().Name+" "+e.Message;yield break;}
        yield return null;
        try{Consumers();}catch(Exception e){failure="consumers "+e.GetType().Name+" "+e.Message;yield break;}
        yield return null;
        try{Keys();}catch(Exception e){failure="keys "+e.GetType().Name+" "+e.Message;yield break;}
        yield return null;
        try{Totals();complete=true;}catch(Exception e){failure="totals "+e.GetType().Name+" "+e.Message;}
    }
}
