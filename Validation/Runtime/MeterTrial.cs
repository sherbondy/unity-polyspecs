#define ENABLE_PROFILER
using System;
using System.Collections.Generic;
using Unity.Profiling;
using Unity.Profiling.LowLevel;
using Unity.Profiling.LowLevel.Unsafe;
using UnityEngine;
using UnityEngine.Profiling;

public sealed class MeterTrial : MonoBehaviour
{
    const string Label = "Bridge.Round";
    ProfilerMarker stage;
    CustomSampler work;
    Recorder legacy, loop;
    ProfilerRecorder history, each;
    public int checks, frames;
    public string summary;
    void Check(bool success)
    {
        if (!success)
            throw new InvalidOperationException("Recorder check " + checks);
        checks++;
    }
    void Start()
    {
        var missing = Sampler.Get("Never registered");
        Check(!missing.isValid && missing.name == null && !missing.GetRecorder().isValid);
        work = CustomSampler.Create(Label);
        stage = new ProfilerMarker(ProfilerCategory.Scripts, "Bridge.Draw");
        var same = Sampler.Get(Label);
        Check(work.isValid && same.isValid && same.name == work.name);
        Check(ProfilerCategory.Scripts.Name == "Scripts" && (ushort)ProfilerCategory.Scripts == 1);
        var category = new ProfilerCategory("Trials", ProfilerCategoryColor.Physics);
        Check(category.ToString() == "Trials" && category.Color.g == ProfilerCategory.Physics.Color.g);
        var names = new List<string> { "stale" };
        Check(Sampler.GetNames(names) == names.Count && names.Contains(Label) && !names.Contains("stale"));
        Check(Sampler.GetNames(null) == names.Count);
        var handles = new List<ProfilerRecorderHandle>();
        ProfilerRecorderHandle.GetAvailable(handles);
        bool found = false;
        foreach (var handle in handles)
        {
            var d = ProfilerRecorderHandle.GetDescription(handle);
            if (d.Name == Label)
                found = handle.Valid && d.NameUtf8Len == Label.Length && d.DataType == ProfilerMarkerDataType.Int64 &&
                    d.UnitType == ProfilerMarkerDataUnit.TimeNanoseconds && d.Category.Name == workCategory();
        }
        Check(found);
        legacy = work.GetRecorder();
        var second = Recorder.Get(Label);
        Check(legacy.enabled && second.isValid && !ReferenceEquals(legacy, second));
        legacy.enabled = false;
        Check(!second.enabled);
        second.enabled = true;
        legacy.FilterToCurrentThread();
        legacy.CollectFromAllThreads();
        loop = Sampler.Get("PlayerLoop").GetRecorder();
        Check(loop.isValid && legacy.enabled);
        history = ProfilerRecorder.StartNew(stage, 8);
        Check(history.Valid && history.IsRunning && history.Count == 0 && history.Capacity == 8);
        each = new ProfilerRecorder(ProfilerCategory.Scripts, Label, 5,
            ProfilerRecorderOptions.CollectOnlyOnCurrentThread | ProfilerRecorderOptions.WrapAroundWhenCapacityReached);
        Check(each.Valid && each.UnitType == ProfilerMarkerDataUnit.TimeNanoseconds && !each.IsRunning);
        each.Start();
    }
    static string workCategory() => ProfilerCategory.Scripts.Name;
    void Update()
    {
        if (frames >= 4)
            return;
        if (frames > 0)
        {
            Check(legacy.sampleBlockCount == frames && legacy.elapsedNanoseconds >= 0);
            Check(loop.sampleBlockCount > 0 && loop.elapsedNanoseconds >= 0);
            Check(history.Count == frames && history.LastValue == history.GetSample(frames - 1).Value);
            Check(history.GetSample(frames - 1).Count == frames);
            Check(history.LastValueAsDouble == (double)history.LastValue && history.CurrentValue == 0);
        }
        frames++;
        for (int i = 0; i < frames; i++)
        {
            work.Begin(this);
            using (stage.Auto())
            {
                transform.localScale = Vector3.one;
            }
            work.End();
        }
        Check(history.CurrentValue >= 0 && history.CurrentValueAsDouble == (double)history.CurrentValue);
        if (frames < 4)
            return;
        var list = new List<ProfilerRecorderSample>();
        each.CopyTo(list, true);
        Check(list.Count == 5 && list[4].Count == 1 && each.Count == 0 && each.IsRunning);
        history.Stop();
        Check(!history.IsRunning && history.ToArray().Length == 4 && history.ToArray()[3].Count == 4);
        history.Reset();
        Check(history.Count == 0 && !history.WrappedAround);
        history.Dispose();
        each.Dispose();
        Check(!history.Valid && !each.Valid);
        summary = "Measured";
    }
    void OnDestroy()
    {
        if (history.Valid)
            history.Dispose();
        if (each.Valid)
            each.Dispose();
    }
}
