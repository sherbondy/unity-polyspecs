using System;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class TableProbe : MonoBehaviour
    {
        [NonSerialized] public int[] facts = new int[320];
        [NonSerialized] public int used;
        void Mark(int n) => facts[used++] = n;
        void Flag(bool b) => Mark(b ? 1 : 0);

        struct Register : IJobParallelFor
        {
            public NativeParallelHashMap<int,int>.ParallelWriter index;
            public NativeParallelHashSet<int>.ParallelWriter ids;
            public NativeParallelMultiHashMap<int,int>.ParallelWriter byLane;
            public NativeQueue<int>.ParallelWriter changes;
            public void Execute(int i)
            {
                int id = 1 + i * 11;
                if(index.TryAdd(id,i)){
                    ids.Add(id);
                    byLane.Add(i%5,id);
                    changes.Enqueue(id);
                }
            }
        }

        void Start()
        {
            Map();
            Set();
            Values();
            Lines();
            Parallel();
        }

        void Map()
        {
            var map = new NativeHashMap<int2,float3>(3,Allocator.Temp);
            int2 a=new int2(1,23), b=new int2(12,3);
            Flag(map.IsCreated); Flag(map.IsEmpty); Mark(map.Capacity);
            map.Add(a,new float3(3,-4,5));
            Flag(map.TryAdd(a,new float3(99)));
            Flag(map.TryAdd(b,new float3(12,31,27)));
            var alias = map;
            var local = alias[a];
            local.y = 99;
            Mark((int)map[a].y);
            alias[a] = local;
            Flag(map.TryGetValue(new int2(-1),out var empty));
            Mark((int)empty.z);
            Flag(map.TryGetValue(a,out var found));
            Mark((int)found.y);
            var reader = map.AsReadOnly();
            Flag(reader.IsCreated); Flag(reader.ContainsKey(b));
            Mark((int)reader[b].y);
            using var arrays = reader.GetKeyValueArrays(Allocator.Temp);
            using var keys = reader.GetKeyArray(Allocator.Temp);
            using var vals = map.GetValueArray(Allocator.Temp);
            Mark(keys.Length); Mark(vals.Length); Mark(arrays.Length);
            int sum=0;
            foreach(var p in map){
                sum += p.Key.x + (int)p.Value.z;
                p.Value.x += 2;
            }
            Mark(sum); Mark((int)map[a].x);
            sum=0;
            for(int i=0;i<arrays.Length;i++){
                int2 k = arrays.Keys[i];
                var v = arrays.Values[i];
                sum += (int)(v.x * k.x);
            }
            Mark(sum);
            Flag(map.Remove(a)); Flag(map.Remove(a));
            Mark(map.Count); Flag(alias.ContainsKey(b));
            map.Capacity = 13; Mark(map.Capacity);
            map.TrimExcess(); Mark(map.Capacity);
            map.Clear(); Mark(alias.Count);
            map.Dispose(); Flag(map.IsCreated);
        }

        void Set()
        {
            var s = new NativeHashSet<int>(0,Allocator.Temp);
            Flag(s.IsEmpty); Mark(s.Capacity);
            Flag(s.Add(3)); Flag(s.Add(3)); Flag(s.Remove(3));
            for(int i=0;i<300;i++)s.Add(i);
            Mark(s.Count); Mark(s.Capacity);
            for(int i=0;i<300;i+=2)s.Remove(i);
            s.TrimExcess(); Mark(s.Capacity);
            using var ids=s.ToNativeArray(Allocator.Temp);
            var view = s.AsReadOnly();
            Flag(view.Contains(37)); Flag(view.Contains(38));
            int sum=0;
            foreach(int i in view)sum+=i;
            Mark(sum); Mark(view.Count);
            s.Clear(); Mark(s.Count); Mark(ids.Length);
            sum=0;
            foreach(int i in ids)sum+=i;
            Mark(sum);
            s.Dispose(); Flag(s.IsCreated);
        }

        void Values()
        {
            var map=new NativeParallelMultiHashMap<int,int>(3,Allocator.Temp);
            Flag(map.IsEmpty); Mark(map.Capacity);
            map.Add(5,4); map.Add(5,6); map.Add(8,7);
            Mark(map.CountValuesForKey(5));
            Flag(map.TryGetFirstValue(5,out int value,out var it));
            Mark(value); Mark(it.GetEntryIndex());
            Flag(map.SetValue(25,it));
            Flag(map.TryGetNextValue(out value,ref it)); Mark(value);
            Flag(map.TryGetNextValue(out value,ref it));
            Flag(map.TryGetFirstValue(6,out value,out it));
            map.Add(5,9);
            Mark(map.Count()); Mark(map.Capacity);
            int total=0;
            foreach(int i in map.GetValuesForKey(5)) total+=i;
            Mark(total);
            total=0;
            foreach(var entry in map)total+=entry.Key*entry.Value;
            Mark(total);
            using(var pairs=map.GetKeyValueArrays(Allocator.Temp)){
                total=0;
                for(int j=0;j<pairs.Length;j++)total+=pairs.Keys[j]*pairs.Values[j];
                Mark(total);
            }
            map.TryGetFirstValue(8,out value,out it);
            map.Remove(it);
            Flag(map.ContainsKey(8));
            map.Add(7,11);map.Add(2,3);map.Add(5,4);
            var unique=map.GetUniqueKeyArray(Allocator.Temp);
            Mark(unique.Item2);
            for(int i=0;i<unique.Item2;i++)Mark(unique.Item1[i]);
            unique.Item1.Dispose();
            map.Remove(5,4);
            Mark(map.CountValuesForKey(5));
            Mark(map.Remove(5));
            Mark(map.Count());
            map.Clear(); Flag(map.IsEmpty);
            map.Dispose(); Flag(map.IsCreated);
        }

        void Lines()
        {
            var changes=new NativeQueue<int>(Allocator.Temp);
            Flag(changes.IsEmpty());
            Flag(changes.TryDequeue(out int blank)); Mark(blank);
            var alias = changes;
            for(int i=0;i<321;i++)changes.Enqueue(i);
            Mark(alias.Count);
            int sum=0;
            for(int i=0;i<297;i++)sum+=alias.Dequeue();
            Mark(sum); Mark(changes.Peek());
            using var copied=changes.ToArray(Allocator.Temp);
            var reader=changes.AsReadOnly();
            Mark(reader.Count); Mark(reader[2]);
            sum=0;
            foreach(var n in reader)sum+=n;
            Mark(sum);
            changes.Clear(); Mark(alias.Count);
            Mark(copied.Length); Mark(copied[2]);
            // Exercise a partly consumed segment and the boundary at which
            // Collections releases it. Verify the view separately from Peek.
            for(int i=0;i<4101;i++)changes.Enqueue(i);
            for(int i=0;i<4091;i++)changes.Dequeue();
            Mark(changes.Peek()); Mark(changes.AsReadOnly()[0]);
            changes.Dequeue();
            Mark(changes.Peek()); Mark(changes.AsReadOnly()[0]);
            changes.Dequeue();
            Mark(changes.Peek()); Mark(changes.AsReadOnly()[0]);
            sum=0;
            foreach(var n in changes.AsReadOnly())sum+=n;
            Mark(sum);
            changes.Dispose(); Flag(changes.IsCreated);
            var ring=new NativeRingQueue<int>(4,Allocator.Temp);
            Mark(ring.Capacity);
            for(int i=0;i<4;i++)ring.Enqueue(10+i);
            Flag(ring.TryEnqueue(99)); Mark(ring.Length);
            Mark(ring.Dequeue()); Mark(ring.Dequeue());
            Flag(ring.TryEnqueue(31)); Flag(ring.TryEnqueue(32));
            while(ring.TryDequeue(out var next))Mark(next);
            Flag(ring.IsEmpty); ring.Dispose(); Flag(ring.IsCreated);
        }

        void Parallel()
        {
            using var index=new NativeParallelHashMap<int,int>(50,Allocator.TempJob);
            using var ids=new NativeParallelHashSet<int>(50,Allocator.TempJob);
            using var byLane=new NativeParallelMultiHashMap<int,int>(50,Allocator.TempJob);
            var changes=new NativeQueue<int>(Allocator.TempJob);
            var job=new Register{
                index=index.AsParallelWriter(),ids=ids.AsParallelWriter(),
                byLane=byLane.AsParallelWriter(),changes=changes.AsParallelWriter()
            };
            job.Schedule(43,5).Complete();
            var read=index.AsReadOnly();
            Mark(read.Count()); Mark(read.Capacity); Mark(ids.Count()); Mark(byLane.Count());
            Flag(ids.Contains(56)); Flag(read.TryGetValue(56,out int v)); Mark(v);
            int sum=0;
            foreach(var kv in read)sum+=kv.Key+kv.Value;
            Mark(sum);
            Mark(ids.AsReadOnly().Count()); Flag(ids.Remove(56));
            foreach(int i in ids)sum+=i;
            Mark(sum); Mark(changes.Count);
            // Job ordering is unspecified, so compare membership and totals.
            while(changes.TryDequeue(out int id))sum+=index[id];
            Mark(sum);
            for(int lane=0;lane<5;lane++){
                sum=0;
                foreach(var n in byLane.GetValuesForKey(lane)) sum+=n;
                Mark(byLane.CountValuesForKey(lane)); Mark(sum);
            }
            var released=changes.Dispose(default(JobHandle));
            released.Complete();
            Flag(changes.IsCreated);
        }
    }
}
