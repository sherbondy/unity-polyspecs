using System;
using UnityEngine;
using Unity.Collections;
using Unity.Jobs;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class WaybillTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    const int Buckets = 5, Limit = 30;

    struct Collect : IJob
    {
        public int day, length;
        public NativeList<int> cells;
        public void Execute()
        {
            for (int i=0;i<length;i++) cells.Add((day * 7 + i * 3 + i / 5) % Buckets);
        }
    }

    struct Assign : IJobParallelForDefer
    {
        [ReadOnly] public NativeArray<int> cells;
        public NativeParallelHashMap<int,int>.ParallelWriter owners;
        public NativeParallelMultiHashMap<int,int>.ParallelWriter deliveries;
        public NativeQueue<int>.ParallelWriter queue;
        public void Execute(int index)
        {
            int destination = cells[index];
            if (owners.TryAdd(index, destination))
            {
                deliveries.Add(destination, index);
                queue.Enqueue(index);
            }
        }
    }

    void Route(int day, int length)
    {
        var cells = new NativeList<int>(1, Allocator.TempJob);
        var owners = new NativeParallelHashMap<int,int>(3, Allocator.TempJob);
        var deliveries = new NativeParallelMultiHashMap<int,int>(Limit, Allocator.TempJob);
        var queue = new NativeQueue<int>(Allocator.TempJob);
        var unique = new NativeHashSet<int>(Limit, Allocator.TempJob);
        var batch = new NativeList<int>(Limit, Allocator.TempJob);
        try
        {
            Note(owners.Capacity);
            owners.Capacity = Limit;
            Note(owners.Capacity); Note(deliveries.IsCreated); Note(unique.IsCreated);
            var view = cells.AsDeferredJobArray();
            Note(view.Length);
            var ready = new Collect {day=day, length=length, cells=cells}.Schedule();
            var routes = new Assign {
                cells=view, owners=owners.AsParallelWriter(), deliveries=deliveries.AsParallelWriter(),
                queue=queue.AsParallelWriter()
            };
            var dispatched = routes.Schedule(cells, 4, ready);
            dispatched.Complete();
            Note(view.Length);
            Note(cells.Length); Note(queue.Count); Note(owners.Count()); Note(deliveries.Count());
            Check(cells.Length==length && queue.Count==length && owners.Count()==length &&
                  deliveries.Count()==length,"one delivery per request");
            var snapshot = cells.AsReadOnly();
            while (queue.TryDequeue(out var id))
            {
                if (unique.Add(id)) batch.Add(id);
                Check(owners.ContainsKey(id) && owners[id]==snapshot[id],"delivered to correct cell");
            }
            Note(batch.Length); Note(queue.Count);
            Check(unique.Count==length && batch.Length==length,"every request represented");
            batch.AsArray().Sort();
            for (int i=0;i<length;i++) { Note(batch[i]); Note(owners[batch[i]]); }

            // The order of values in a bucket is deliberately unspecified.
            // Compare membership exactly, including missing and duplicate entries.
            for (int cell=0;cell<Buckets;cell++)
            {
                int count=0, mask=0, other=0, repeated=0;
                foreach (var item in deliveries.GetValuesForKey(cell))
                {
                    mask |= 1 << item;
                    count++;
                }
                if (deliveries.TryGetFirstValue(cell,out var value,out var iterator))
                {
                    do { other|=1<<value; repeated++; }
                    while (deliveries.TryGetNextValue(out value,ref iterator));
                }
                Note(count); Note(repeated); Note(deliveries.CountValuesForKey(cell));
                Note(mask&65535); Note(mask>>16); Note(other&65535); Note(other>>16);
                Check(other==mask && repeated==count && count==deliveries.CountValuesForKey(cell),"bucket iteration");
            }
            owners.Clear();
            Note(owners.Count()); Note(owners.Capacity); Note(owners.ContainsKey(0));
            batch.Capacity = 2 * Limit;
            batch.ResizeUninitialized(length+2);
            batch[length]=day;
            batch[length+1]=length;
            Note(batch[length]); Note(batch[length+1]);
            var copy = new NativeArray<int>(length+4, Allocator.Temp);
            var slice = new NativeSlice<int>(copy,1,batch.Length);
            slice.CopyFrom(batch.AsArray());
            var clone = new NativeArray<int>(copy.Length,Allocator.Temp);
            clone.CopyFrom(copy);
            for (int i=0;i<clone.Length;i++) Note(clone[i]);
            clone.Dispose(); copy.Dispose();
        }
        finally
        {
            batch.Dispose(); unique.Dispose(); queue.Dispose();
            deliveries.Dispose(); owners.Dispose(); cells.Dispose();
        }
        Note(owners.IsCreated); Note(deliveries.IsCreated); Note(queue.IsCreated); Note(unique.IsCreated);
    }

    struct Closing : IJobParallelFor
    {
        [Unity.Collections.LowLevel.Unsafe.NativeSetThreadIndex]
        public int worker;
        [ReadOnly, DeallocateOnJobCompletion]
        public NativeArray<int> costs;
        public NativeArray<int> paid;
        public void Execute(int index)
        {
            bool valid = worker>=0 && worker<Unity.Jobs.LowLevel.Unsafe.JobsUtility.ThreadIndexCount;
            paid[index] = valid ? costs[index]+index : -1;
        }
    }

    void Close(int day)
    {
        const int slots = 13;
        var paid = new NativeArray<int>(slots, Allocator.TempJob);
        var costs = new NativeArray<int>(slots, Allocator.TempJob);
        try
        {
            for (int i=0;i<slots;i++) costs[i]=day+2*i;
            var closing = new Closing {worker=-1, costs=costs, paid=paid};
            var handle = closing.Schedule(slots, 3);
            handle.Complete();
            for (int i=0;i<slots;i++) Note(paid[i]);
            Note(closing.worker);
            Check(paid[slots-1]==day+3*(slots-1),"per-worker scratch slot");
        }
        finally
        {
            // The job owns costs. This script owns the result.
            paid.Dispose();
        }
    }

    void Pack(int day)
    {
        FixedString32Bytes depot = "東門";
        FixedString64Bytes route = "東門 / 派送";
        FixedString64Bytes alias = route;
        FixedString64Bytes blank = default;
        FixedString128Bytes title = "東門 / 派送 - 12";
        FixedString4096Bytes manifest = "Depot: 🚚";
        alias.Append(day);
        manifest.Append(' ');
        manifest.Append(alias);
        Note(depot.Value.Length); Note(route.Value.Length); Note(route.IsEmpty); Note(blank.IsEmpty);
        Note(route.Equals(alias)); Note(route.Equals(title)); Note(alias!=route); Note(route==depot);
        Note(title.CompareTo(route)); Note(title.CompareTo(alias)); Note(title.CompareTo(depot));
        Note(title.CompareTo(manifest)); Note(manifest.Length);
        Note(route.GetHashCode() & 65535); Note(route.GetHashCode() >> 16);
        Note(title.GetHashCode() & 65535); Note(title.GetHashCode() >> 16);
        string text = manifest.ConvertToString();
        Note(text.Length);
        for (int i=0;i<text.Length;i++) Note(text[i]);
        var parcel = new FixedList4096Bytes<int>();
        for (int i=0;i<manifest.Length;i++) parcel.Add(manifest[i]);
        ref int lead = ref parcel.ElementAt(0);
        lead += day;
        var copy = new FixedList512Bytes<int>(parcel);
        parcel.ElementAt(0) = 0;
        Note(parcel.Length); Note(copy.Length); Note(lead); Note(copy[0]);
        for (int i=1;i<copy.Length;i++) Note(copy[i]);
        Check(parcel.Length==manifest.Length && copy[0]=='D'+day && lead==0,"independent parcel");
    }

    void Update()
    {
        if (complete) return;
        int n = (stage * 11) % Limit;
        Route(stage,n);
        Pack(stage);
        Close(stage);
        End();
        complete = stage==sections.Length;
    }
}
