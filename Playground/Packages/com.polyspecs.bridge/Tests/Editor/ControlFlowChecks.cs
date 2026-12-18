using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class ControlFlowChecks
    {
        static int ListResults(int seed,int size)
        {
            var input=new[]{seed,size,-1,seed};
            var a=new List<int>(input);
            object[] views={a,a.GetRange(1,2),a.ConvertAll(v=>v+size),a.FindAll(v=>v!=0),input.ToList(),a.ToArray()};
            int hash=0;
            foreach(object item in views){
                if(item is int[])hash+=3;
                if(item is string[])hash+=7;
                if(item is Array)hash+=13;
                if(item is List<string>)hash+=31;
                if(item is IList<int>)hash+=43;
                if(item is IReadOnlyList<int>)hash+=71;
                if(item is List<int> list)hash+=97*list.Count;
                hash=unchecked(hash*23);
            }
            return hash;
        }
        static int ListIdentity(int seed,int count)
        {
            var values=new List<Vector3Int>();
            object alias=values;
            int result=alias is List<Vector3Int>?8:0;
            if(alias is Vector3Int[]||alias is List<Vector2Int>)result+=100;
            Vector3Int current=new Vector3Int(seed,-seed,count);
            values.Add(current);
            current.x++;
            var snapshot=values[0];
            values[0]=current;
            snapshot.z=seed;
            result+=snapshot.x+values[0].x+values[0].z;
            try{
                var missing=values[count];
                result+=missing.x+200;
            }catch(ArgumentOutOfRangeException){result^=1023;}
            try{values[-1]=current;}
            catch(ArgumentOutOfRangeException){result+=32;}
            return result;
        }

        static int Buckets(int seed,int size)
        {
            var map=new Dictionary<int,int>(size/3);
            var set=new HashSet<int>(size/3);
            int result=map.EnsureCapacity(size/2)^set.EnsureCapacity(size/2);
            int k=0;
            for(;k<size;k++){
                map[k]=k^seed;
                set.Add(k);
                result=unchecked(result*23+map.EnsureCapacity(0)*3+set.EnsureCapacity(0));
            }
            for(int i=size-1;i>=0;i--){
                if(((i^seed)&3)!=1){map.Remove(i);set.Remove(i);}
            }
            foreach(int key in new[]{103,101,109}){map.Add(key,seed-key);set.Add(key);}
            if((seed&1)==0){
                map.TrimExcess();
                set.TrimExcess();
            }else map.TrimExcess(map.Count+3);
            map[123]=seed;
            set.Add(123);
            foreach(var pair in map)result=unchecked(result*31+pair.Key^pair.Value);
            foreach(int n in set)result=unchecked(result*31+n);
            var values=new int[set.Count+4];
            set.CopyTo(values,2,set.Count-1);
            foreach(int n in values)result=unchecked(result*31+n);
            return unchecked(result*31+map.EnsureCapacity(0)*3+set.EnsureCapacity(0));
        }
        static int PairCollection(int seed,int count)
        {
            var map=new Dictionary<int,int>();
            ICollection<KeyValuePair<int,int>> pairs=map;
            int result=0;
            for(int i=0;i<count;i++){
                var value=new KeyValuePair<int,int>(i,i^seed);
                pairs.Add(value);
                var other=new KeyValuePair<int,int>(i,~(i^seed));
                if(pairs.Remove(other)||pairs.Contains(other))result+=999;
                if(pairs.Contains(value))result++;
                if((i&1)!=0&&pairs.Remove(value))result+=3;
            }
            var keys=map.Keys;
            if(ReferenceEquals(keys,map.Keys))result+=43;
            var values=map.Values;
            if(ReferenceEquals(values,map.Values))result+=67;
            foreach(int key in keys)result=unchecked(result*17+key);
            foreach(int n in values)result=unchecked(result*17+n);
            return result;
        }
        static int SetOperations(int seed,int size)
        {
            // Slot order is observed via enumeration and future insertions.
            int hash=seed;
            for(int mode=0;mode<4;mode++){
                var set=new HashSet<int>();
                for(int i=0;i<size;i++)set.Add(i);
                if((seed&1)==0)for(int i=1;i<size;i+=3)set.Remove(i);
                var data=new[]{4,0,2,4,6,2,9,7,6,seed&31,size,~seed};
                IEnumerable<int> other=(seed&6)==0?set:(seed&2)!=0?new HashSet<int>(data):(IEnumerable<int>)data;
                var before=set.GetEnumerator();
                if(set.Overlaps(other))hash^=3;
                if(set.IsSubsetOf(other))hash^=5;
                if(set.IsSupersetOf(other))hash^=11;
                if(set.IsProperSubsetOf(other))hash^=23;
                if(set.IsProperSupersetOf(other))hash^=53;
                if(set.SetEquals(other))hash^=101;
                if(mode==0)set.ExceptWith(other);
                if(mode==1)set.IntersectWith(other);
                if(mode==2)set.SymmetricExceptWith(other);
                if(mode==3)set.UnionWith(other);
                try{if(before.MoveNext())hash^=149;}
                catch(InvalidOperationException){hash^=223;}
                for(int i=100;i<104;i++)set.Add(i);
                foreach(int n in set)hash=unchecked(hash*37+n);
                hash^=set.EnsureCapacity(0);
            }
            return hash;
        }
        static int SetEquality(int seed,int count)
        {
            var first=new HashSet<int>{seed,count};
            var second=new HashSet<int>{count,seed};
            var comparer=HashSet<int>.CreateSetComparer();
            var compound=new Dictionary<HashSet<int>,int>(comparer){{first,43}};
            int result=comparer.Equals(first,second)?8:2;
            if(compound.TryGetValue(second,out int value))result+=value;
            result^=comparer.GetHashCode(second);
            second.Add(~seed);
            if(comparer.Equals(first,second))result+=16;
            return result^comparer.GetHashCode(second)^comparer.GetHashCode(null);
        }
        static int Copies(int seed,int count)
        {
            var original=new HashSet<int>(40);
            for(int i=0;i<count;i++)original.Add(i^seed);
            if(count>2){original.Remove(1^seed);original.Remove(2^seed);}
            var clone=new HashSet<int>(original);
            clone.Add(199^seed);
            var fromArray=new HashSet<int>(new int[count]);
            var copy=new HashSet<int>(original.ToArray());
            int result=clone.EnsureCapacity(0)+fromArray.EnsureCapacity(0)*17+copy.EnsureCapacity(0)*43;
            foreach(int i in clone)result=unchecked(result*31+i);
            return result;
        }

        static int ListRanges(int seed,int size)
        {
            var q=new Queue<int>();
            for(int i=0;i<size;i++)q.Enqueue(i^seed);
            var a=new List<int>(q);
            int r=a.Capacity;
            var it=a.GetEnumerator();
            a.RemoveRange(size,0);
            if(it.MoveNext())r^=it.Current;
            a.InsertRange(size/2,q);
            r=unchecked(r*31+a.Capacity);
            a.RemoveRange(size/2,size/2);
            var selection=a.GetRange(0,a.Count);
            selection.Reverse(0,selection.Count);
            foreach(var x in selection)r=unchecked(r*31+x);
            try{a.RemoveAt(a.Count);}
            catch(ArgumentOutOfRangeException){r^=11;}
            try{a.GetRange(a.Count,1);}
            catch(ArgumentOutOfRangeException){r^=256;}
            catch(ArgumentException){r^=32;}
            try{a.Capacity=-1;}
            catch(ArgumentOutOfRangeException){r^=64;}
            try{a.AddRange(null);}
            catch(ArgumentNullException){r^=128;}
            return r;
        }

        static int Positive(int value){return value&127;}
        static bool Odd(int value){return (value&1)!=0;}
        static int Predicates(int seed,int size)
        {
            var a=new List<int>();
            for(int i=0;i<size;i++)a.Add(i^seed);
            int r=a.FindIndex(0,a.Count,Odd);
            r+=a.FindLastIndex(a.Count-1,a.Count,Odd)*13;
            r^=a.FindAll(Odd).Capacity*5;
            var b=a.ConvertAll(Positive);
            r+=b.Capacity*19;
            if(b.Exists(Odd))r+=13;
            if(b.TrueForAll(Odd))r+=49;
            r^=b.RemoveAll(Odd);
            foreach(int i in b)r=unchecked(r*31+i);
            try{a.Find(null);}
            catch(ArgumentNullException){r+=43;}
            try{a.FindLastIndex(size,0,Odd);}
            catch(ArgumentOutOfRangeException){r+=47;}
            try{a.Sort((Comparison<int>)null);}
            catch(ArgumentNullException){r+=58;}
            return r;
        }

        static int MoveDuringSearch(int seed,int count)
        {
            var list=new List<int>{seed,count};
            int r=list.Exists(i=>{list.Add(i);return true;})?13:0;
            try{list.ForEach(i=>list.Add(i));}
            catch(InvalidOperationException){r+=7;}
            bool changed=false;
            int match=list.Find(i=>{
                if(!changed){list.Add(~seed);changed=true;}
                return i==~seed;
            });
            return r+match+list.Count*23;
        }

        static int Links(int seed,int size)
        {
            var list=new LinkedList<int>();
            var a=list.AddFirst(seed);
            var b=list.AddLast(~seed);
            var mid=new LinkedListNode<int>(size);
            list.AddBefore(b,mid);
            var other=list.AddAfter(a,size+seed);
            int result=(mid.Previous==other&&a.List==list&&a.Previous==null&&b.Next==null)?19:37;
            list.Remove(other);
            if(other.List==null&&other.Next==null&&other.Previous==null)result+=37;
            list.AddFirst(other);
            a.Value=size;
            if(list.Find(size)==a||list.Find(size)==other)result^=13;
            if(list.FindLast(size)!=null)result+=23;
            for(int i=0;i<size;i++){
                var n=list.AddBefore(b,i+seed);
                if((i&1)!=0)list.Remove(n);
                else list.AddAfter(n,~i);
            }
            var buffer=new int[list.Count+2];
            list.CopyTo(buffer,1);
            for(int i=0;i<buffer.Length;i++)result=unchecked(result*13+buffer[i]);
            foreach(var x in list)result=unchecked(result*17+x);
            for(var n=list.Last;n!=null;n=n.Previous)result=unchecked(result*31+n.Value);
            var cursor=list.GetEnumerator();
            list.RemoveFirst();
            try{cursor.MoveNext();}
            catch(InvalidOperationException){result^=57;}
            list.RemoveLast();
            try{list.AddFirst(a);}
            catch(InvalidOperationException){result^=47;}
            if(list.Contains(size))result+=31;
            list.Remove(size);
            list.Clear();
            if(a.List!=null||mid.List!=null||list.First!=null||list.Last!=null)result++;
            try{list.RemoveFirst();}
            catch(InvalidOperationException){result+=72;}
            return result;
        }

        static int Paths(int seed,int count)
        {
            int total=seed;
            for(int y=0;y<count;y++){
                if((y&3)==1)continue;
                for(int x=0;x<=y;x++){
                    if(((x+seed)&15)==2)break;
                    if(x==y/2)continue;
                    total=unchecked(total*17+y-x);
                    if((total&255)==15)return total;
                }
                if((total&31)==20)break;
                total^=seed;
            }
            return total;
        }
        static int Cycles(int seed,int count)
        {
            int value=0;
            while(count>0){
                int i=count--;
                do{
                    if((i&3)==1)continue;
                    value=unchecked((value<<1)+seed+i);
                    if((value&15)==3)goto Found;
                }while(--i>0);
                value^=count;
            }
            Found:return value+count;
        }
        static int MultipleEntries(int seed,int count)
        {
            int v=0;
            if((seed&1)!=0)goto B;
            A:
            if(count--<=0)return v;
            v^=count;
            B:
            if(count--<=0)return v;
            v=unchecked(v+seed+3);
            if((v&3)!=0)goto A;
            goto B;
        }
        static int Switches(int seed,int count)
        {
            int total=0;
            for(int i=0;i<count;i++){
                switch((i+seed)&7){
                    case 0:total+=i;break;
                    case 1:total-=2*i;break;
                    case 2:total^=3*i;break;
                    case 3:total*=2;break;
                    case 4:total^=~i;break;
                    default:total+=3;break;
                }
            }
            return total;
        }
        static int Address(int seed,int count)
        {
            int left=seed,right=count,answer=0;
            for(int i=0;i<count;i++){
                ref int value=ref ((i&1)==0?ref left:ref right);
                value=unchecked(31*value+i);
                answer=unchecked(answer+right-left);
            }
            return answer;
        }
        static int Lists(int seed,int count)
        {
            var outer=new List<int>();
            for(int n=0;n<count;n++)outer.Add(n^seed);
            int hash=0;
            foreach(int lhs in outer){
                if((lhs&1)!=0)continue;
                foreach(int rhs in outer){
                    if(((lhs^rhs)&7)==3)break;
                    hash=unchecked(hash*13+lhs-rhs);
                    if(((lhs^rhs)&15)==14)goto End;
                }
            }
            End:return hash;
        }
        static int Handles(int seed,int count)
        {
            var queue=new Queue<Vector3Int>();
            var stack=new Stack<Vector3Int>();
            int result=seed;
            for(int n=0;n<count;n++){
                var v=new Vector3Int(n,seed^n,n-count);
                queue.Enqueue(v);stack.Push(v);
                v.y=-8;
                if(n%3==2)result=unchecked(result+queue.Dequeue().y-stack.Pop().z);
            }
            queue.TrimExcess();stack.TrimExcess();
            foreach(var point in queue)result^=point.y;
            foreach(var point in stack)result+=point.x;
            while(queue.TryDequeue(out var a)&&stack.TryPop(out var b)){
                result=unchecked(result*37+a.y+b.z);
            }
            return result^queue.Count^stack.Count;
        }
        static int Ends(int seed,int count)
        {
            // Grow through each small capacity, then observe whether a
            // trim actually resizes the backing store via existing cursors.
            var queue=new Queue<int>(count);
            var stack=new Stack<int>(count);
            for(int i=0;i<=count;i++){queue.Enqueue(seed+i);stack.Push(seed-i);}
            int result=0;
            var q=queue.GetEnumerator();
            var s=stack.GetEnumerator();
            queue.TrimExcess();
            stack.TrimExcess();
            try{if(q.MoveNext())result^=q.Current;}
            catch(InvalidOperationException){result^=0x10000000;}
            try{if(s.MoveNext())result^=s.Current;}
            catch(InvalidOperationException){result^=0x08000000;}
            for(int i=0;i<172;i++){
                if(queue.TryPeek(out int p))result=unchecked(5*result+p);
                queue.Enqueue(queue.Dequeue()^i);
            }
            var mirror=new Stack<int>(queue);
            foreach(int n in mirror)result=unchecked(11*result+n);
            queue.Clear();
            if(!queue.TryPeek(out var missing))result^=missing;
            return result;
        }
        static int Mutations(int seed,int count)
        {
            var list=new List<int>();
            int value=0;
            for(int i=0;i<count;i++)list.Add(seed^i);
            try{
                foreach(int n in list){
                    if((n&3)==2)list.Add(10);
                    value+=n;
                }
            }catch(InvalidOperationException){value^=11;}
            finally{value=unchecked(value*7+list.Count);}
            return value;
        }
        static int Filtered(int seed,int count)
        {
            int value=seed;
            for(int i=0;i<count;i++){
                try{
                    try{value+=19/((i&3)-1);}
                    catch(DivideByZeroException) when ((i&4)==0){value-=7;}
                    finally{value^=i;}
                }catch(DivideByZeroException){value+=13;}
            }
            return value;
        }
        static int Addresses(int seed,int count)
        {
            var table=new Dictionary<Vector3Int,int>();
            var cells=new HashSet<Vector2Int>();
            for(int n=0;n<count;n++){
                var p=new Vector3Int(n*16,seed-n,~n);
                table.Add(p,n);
                cells.Add((Vector2Int)p);
                p.x=-1;
            }
            int result=seed;
            for(int n=0;n<count;n++){
                var p=new Vector3Int(n*16,seed-n,~n);
                if(table.TryGetValue(p,out int marker))result=unchecked(7*result+marker);
                if(cells.Remove((Vector2Int)p))result^=n;
            }
            return result+cells.Count+table.Count;
        }
        static int Limits(int seed,int count)
        {
            var a=new Vector2Int(seed,count);
            var b=new Vector3Int(seed,~count,count-1);
            int value=a.GetHashCode()^b.GetHashCode();
            for(int i=0;i<count;i++){
                var rect=new RectInt(a,new Vector2Int(i,-i));
                var box=new BoundsInt(b,new Vector3Int(i,~i,i%5));
                rect.ClampToBounds(new RectInt(-10,-5,20,22));
                box.ClampToBounds(new BoundsInt(1,3,5,17,19,27));
                box.zMin=i;box.xMax=i+1;
                value=unchecked(value*19+rect.GetHashCode()+box.GetHashCode());
                value^=a.sqrMagnitude^b.sqrMagnitude;
                a.x=unchecked(a.x+1);b.z-=2;
            }
            return value;
        }
        static int Walk(int seed,int count)
        {
            var r=new RectInt(-17,5,seed%5,count%7);
            int value=0;
            foreach(var p in r.allPositionsWithin){
                if((p.x&3)==0)continue;
                value=unchecked(value*3+p.x-p.y);
            }
            var step=new BoundsInt(1,2,-3,seed%3,count%5,-3).allPositionsWithin;
            var other=step;
            while(step.MoveNext())value=unchecked(value*5+step.Current.z);
            value+=other.Current.x+step.Current.z;
            step.Reset();
            return value^step.Current.x;
        }
        [Test]
        public void CaptureLoopsAndUnwindPaths()
        {
            var callbacks=new Func<int,int,int>[]{
                Paths,Cycles,MultipleEntries,Switches,Address,Lists,Handles,Ends,Mutations,Filtered,Addresses,Limits,Walk,ListIdentity,ListResults,Buckets,PairCollection,SetOperations,SetEquality,Copies,ListRanges,Predicates,MoveDuringSearch,Links
            };
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.Register(typeof(ControlFlowChecks));
            var random=new System.Random(1983);
            var inputs=new List<int[]>();
            foreach(int edge in new[]{0,1,-1,5,int.MinValue,int.MaxValue,65537,-65536})
                foreach(int size in new[]{0,1,2,7,15,32})inputs.Add(new[]{edge,size});
            for(int i=0;i<128;i++)inputs.Add(new[]{random.Next(int.MinValue,int.MaxValue),random.Next(1,74)});
            var calls=callbacks.Select(method=>new{
                id=compiler.RegisterCallback(method.Method),
                name=method.Method.Name,
                values=inputs.Select(row=>method(row[0],row[1])).ToArray()
            }).ToArray();
            var program=compiler.Compile();
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            StringAssert.Contains(":for(;;){",program);
            StringAssert.Contains("switch(p)",program);
            StringAssert.Contains("polyExceptionFilters",program);
            var dir="Builds/Captures/control-flow";
            Directory.CreateDirectory(dir);
            File.WriteAllText(dir+"/methods.js",program);
            File.WriteAllText(dir+"/scene.json",JsonConvert.SerializeObject(new{
                v=1,types=compiler.types,init=compiler.initializers,statics=compiler.staticFields,
                symbols=compiler.symbols,nodes=Array.Empty<int>(),
                comparisons=true,ordering=true,collections=true,values=true,valueContracts=true,exceptionFilters=true
            }));
            File.WriteAllText(dir+"/expected.json",JsonConvert.SerializeObject(new{inputs,calls}));
        }
    }
}
