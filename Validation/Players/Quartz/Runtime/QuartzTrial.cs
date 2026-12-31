using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.UIElements.Experimental;

#pragma warning disable 0618, 0612
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class QuartzTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[6000];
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
    public UIDocument board;
    int frame;
    void NoteColor(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void Value(float f) { Note(float.IsFinite(f) ? f : -1000); }
    void Number(StyleFloat f) { Note((int)f.keyword); Value(f.value); }
    void LengthValue(StyleLength dim)
    {
        Note((int)dim.keyword); Note((int)dim.value.unit); Value(dim.value.value);
    }

    VisualElement tile;
    UIAnimationClip first, second;
    void Start()
    {
        tile = new VisualElement();
        board.rootVisualElement.Add(tile);
        var s = tile.style;
        s.width = 160; s.height = 72; s.backgroundColor = Color.cyan;
        first = new UIAnimationClip { name = "First" };
        second = new UIAnimationClip { name = "Second" };
        s.transitionProperty = new List<StylePropertyName> { "opacity", "scale", "rotate" };
        s.transitionDuration = new List<TimeValue> { TimeValue.Seconds(.5f), TimeValue.Milliseconds(120) };
        s.transitionDelay = new List<TimeValue> { TimeValue.Milliseconds(20), TimeValue.Seconds(.125f) };
        s.transitionTimingFunction = new List<EasingFunction> { EasingMode.Linear, EasingMode.EaseInOut };
        s.animationNames = new List<UIAnimationClip> { first, second };
        s.animationDuration = new List<float> { 2, 1.5f };
        s.animationDelay = new List<float> { .2f, .4f };
        s.animationDirection = new List<AnimationDirection> { AnimationDirection.Reverse, AnimationDirection.Alternate };
        s.animationIterationCount = new List<AnimationIterationCount> { new AnimationIterationCount(2.5f), AnimationIterationCount.Infinite() };
        s.animationPlayStates = new List<AnimationPlayState> { AnimationPlayState.Paused, AnimationPlayState.Running };
    }

    void Times(IEnumerable<TimeValue> times)
    {
        int n = 0;
        if (times != null) foreach (var t in times) { Note(t.value); Note((int)t.unit); n++; }
        Note(n);
    }
    void Properties(IEnumerable<StylePropertyName> names)
    {
        int n = 0;
        if (names != null) foreach (var p in names)
        {
            Note(StylePropertyName.IsNullOrEmpty(p));
            Note(p == new StylePropertyName("scale"));
            n++;
        }
        Note(n);
    }
    void Easings(IEnumerable<EasingFunction> modes)
    {
        int n = 0;
        if (modes != null) foreach (var t in modes) { Note((int)t.mode); n++; }
        Note(n);
    }
    void Clip(UIAnimationClip clip)
    {
        Note(clip == first); Note(clip == second); Note(clip == null);
    }
    void Clips(IEnumerable<UIAnimationClip> clips)
    {
        int n = 0;
        if (clips != null) foreach (var clip in clips) { Clip(clip); n++; }
        Note(n);
    }
    void Counts(IEnumerable<AnimationIterationCount> values)
    {
        int n = 0;
        if (values != null) foreach (var x in values) { Note(x.IsInfinite()); Value(x.value); n++; }
        Note(n);
    }
    void Durations(IEnumerable<float> times)
    {
        int n = 0;
        if (times != null) foreach (var t in times) { Note(t); n++; }
        Note(n);
    }
    void Directions(IEnumerable<AnimationDirection> directions)
    {
        int n = 0;
        if (directions != null) foreach (var d in directions) { Note((int)d); n++; }
        Note(n);
    }
    void States(IEnumerable<AnimationPlayState> values)
    {
        int n = 0;
        if (values != null) foreach (var t in values) { Note((int)t); n++; }
        Note(n);
    }
    void Record()
    {
        var s = tile.style;
        var r = tile.resolvedStyle;
        Check(tile.layout.width > 0, "Panel disappeared");
        Times(s.transitionDelay.value); Times(s.transitionDuration.value);
        Times(r.transitionDelay); Times(r.transitionDuration);
        Properties(s.transitionProperty.value); Properties(r.transitionProperty);
        Easings(s.transitionTimingFunction.value); Easings(r.transitionTimingFunction);
        Clips(s.animationNames.value); Clips(r.animationNames);
        Clip(s.unityAnimationClip.value); Clip(r.unityAnimationClip);
        Durations(s.animationDuration.value); Durations(r.animationDuration);
        Durations(s.animationDelay.value); Durations(r.animationDelay);
        Counts(s.animationIterationCount.value); Counts(r.animationIterationCount);
        Directions(s.animationDirection.value); Directions(r.animationDirection);
        States(s.animationPlayStates.value); States(r.animationPlayStates);
        Note((int)s.animationPlayState.value); Note((int)r.animationPlayState);
        Note((int)s.animationNames.keyword); Note((int)s.unityAnimationClip.keyword);
        Note((int)s.animationPlayState.keyword); Note((int)s.animationPlayStates.keyword);
        End();
    }

    void Update()
    {
        if (complete || ++frame % 2 != 0) return;
        Record();
        var s = tile.style;
        switch (stage)
        {
            case 1: s.animationPlayState = AnimationPlayState.Running; s.opacity = .5f; break;
            case 2: s.unityAnimationClip = second; break;
            case 3: s.animationNames = StyleKeyword.Null; s.animationPlayStates = StyleKeyword.Null; break;
            case 4:
                s.transitionDelay = StyleKeyword.Null;
                s.transitionDuration = StyleKeyword.Null;
                s.transitionProperty = StyleKeyword.Null;
                s.transitionTimingFunction = StyleKeyword.Null;
                break;
            case 5:
                s.animationDuration = StyleKeyword.Null;
                s.animationDelay = StyleKeyword.Null;
                s.animationDirection = StyleKeyword.Null;
                s.animationIterationCount = StyleKeyword.Null;
                break;
            case 6:
                Destroy(first); Destroy(second);
                complete = true;
                break;
        }
    }
}
