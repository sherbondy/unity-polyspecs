using System;
using System.Buffers;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using Cysharp.Threading.Tasks;

// Managed storage stays shared across synchronous slices, boxed collection
// interfaces, and asynchronous calls into a separately compiled assembly.
public sealed class BuffersTrial : PackageTrial
{
    sealed class Descending:IComparer<int>
    {
        int IComparer<int>.Compare(int a,int b)=>b.CompareTo(a);
    }
    readonly struct Probe:IComparable<int>
    {
        readonly int n;
        public Probe(int n){this.n=n;}
        int IComparable<int>.CompareTo(int value)=>n.CompareTo(value);
    }

    void Measure(int actual,int wanted,string label)
    {
        Record(actual);
        Check(actual==wanted,label);
    }

    void Types()
    {
        Type open=typeof(Dictionary<,>),closed=typeof(Dictionary<string,int?>);
        Check(open.IsGenericTypeDefinition&&closed.IsGenericType&&!closed.ContainsGenericParameters,"generic traits");
        Check(open==closed.GetGenericTypeDefinition(),"open type token");
        var arguments=closed.GetGenericArguments();
        Measure(arguments.Length,2,"generic argument count");
        Check(arguments[0]==typeof(string)&&Nullable.GetUnderlyingType(arguments[1])==typeof(int),"nullable argument");
        Check(open.MakeGenericType(arguments)==closed,"retained generic closure");
        arguments[0]=typeof(object);
        Check(closed.GenericTypeArguments[0]==typeof(string),"argument array isolation");
        var param=open.GetGenericArguments()[1];
        Check(param.IsGenericParameter&&param.GenericParameterPosition==1,"generic parameters");
        Check(typeof(ConsoleColor).IsEnum&&typeof(ConsoleColor).GetEnumUnderlyingType()==typeof(int),"enum");
        Check(typeof(int).IsPrimitive&&typeof(int).IsValueType&&!typeof(decimal).IsPrimitive,"primitive types");
        Check(typeof(int[,]).IsArray&&typeof(int[,]).GetElementType()==typeof(int),"element type");
        Measure(typeof(int[,]).GetArrayRank(),2,"rank");
        Measure((int)Type.GetTypeCode(typeof(byte)),(int)TypeCode.Byte,"type code");
        var t=typeof(Descending);
        Check(t.BaseType==typeof(object)&&t.IsSubclassOf(typeof(object)),"base class");
        Check(t.GetInterface("IComparer`1")==typeof(IComparer<int>),"interface name");
        Check(t.GetInterfaces().Length==1&&typeof(IComparer<int>).IsAssignableFrom(t),"assignability");
        Check(typeof(IComparer<int>).IsInstanceOfType(new Descending()),"interface instance");
        Check(typeof(ArraySegment<int>).Name=="ArraySegment`1"&&typeof(ArraySegment<int>).Namespace=="System","type name");
        try{typeof(string).GetGenericTypeDefinition();Check(false,"non-generic type");}
        catch(InvalidOperationException){Check(true,"expected rejection");}
    }

