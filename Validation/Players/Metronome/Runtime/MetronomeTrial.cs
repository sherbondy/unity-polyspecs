#define ENABLE_PROFILER
using System;
using UnityEngine;
using System.Collections.Generic;
using Unity.Collections;
using Unity.Profiling;
using Unity.Profiling.LowLevel;
using UnityEngine.Profiling;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MetronomeTrial : MonoBehaviour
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

    enum Region { Transient, Persistent }
    ProfilingSampler render;
    CommandBuffer buffer;
    CustomSampler stamp;
    ProfilerMarker packet;
    ProfilerRecorder pointer;

    unsafe void Prepare()
    {
        render = new ProfilingSampler("Cadence.Draw");
        render.enableRecording = true;
        var shared = ProfilingSampler.Get(Region.Persistent);
        Note(shared != null && shared.name == "Persistent");
        Note(ReferenceEquals(shared, ProfilingSampler.Get(Region.Persistent)));
        stamp = CustomSampler.Create("Cadence.Child");
        var glyphs = stackalloc char[6] { 'T', 'r', 'a', 'c', 'e', '!' };
        packet = new ProfilerMarker(ProfilerCategory.Render, glyphs, 5);
        var other = new ProfilerMarker(ProfilerCategory.Render, "Trace");
        Note(packet.Handle != IntPtr.Zero);
        Note(packet.Handle == other.Handle);
        pointer = new ProfilerRecorder(ProfilerCategory.Render, glyphs, 5, 6,
            ProfilerRecorderOptions.StartImmediately | ProfilerRecorderOptions.WrapAroundWhenCapacityReached |
            ProfilerRecorderOptions.CollectOnlyOnCurrentThread);
        Check(pointer.Valid && pointer.IsRunning, "Native label");
        buffer = new CommandBuffer { name = "Cadence stream" };
    }

    unsafe void Submit()
    {
        buffer.Clear();
        using (new ProfilingScope(buffer, render, gameObject))
        {
            buffer.BeginSample("Cadence.Commands");
            buffer.BeginSample(stamp);
            buffer.BeginSample(packet, gameObject);
            buffer.SetGlobalFloat("_CadenceExposure", stage * 2);
            buffer.EndSample(packet);
            buffer.EndSample(stamp);
            buffer.EndSample("Cadence.Commands");
        }
        Graphics.ExecuteCommandBuffer(buffer);
        if (stage % 2 == 1) Graphics.ExecuteCommandBuffer(buffer);
        Note(Shader.GetGlobalFloat("_CadenceExposure"));
        if (stage == 0) return;
        Note(render.name == "Cadence.Draw");
        Note(render.inlineCpuElapsedTime >= 0);
        Note(render.inlineCpuSampleCount);
        var target = stackalloc ProfilerRecorderSample[6];
        int n = pointer.CopyTo(target, 6, false);
        var mirror = new List<ProfilerRecorderSample>();
        pointer.CopyTo(mirror, false);
        Note(n == mirror.Count);
        if (n != mirror.Count) return;
        bool same = true;
        for (int i = 0; i < n; ++i)
            same &= target[i].Value == mirror[i].Value && target[i].Count == mirror[i].Count;
        Note(same);
    }

    const string Title = "Cadence.Emit";
    ProfilerCategory group;
    ProfilerMarker emit;
    ProfilerRecorder frames, calls;
    bool initial;
    int total;

    static int HashLabel(string name)
    {
        int f = 13;
        for (int i = 0; i < name.Length; i++) f = (f * 31 + name[i]) & 0x7fffff;
        return f;
    }

    void Catalog()
    {
        var before = Profiler.GetCategoriesCount();
        group = new ProfilerCategory("Cadence", ProfilerCategoryColor.Physics);
        var again = new ProfilerCategory("Cadence", ProfilerCategoryColor.Physics);
        var size = (int)Profiler.GetCategoriesCount();
        Note(size > before); Note((ushort)group == (ushort)again);
        var managed = new ProfilerCategory[size];
        var small = new ProfilerCategory[2];
        Profiler.GetAllCategories(managed);
        Profiler.GetAllCategories(small);
        Note((ushort)small[0]); Note((ushort)small[1]);
        var native = new NativeArray<ProfilerCategory>(size, Allocator.Temp);
        try
        {
            Profiler.GetAllCategories(native);
            var expected = new[] {
                ProfilerCategory.Render, ProfilerCategory.Scripts, ProfilerCategory.Gui,
                ProfilerCategory.Physics, ProfilerCategory.Physics2D, ProfilerCategory.PhysicsCore2D,
                ProfilerCategory.Animation, ProfilerCategory.Ai, ProfilerCategory.Audio,
                ProfilerCategory.Video, ProfilerCategory.Particles, ProfilerCategory.Lighting,
                ProfilerCategory.Network, ProfilerCategory.Loading, ProfilerCategory.Vr,
                ProfilerCategory.Input, ProfilerCategory.Memory, ProfilerCategory.VirtualTexturing,
                ProfilerCategory.FileIO, ProfilerCategory.Internal, ProfilerCategory.U2D,
                ProfilerCategory.UIToolkit, group
            };
            bool same = true;
            for (int j = 0; j < managed.Length; j++)
                same &= (ushort)managed[j] == (ushort)native[j];
            Check(same, "Array and NativeArray catalog disagree");
            foreach (var category in expected)
            {
                bool found = false;
                for (int j = 0; j < managed.Length; j++)
                    if ((ushort)managed[j] == (ushort)category) { found = true; break; }
                Check(found, "Missing profiler category");
                Note(found);
                Note((ushort)category == (ushort)group ? -1 : (ushort)category);
                Note(HashLabel(category.Name));
                Note(category.Name == category.ToString());
                var color = category.Color;
                Note(color.r); Note(color.g); Note(color.b); Note(color.a);
            }
        }
        finally { native.Dispose(); }
        initial = Profiler.IsCategoryEnabled(group);
        Profiler.SetCategoryEnabled(group, true);
        emit = new ProfilerMarker(group, Title);
        frames = ProfilerRecorder.StartNew(group, Title, 4);
        calls = ProfilerRecorder.StartNew(emit, 5,
            ProfilerRecorderOptions.CollectOnlyOnCurrentThread | ProfilerRecorderOptions.WrapAroundWhenCapacityReached);
        Check(calls.Valid && frames.Valid, "Marker registration");
    }

    unsafe void Read(ProfilerRecorder meter)
    {
        Note(meter.Valid);
        Note(meter.IsRunning);
        Note(meter.Count);
        Note(meter.Capacity);
        Note(meter.WrappedAround);
        var list = new List<ProfilerRecorderSample>();
        meter.CopyTo(list, false);
        var data = meter.ToArray();
        Note(list.Count); Note(data.Length);
        var native = stackalloc ProfilerRecorderSample[5];
        int copied = meter.CopyTo(native, 5, false);
        Note(copied);
        for (int i = 0; i < 5; i++)
            Note(i < copied ? native[i].Count : -1);
        int few = meter.CopyTo(native, 2, false);
        Note(few);
        for (int i = 0; i < 2; i++)
            Note(i < few ? native[i].Count : -1);
        for (int i = 0; i < 5; i++)
        {
            Note(i < list.Count ? list[i].Count : -1);
            Note(i < data.Length ? data[i].Count : -1);
        }
    }

    void Update()
    {
        if (complete) return;
        if (stage == 0) { Catalog(); Prepare(); }
        Submit();
        if (stage == 2 || stage == 4) Profiler.SetCategoryEnabled(group, stage == 4);
        if (stage == 5) { frames.Stop(); calls.Stop(); }
        if (stage == 6) { frames.Start(); calls.Start(); }
        if (stage == 8) { frames.Reset(); calls.Reset(); }
        if (stage == 9) { frames.Start(); calls.Start(); }
        Note(Profiler.IsCategoryEnabled(group));
        Read(frames); Read(calls);
        int n = 1 + stage % 3;
        for (int i = 0; i < n; i++)
        {
            using (emit.Auto()) total += 10 + i;
        }
        Note(total); Note(calls.Count); Note(frames.Count);
        if (stage == 11)
        {
            frames.Dispose(); calls.Dispose();
            pointer.Dispose(); buffer.Dispose(); render.Dispose();
            Profiler.SetCategoryEnabled(group, initial);
            Check(!calls.Valid && !frames.Valid, "Recorder disposal");
            complete = true;
        }
        End();
    }
}
