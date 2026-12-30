using System;
using UnityEngine;
using UnityEngine.UIElements;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class VitrineTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[3500];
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
    VisualElement swatch;
    int tick;
    readonly List<FilterFunction> stack = new List<FilterFunction>();

    void Param(FilterParameter p)
    {
        Note((int)p.type);
        Note(p.floatValue);
        var c = p.colorValue;
        Note(c.r); Note(c.g); Note(c.b); Note(c.a);
    }
    void Read(FilterFunction function)
    {
        Note((int)function.type);
        Note(function.parameterCount);
        Note(function.customDefinition == null);
        for (int i = 0; i < function.parameterCount; i++) Param(function.GetParameter(i));
    }
    void Inline(StyleList<FilterFunction> inline)
    {
        Note((int)inline.keyword);
        Note(inline.value == null);
        if (inline.value == null) return;
        Note(inline.value.Count);
        foreach (var filter in inline.value) Read(filter);
    }
    void Result(IEnumerable<FilterFunction> functions)
    {
        Note(functions == null);
        if (functions == null) return;
        int n = 0;
        foreach (var f in functions) { Read(f); n++; }
        Note(n);
    }
    void Observe()
    {
        Inline(swatch.style.filter); Inline(swatch.style.backdropFilter);
        Result(swatch.resolvedStyle.filter); Result(swatch.resolvedStyle.backdropFilter);
        Check(swatch.panel != null, "Attached");
        End();
    }
    static FilterFunction One(FilterFunctionType kind, float value)
    {
        var f = new FilterFunction(kind);
        f.AddParameter(new FilterParameter(value));
        return f;
    }
    void Start()
    {
        var p = new FilterParameter(.375f);
        var c = new FilterParameter(new Color(.2f,.4f,.8f,.5f));
        Param(p); Param(c);
        p.colorValue = Color.yellow;
        Param(p);
        p.type = FilterParameterType.Color;
        Param(p); Note(p.Equals(c)); Note(p.Equals(p));
        p.floatValue = -1.5f;
        Param(p); Note(p.ToString() == p.colorValue.ToString());
        var effect = new FilterFunction(FilterFunctionType.DropShadow);
        effect.AddParameter(new FilterParameter(3));
        effect.AddParameter(new FilterParameter(-2));
        effect.AddParameter(new FilterParameter(4.5f));
        effect.AddParameter(c);
        Read(effect);
        var other = effect;
        other.SetParameter(3, p);
        Read(effect); Read(other);
        Check(!effect.Equals(other), "Independent value copies");
        other.ClearParameters();
        other.type = FilterFunctionType.Sepia;
        Read(other);
        int failures = 0;
        try { effect.AddParameter(c); } catch (System.ArgumentOutOfRangeException) { failures++; }
        try { effect.SetParameter(-1,c); } catch (System.ArgumentOutOfRangeException) { failures++; }
        try { other.GetParameter(0); } catch (System.ArgumentOutOfRangeException) { failures++; }
        try { new FilterFunction((FilterFunctionDefinition)null); } catch (System.ArgumentNullException) { failures++; }
        Note(failures);
        Check(failures == 4, "Filter bounds");
        End();

        swatch = new VisualElement();
        swatch.style.width = 120; swatch.style.height = 72;
        swatch.style.backgroundColor = new Color(.125f,.75f,.5f,1);
        board.rootVisualElement.Add(swatch);
        Observe();
        stack.Add(effect);
        stack.Add(One(FilterFunctionType.Grayscale,.5f));
        swatch.style.filter = new StyleList<FilterFunction>(stack);
        swatch.style.backdropFilter = new StyleList<FilterFunction>(new List<FilterFunction>{One(FilterFunctionType.Blur,3)});
        Observe();
    }
    void LateUpdate()
    {
        if (complete || ++tick < 3) return;
        Observe();
        switch(tick)
        {
            case 3: stack.Clear(); break;
            case 4:
                swatch.style.filter = StyleKeyword.None;
                swatch.style.backdropFilter = StyleKeyword.Null;
                break;
            case 5:
                swatch.style.filter = new StyleList<FilterFunction>(new List<FilterFunction>());
                swatch.style.backdropFilter = StyleKeyword.Initial;
                break;
            case 6:
                swatch.style.filter = StyleKeyword.Null;
                swatch.style.backdropFilter = StyleKeyword.None;
                break;
            case 7: complete = true; break;
        }
    }
}