    void Segments()
    {
        var data=new[]{5,10,15,20,25,30,35};
        ArraySegment<int> all=data;
        var seg=all.Slice(1,4);
        Measure(seg.Count,4,"count");
        Measure(seg.Offset,1,"offset");
        Check(seg.Array==data&&seg==new ArraySegment<int>(data,1,4),"alias equality");
        Check(seg!=all&&seg.Equals((object)all.Slice(1,4)),"boxing and inequality");
        Check(default(ArraySegment<int>)!=ArraySegment<int>.Empty,"empty storage");
        Check(seg.GetHashCode()==all.Slice(1,4).GetHashCode(),"equal hash codes");
        var cursor=seg.GetEnumerator();
        int errors=0;
        try{_ = cursor.Current;}catch(InvalidOperationException){++errors;}
        try{_ = seg[4];}catch(ArgumentOutOfRangeException){++errors;}
        try{_ = default(ArraySegment<int>).Slice(0);}catch(InvalidOperationException){++errors;}
        try{_ = new ArraySegment<int>(data,4,7);}catch(ArgumentException){++errors;}
        try{_ = new ArraySegment<int>(null);}catch(ArgumentNullException){++errors;}
        try{seg.CopyTo(new int[2]);}catch(ArgumentException){++errors;}
        Measure(errors,6,"segment guard");
        int total=0;
        foreach(var value in seg)total+=value;
        Measure(total,70,"iterated storage");
        IList<int> list=seg;
        list[1]=14;
        Check(list.IsReadOnly&&list.Count==4&&list.Contains(14),"boxed collection");
        Measure(list.IndexOf(14),1,"relative index");
        Check(list[1]==14&&data[2]==14,"boxed write");
        int locked=0;
        try{list.Add(12);}catch(NotSupportedException){++locked;}
        try{list.Clear();}catch(NotSupportedException){++locked;}
        Measure(locked,2,"fixed range");
        total=0;
        foreach(int v in list)total+=v;
        Measure(total,69,"interface enumeration");
        Measure(seg.Sum(),69,"LINQ bounds");
        var dst=new int[6];
        seg.CopyTo(dst,2);
        Measure(dst[5],25,"copy to array");
        seg.CopyTo(all.Slice(3));
        Measure(data[6],25,"overlap forward");
        Measure(data[5],20,"overlap preserving unread values");
        all.Slice(3).CopyTo(seg);
        Measure(data[2],14,"overlap backward");
        seg[2]=22;
        Measure(seg.ToArray()[2],22,"index setter");
        var clone=data[1..^2];
        Measure(clone.Length,4,"subarray");
        clone[0]=0;
        Measure(data[1],10,"subarray isolated");
        var r=new Range(1,^2);
        var size=r.GetOffsetAndLength(12);
        Check(size.Offset==1&&size.Length==9,"range tuple");
        Check(r.ToString()=="1..^2"&&r.End.GetOffset(5)==3&&r.End.IsFromEnd,"range format");
        Check(Range.All.End.Equals(Index.End)&&Index.Start.Equals(new Index(0)),"boundaries");
    }

    void Views()
    {
        var data=new[]{10,20,30,40,50,60,70};
        var seg=new ArraySegment<int>(data,1,5);
        Memory<int> mid=seg.AsMemory(1,3);
        ReadOnlyMemory<int> ro=mid;
        Check(mid.Span.Length==3&&ro.Equals((object)mid),"read only memory");
        Check(MemoryMarshal.TryGetArray(ro,out var storage)&&storage.Array==data,"exposed array");
        Measure(storage.Offset,2,"nested view offset");
        Measure(storage.Count,3,"nested view count");
        var s=mid.Span;
        s[0]=31;
        Measure(ro.Span[0],31,"live memory");
        Check(s.Overlaps(seg.AsSpan(3),out int shift)&&shift==2,"forward overlap");
        Check(s.Overlaps(data.AsSpan(1,2),out shift)&&shift==-1,"backward overlap");
        Check(!s.Overlaps(new int[4],out shift)&&shift==0,"distinct storage");
        Check(!mid.TryCopyTo(data.AsMemory(6)),"short copy");
        ro.CopyTo(data.AsMemory(0,3));
        Measure(data[2],50,"overlapping readonly copy");
        var target=new int[5];
        mid.CopyTo(target.AsMemory(2));
        Measure(target[2],50,"copy through memory");
        s.Fill(7);
        seg.AsSpan(^2)[1]=8;
        Measure(data[5],8,"segment index");
        seg.AsSpan(1..^2).Clear();
        Measure(data[2],0,"segment range");
        Measure(data[4],7,"untouched boundary");
        MemoryMarshal.GetReference(s)=16;
        Measure(data[2],16,"reference write");
        Check(s.ToString()=="System.Span<Int32>[3]"&&ro.ToString()=="System.ReadOnlyMemory<Int32>[3]","memory format");
        var count=0;
        try{_ = s[-1];}catch(IndexOutOfRangeException){++count;}
        try{_ = mid.Slice(2,2);}catch(ArgumentOutOfRangeException){++count;}
        Measure(count,2,"slicing exceptions");
        var values=new[]{2,4,6,8,10}.AsSpan();
        Measure(values.BinarySearch(6),2,"search");
        Measure(values.BinarySearch(new Probe(5)),-3,"search custom");
        Measure(values.IndexOfAny(0,8,10),3,"match any");
        Measure(values.LastIndexOfAny(new[]{6,8}),3,"last match");
        Measure(values.IndexOf(new[]{4,6}),1,"subsequence");
        Measure(values.LastIndexOf(new[]{2,4}),0,"first only");
        Check(values.StartsWith(new[]{2,4})&&values.EndsWith(new[]{10}),"prefix and suffix");
        Check(values.SequenceCompareTo(new[]{2,4,8})<0,"sequence order");
        values.Reverse();
        Check(values.SequenceEqual(new[]{10,8,6,4,2}),"reverse");
        Measure(values.BinarySearch(8,new Descending()),1,"custom comparer");
    }

