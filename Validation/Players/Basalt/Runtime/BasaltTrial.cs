using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR;
using Unity.Collections;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BasaltTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[1024];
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

    sealed class Counter : ISubsystem
    {
        public int value;
        bool ISubsystem.running => value > 0;
        void ISubsystem.Start() => value++;
        void ISubsystem.Stop() => value = 0;
        void ISubsystem.Destroy() => value = -1;
    }

    sealed class Source : ISubsystemDescriptor
    {
        string ISubsystemDescriptor.id => "counter";
        ISubsystem ISubsystemDescriptor.Create() => new Counter();
    }

    void RecordService(ISubsystemDescriptor descriptor)
    {
        Note(descriptor.id == "counter");
        var first = descriptor.Create();
        var second = descriptor.Create();
        first.Start();
        Check(first.running && !second.running, "service isolation");
        Note(first.running);
        Note(second.running);
        second.Start();
        first.Stop();
        Check(!first.running && second.running, "service stop");
        Note(first.running);
        Note(second.running);
        first.Destroy();
        second.Destroy();
        Note(((Counter)first).value);
        Note(((Counter)second).value);
        Check(!first.running && !second.running, "explicit interface cleanup");
    }

    void Start()
    {
        RecordService(new Source());
        var empty = MeshId.InvalidId;
        Note(empty == default);
        Note(empty.GetHashCode());
        Check(empty.Equals(default(MeshId)), "invalid id");
        Check(empty.ToString() == "0000000000000000-0000000000000000", "hex layout");
        End();
        using var store = new NativeArray<ulong>(4, Allocator.Temp);
        var words = store;
        words[0] = 0xFE12CF3819207B64ul;
        words[1] = 0x41C2EA5EB4458104ul;
        words[2] = words[3] = 0x80ul;
        var ids = words.Reinterpret<MeshId>(8);
        var a = ids[0];
        var b = ids[1];
        Note(ids.Length);
        Note(a.Equals((object)b));
        Note(a == empty);
        Note(a != b);
        Note(a.GetHashCode() & 65535);
        Note((a.GetHashCode() >> 16) & 65535);
        Check(a.ToString() == "FE12CF3819207B64-41C2EA5EB4458104", "high and low words");
        Check(a.Equals((object)ids[0]), "boxing");
        End();

        var list = new Dictionary<MeshId, MeshInfo>();
        list.Add(a, new MeshInfo { MeshId = a, ChangeState = MeshChangeState.Added, PriorityHint = 81 });
        list.Add(b, new MeshInfo { MeshId = b, ChangeState = MeshChangeState.Updated, PriorityHint = -210 });
        var item = list[a];
        Note(item.PriorityHint);
        Note(item.Equals((object)list[b]));
        Note((int)list[b].ChangeState);
        Note(list[b].PriorityHint);
        Check(list.Count == 2 && item.MeshId == a && list[b].MeshId == b, "keyed lookup");
        End();
        for (int i = 0; i < 4; i++)
        {
            var next = item;
            next.ChangeState = (MeshChangeState)i;
            next.PriorityHint += i;
            Note(item == next);
            Note(next != list[b]);
            Note(next.PriorityHint);
            Note((int)next.ChangeState);
            Note(next.GetHashCode() & 65535);
            Note((next.GetHashCode() >> 16) & 65535);
            Check(next.Equals(item) == (i == 0) && item.PriorityHint == 81, "value copy");
            End();
        }

        var pos = new Vector3(3.125f, -7, 6);
        var scale = new Vector3(.5f, 4, .75f);
        var rotation = new Quaternion(.5f, -.5f, .5f, .5f);
        var t = new MeshTransform(a, 0xABCD1234567ul, pos, rotation, scale);
        var other = new MeshTransform(a, t.Timestamp + 1, pos, rotation, scale);
        using var motion = new NativeArray<MeshTransform>(new[]{t,other}, Allocator.Temp);
        Note(motion[0].Position);
        Note(motion[1].Rotation);
        Note(motion[0].Scale);
        Note(motion[1] != motion[0]);
        Note(motion[1] == other);
        Note((int)(motion[0].Timestamp >> 32));
        Check(motion[1].MeshId == a && motion[1].Timestamp == 0xABCD1234568ul, "native array");
        Check(motion[0].Equals((object)t) && t.GetHashCode() == motion[0].GetHashCode(), "transform identity");
        End();

        var result = default(MeshGenerationResult);
        Note(result.Mesh == null);
        Note(result.MeshCollider == null);
        Note((int)result.Status);
        Note((int)result.Attributes);
        Note(result.MeshId == empty);
        Note(result.Position);
        Note(result.Scale);
        Note(result.Rotation);
        Note(result.Timestamp == 0);
        // In the 6.7 player the struct delegates both operations to its
        // Mesh and MeshCollider. A default value has neither reference.
        bool missingEquals = false, missingHash = false;
        try { result.Equals(default(MeshGenerationResult)); }
        catch (System.NullReferenceException) { missingEquals = true; }
        try { result.GetHashCode(); }
        catch (System.NullReferenceException) { missingHash = true; }
        Note(missingEquals);
        Note(missingHash);
        Check(missingEquals && missingHash, "uninitialized generation result");
        End();
        complete = true;
    }
}
