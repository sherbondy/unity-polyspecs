using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.UIElements.Experimental;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ZirconTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[2048];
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
    VisualElement tile;
    int tick, completed;

    void NoteColor(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }

    void Record(StyleValues v)
    {
        NoteColor(v.borderColor); NoteColor(v.backgroundColor);
        Note(v.borderLeftWidth); Note(v.borderTopWidth); Note(v.borderRightWidth); Note(v.borderBottomWidth);
        Note(v.borderTopLeftRadius); Note(v.borderTopRightRadius); Note(v.borderBottomLeftRadius); Note(v.borderBottomRightRadius);
        Note(v.flexGrow); Note(v.flexShrink); Note(v.opacity);
        End();
    }

    void Start()
    {
        tile = new VisualElement();
        board.rootVisualElement.Add(tile);
        var s = tile.style;
        s.width = 120; s.height = 96;
        s.borderTopWidth = 2; s.borderBottomWidth = 4;
        s.borderLeftWidth = 4; s.borderRightWidth = 6;
        s.borderLeftColor = Color.red; s.borderRightColor = Color.yellow;
        s.borderTopLeftRadius = 4; s.borderBottomRightRadius = 8;
        s.backgroundColor = Color.blue; s.opacity = 1;
    }

    void Update()
    {
        if (complete || ++tick < 4) return;
        var origin = new StyleValues();
        var beforeRead = origin;
        beforeRead.borderTopWidth = 1;
        Check(origin.borderTopWidth == 0, "lazy storage");
        var copy = origin;
        copy.borderTopWidth = 4; copy.borderColor = Color.red;
        copy.flexGrow = 2; copy.flexShrink = 3;
        Check(origin.borderTopWidth == 4, "shared collection");
        Record(origin);
        Record(beforeRead);
        var goal = new StyleValues {
            borderColor = Color.blue, backgroundColor = Color.red, opacity = .5f,
            borderLeftWidth = 12, borderRightWidth = 8, borderTopWidth = 6, borderBottomWidth = 8,
            borderTopLeftRadius = 16, borderTopRightRadius = 12, borderBottomLeftRadius = 12, borderBottomRightRadius = 8
        };
        var animation = tile.experimental.animation.Start(goal, 1000).KeepAlive();
        animation.OnCompleted(() => completed++);
        Note(animation.isRunning);
        Note(animation.initialValue != null); Note(animation.interpolator != null);
        Note(animation.valueUpdated != null);
        Check(animation.valueUpdated != null && animation.interpolator != null, "exposed delegates");
        End();
        var start = animation.from;
        Record(start);
        goal.borderLeftWidth = 16;
        Record(animation.to);
        var frame = animation.interpolator(start, animation.to, .5f);
        Record(frame);
        animation.valueUpdated(tile, frame);
        var s = tile.style;
        NoteColor(s.borderLeftColor.value); NoteColor(s.borderTopColor.value);
        NoteColor(s.borderRightColor.value); NoteColor(s.borderBottomColor.value);
        Note(s.borderLeftWidth.value); Note(s.borderTopWidth.value); Note(s.borderRightWidth.value); Note(s.borderBottomWidth.value);
        Note(s.borderTopLeftRadius.value.value); Note(s.borderBottomRightRadius.value.value);
        Check(s.borderLeftWidth.value == 10 && s.borderTopLeftRadius.value.value == 10, "border interpolation");
        End();
        animation.Stop();
        Note(completed); Note(animation.isRunning); Note(animation.autoRecycle);
        Check(completed == 1, "stop callback");
        animation.Recycle();
        End();

        float shown = 0;
        var scalar = tile.experimental.animation.Start(2f, 18f, 800, (_, v) => shown = v).KeepAlive();
        Note(scalar.initialValue(tile));
        scalar.initialValue = _ => 6;
        Note(scalar.from);
        scalar.valueUpdated(tile, scalar.interpolator(scalar.from, scalar.to, .25f));
        Note(shown);
        Check(shown == 9, "lazy initial delegate");
        scalar.Stop(); scalar.Recycle();
        End();
        var invalid = tile.experimental.animation.Start(new StyleValues { left = 1 }, new StyleValues { right = 3 }, 500).KeepAlive();
        bool rejected = false;
        try { var unused = invalid.interpolator(invalid.from, invalid.to, .5f); }
        catch (ArgumentException) { rejected = true; }
        Note(rejected);
        Check(rejected, "mismatched style properties");
        invalid.Stop(); invalid.Recycle();
        End();
        complete = true;
    }
}