    void Characters()
    {
        const string banner="  Fire FLY  ";
        var title=banner.AsMemory(2..^2);
        Check(MemoryMarshal.TryGetString(title,out var original,out int from,out int length)&&original==banner,"source string");
        Measure(from,2,"string start");Measure(length,8,"string length");
        Check(!MemoryMarshal.TryGetArray(title,out var _),"string storage");
        ReadOnlySpan<char> letters=banner;
        var clean=letters.Trim();
        Check(clean.SequenceEqual(title.Span)&&clean.ToString()=="Fire FLY","trim");
        Check(letters.Slice(0,2).IsWhiteSpace()&&!letters.IsWhiteSpace(),"space test");
        Check(clean.TrimStart('F').TrimEnd("LY".AsSpan()).ToString()=="ire F","custom trim");
        Check(clean.Contains("fire".AsSpan(),StringComparison.OrdinalIgnoreCase),"contains");
        Measure(clean.IndexOf("fly".AsSpan(),StringComparison.OrdinalIgnoreCase),5,"index");
        var dest=new char[12];
        Measure(clean.ToLowerInvariant(dest.AsSpan(2)),8,"character count");
        Check(new string(dest.AsSpan(2,8))=="fire fly","lowercase");
        Measure(clean.ToUpperInvariant(dest.AsSpan(5)),-1,"no partial expansion");
        var sb=new StringBuilder("!");
        sb.Insert(0,clean);sb.Append(clean.Slice(5));sb.CopyTo(0,dest.AsSpan(),12);
        Check(new string(dest)=="Fire FLY!FLY","builder");
        string tag=string.Create(4,65,(text,n)=>{
            for(int i=0;i<text.Length;++i)text[i]=(char)(n+i);
        });
        Check(tag=="ABCD","delegate span");
    }

    async UniTask<int> Change(Memory<int> work,int factor)
    {
        await UniTask.NextFrame();
        return Multiply(work.Span,factor);
    }

    int Multiply(Span<int> work,int factor)
    {
        int total=0;
        for(int i=0;i<work.Length;i++){work[i]*=factor;total+=work[i];Record(work[i]);}
        return total;
    }

    async void Start()
    {
        try{
            Segments();Views();Characters();Types();
            var pool=ArrayPool<int>.Shared;
            var scratch=pool.Rent(12);
            Check(scratch.Length>=12,"pool capacity");
            try{
                for(int i=0;i<12;++i)scratch[i]=i+1;
                var tasks=new[]{UniTask.FromResult(-1),Change(scratch.AsMemory(2,4),3),
                    Change(scratch.AsMemory(6,4),5),UniTask.FromResult(-2)};
                var result=await UniTask.WhenAll(new ArraySegment<UniTask<int>>(tasks,1,2));
                Measure(result.Length,2,"segment fan-in");
                Measure(result[0],54,"first completion");
                Measure(result[1],170,"second completion");
                Measure(scratch[1],2,"left boundary");Measure(scratch[10],11,"right boundary");
                Measure(scratch[9],50,"asynchronous write");
            }finally{pool.Return(scratch,true);}
            var local=ArrayPool<int>.Create(64,2);
            var owned=local.Rent(31);
            Check(owned.Length>=31&&local.Rent(0).Length==0,"owned pool");
            local.Return(owned);
            Finish();
        }catch(Exception e){failure=e.GetType().Name+" "+e.Message;complete=true;}
    }
}
