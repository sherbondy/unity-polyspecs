using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

public sealed class OrderingTrial : MonoBehaviour
{
    struct Rank : IComparable<Rank>, IEquatable<Rank>
    {
        public int key,stamp;
        public int CompareTo(Rank other)=>key.CompareTo(other.key);
        public bool Equals(Rank other)=>key==other.key;
    }
    sealed class ByRemainder : IComparer<int>, IComparer
    {
        public int Compare(int x,int y)=>(x%7).CompareTo(y%7);
        public int Compare(object x,object y)=>Compare((int)x,(int)y);
    }
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];

    void Record(int value){samples[count++]=value;}
    void Check(bool ok){
        if(!ok)throw new Exception("Incorrect result for array check "+checks);
        checks++;
    }
    void Order()
    {
        foreach(var n in new[]{0,1,2,3,15,16,17,31,80,127}){
            var values=new Rank[n];
            var indices=new int[n];
            for(int i=0;i<n;i++){
                values[i]=new Rank{key=(i*11+3)%8,stamp=i};
                indices[i]=i;
            }
            Array.Sort(values,indices);
            for(int i=0;i<n;i++){
                Check((i==0||values[i-1].key<=values[i].key)&&indices[i]==values[i].stamp);
                Record(indices[i]);
            }
            if(n>16){
                int index=Array.BinarySearch(values,new Rank{key=4});
                Check(index>=0&&values[index].key==4);
                Record(index);
                Record(Array.IndexOf(values,new Rank{key=4,stamp=-7}));
                Record(Array.LastIndexOf(values,new Rank{key=4,stamp=-7}));
                Array.Sort(values,(a,b)=>b.CompareTo(a));
                Record(values[0].stamp);
            }
        }
        var ids=new[]{99,15,14,2,3,7,35,27,4,9,-5};
        var tags=Array.ConvertAll(ids,x=>x*3);
        var order=new ByRemainder();
        Array.Sort(ids,tags,1,9,order);
        for(int i=0;i<ids.Length;i++){
            Check(tags[i]==ids[i]*3);
            Record(ids[i]);
        }
        Record(Array.BinarySearch(ids,1,9,24,order));
        Record(Array.BinarySearch(ids,1,9,5,order));
        Array.Reverse(ids,2,7);
        var list=new List<int>(ids);
        list.Sort(order);
        foreach(var value in list)Record(value);
        Array keys=ids,items=tags;
        Array.Sort(keys,items,1,9,order);
        Record(Array.BinarySearch(keys,1,9,4,order));
        Record(Array.IndexOf(keys,7));
        Record(Array.LastIndexOf(keys,27));
        for(int i=0;i<keys.Length;i++){Record((int)keys.GetValue(i));Record((int)items.GetValue(i));}
        var words=new[]{"orange",null,"PEAR","pear","Zebra","apple"};
        Array.Sort(words,StringComparer.OrdinalIgnoreCase);
        Check(words[0]==null&&words[1]=="apple"&&words[5]=="Zebra");
        var fractions=new[]{2f,1f,float.NaN,-4f};
        Array.Sort(fractions);
        Check(Array.IndexOf(fractions,float.NaN)==0&&fractions[1]==-4f);
    }
    void Sequences()
    {
        var a=new int[15];
        Array.Fill(a,-4);
        Array.Fill(a,7,2,8);
        Array.Reverse(a);
        Check(Array.Exists(a,v=>v>1)&&!Array.TrueForAll(a,v=>v<1));
        Record(Array.Find(a,x=>x>0));
        Record(Array.FindLast(a,x=>x>10));
        Record(Array.FindIndex(a,3,4,x=>x>0));
        Record(Array.FindLastIndex(a,7,5,x=>x<0));
        Record(Array.FindLastIndex(a,x=>x>0));
        Record(Array.FindIndex(a,14,x=>x>0));
        var b=Array.FindAll(a,x=>x>=0);
        Check(b.Length==8&&Array.TrueForAll(b,x=>x==7));
        int sum=0;
        Array.ForEach(a,x=>sum+=x);
        Record(sum);
        int[] copy=null;
        Array.Resize(ref copy,20);
        a.CopyTo(copy,1L);
        Array.ConstrainedCopy(copy,1,copy,3,15);
        Array.Clear(copy,4,3);
        Array.Resize(ref copy,18);
        Check(copy[0]==0&&copy[4]==0);
        foreach(int x in copy)Record(x);
        Check(Array.FindLastIndex(Array.Empty<int>(),x=>true)==-1);
    }
    void Shapes()
    {
        Array custom=Array.CreateInstance(typeof(int),new[]{3,4},new[]{-2,7});
        for(int i=-2;i<=0;i++)for(int j=7;j<11;j++)custom.SetValue(10*i+j,(long)i,j);
        Check(custom.Rank==2&&custom.GetLength(0)==3&&custom.GetLongLength(1)==4);
        Check(custom.GetLowerBound(0)==-2&&custom.GetUpperBound(1)==10);
        Check(custom.IsFixedSize&&!custom.IsReadOnly&&!custom.IsSynchronized&&ReferenceEquals(custom.SyncRoot,custom));
        Check(custom.GetType().IsArray&&custom.GetType().GetElementType()==typeof(int));
        var clone=(Array)custom.Clone();
        Array.Clear(clone,0,4);
        for(int i=-2;i<=0;i++)for(int j=7;j<11;j++){
            Record((int)custom.GetValue(i,j));
            Record((int)clone.GetValue(new long[]{i,j}));
        }
        var offset=Array.CreateInstance(typeof(int),new int[]{8},new int[]{5});
        for(int i=5;i<=12;i++)offset.SetValue((15-i)*2,i);
        Array.Sort(offset);
        // Mono validates index + count against Length for BinarySearch,
        // even for arrays with a nonzero lower bound.
        try{Array.BinarySearch(offset,12);Check(false);}catch(ArgumentException){checks++;}
        Record(Array.BinarySearch(offset,5,3,8));
        Record(Array.IndexOf(offset,14));
        Record(Array.LastIndexOf(offset,8));
        Array.Reverse(offset,6,5);
        for(int i=5;i<=12;i++)Record((int)offset.GetValue(i));
        var seq=(Vector3[])Array.CreateInstance(typeof(Vector3),3);
        seq[1]=Vector3.up;
        Check(seq.Length==3&&seq[0]==Vector3.zero&&seq[1]==Vector3.up);
        try{Array.Sort((int[])null);Check(false);}catch(ArgumentNullException){checks++;}
        try{Array.Fill(new[]{3},42,0,2);Check(false);}catch(ArgumentOutOfRangeException){checks++;}
        try{Array.BinarySearch(new[]{4,9},1,3,4);Check(false);}catch(ArgumentException){checks++;}
        try{Array.Sort(new[]{4,9},(a,b)=>throw new ArithmeticException());Check(false);}
        catch(InvalidOperationException e){Check(e.InnerException is ArithmeticException);}
    }
    void Start()
    {
        try{Order();Sequences();Shapes();complete=true;}
        catch(Exception e){failure=e.Message;}
    }
}
