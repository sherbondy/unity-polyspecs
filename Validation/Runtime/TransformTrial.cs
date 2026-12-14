using System;
using UnityEngine;
using UnityEngine.Jobs;
using Unity.Collections;
using Unity.Jobs;

public sealed class TransformTrial : MonoBehaviour
{
    public Transform a, b, c;
    [NonSerialized] public float[] observed;
    [NonSerialized] public int count;

    struct Move : IJobParallelForTransform
    {
        public float factor;
        public NativeArray<int> indices;
        public void Execute(int index, TransformAccess t)
        {
            indices[index] += 1;
            t.GetLocalPositionAndRotation(out var p, out var q);
            var step = factor * (index + 1);
            t.SetLocalPositionAndRotation(p + new Vector3(step, .125f, -.35f), q * Quaternion.Euler(0, step * 15, 0));
            t.localScale += new Vector3(.05f, .03f, .07f);
        }
    }

    struct Inspect : IJobParallelForTransform
    {
        public NativeArray<Vector3> world, local, direction, mapped, roundTrip, scaled;
        public void Execute(int index, TransformAccess t)
        {
            if (!t.isValid)
            {
                world[index] = new Vector3(-7, -11, -13);
                return;
            }
            t.GetPositionAndRotation(out var p, out var r);
            world[index] = p;
            local[index] = t.localPosition;
            direction[index] = r * Vector3.forward;
            var probe = new Vector3(.5f, .125f, -2f);
            var mappedPoint = t.localToWorldMatrix.MultiplyPoint3x4(probe);
            mapped[index] = mappedPoint;
            roundTrip[index] = t.worldToLocalMatrix.MultiplyPoint3x4(mappedPoint);
            scaled[index] = t.localScale;
        }
    }

    struct Rotate : IJobParallelForTransform
    {
        public void Execute(int index, TransformAccess t)
        {
            // Separate roots so worker ordering cannot affect this result.
            var p = t.position;
            t.SetPositionAndRotation(p + Vector3.up, Quaternion.Euler(5, 25 * index, 7));
            t.rotation = t.rotation * Quaternion.Euler(0, 17, -5);
            t.position += Vector3.forward * .13f;
            t.localRotation = t.localRotation * Quaternion.Euler(7, 2, 1);
            t.localPosition += new Vector3(.1f, -.2f, .3f);
        }
    }

    void Save(float value) => observed[count++] = value;
    void Point(Vector3 value)
    {
        Save(value.x);
        Save(value.y);
        Save(value.z);
    }
    void Record(Inspect sample, int length)
    {
        for (int i = 0; i < length; ++i)
        {
            Point(sample.world[i]);
            Point(sample.local[i]);
            Point(sample.direction[i]);
            Point(sample.mapped[i]);
            Point(sample.roundTrip[i]);
            Point(sample.scaled[i]);
        }
    }

    void Start() => Probe();

    public void Probe()
    {
        count = 0;
        observed = new float[480];
        var items = new TransformAccessArray(0);
        Save(items.isCreated ? 1 : 0);
        Save(items.capacity);
        items.Add(b);
        Save(items.capacity);
        items.Add(c.GetInstanceID());
        items.Add(a);
        items.Add(0);
        Save(items.capacity);
        Save(items.length);
        Save(items[1] == c ? 1 : 0);
        var counts = new NativeArray<int>(4, Allocator.TempJob);
        var read = new Inspect {
            world = new NativeArray<Vector3>(4, Allocator.TempJob),
            local = new NativeArray<Vector3>(4, Allocator.TempJob),
            direction = new NativeArray<Vector3>(4, Allocator.TempJob),
            mapped = new NativeArray<Vector3>(4, Allocator.TempJob),
            roundTrip = new NativeArray<Vector3>(4, Allocator.TempJob),
            scaled = new NativeArray<Vector3>(4, Allocator.TempJob)
        };
        var mover = new Move { indices = counts, factor = .25f };
        var move = mover.Schedule(items);
        var measured = read.ScheduleReadOnly(items, 2, move);
        measured.Complete();
        Record(read, items.length);
        for (int i = 0; i < items.length; ++i) Save(counts[i]);
        items.RemoveAtSwapBack(1);
        Save(items[1] == null ? 1 : 0);
        items[1] = c;
        var copy = items;
        copy.capacity = 8;
        Save(items.capacity);
        mover.factor = -.0625f;
        var again = mover.ScheduleByRef(items);
        read.ScheduleReadOnlyByRef(items, 1, again).Complete();
        Record(read, items.length);
        items.SetTransforms(new[] {c,a});
        Save(copy.length);
        new Rotate().Schedule(items).Complete();
        read.RunReadOnly(items);
        Record(read, 2);
        a.GetPositionAndRotation(out var position, out var rotation);
        Point(position);
        Point(rotation * Vector3.forward);
        b.GetLocalPositionAndRotation(out var loc, out var rot);
        Point(loc);
        Point(rot * Vector3.right);
        items.Dispose();
        Save(items.isCreated ? 1 : 0);
        TransformAccessArray.Allocate(2, -1, out var other);
        other.SetTransforms(new[] {a,b,c});
        Save(other.capacity);
        read.RunReadOnlyByRef(other);
        Record(read, 3);
        other.Dispose();
        var last = new TransformAccessArray(new[] {a,b,c});
        Save(last.length);
        Save(last.capacity);
        last.Dispose();
        counts.Dispose();
        read.world.Dispose();
        read.local.Dispose();
        read.direction.Dispose();
        read.scaled.Dispose();
        read.mapped.Dispose();
        read.roundTrip.Dispose();
    }
}
