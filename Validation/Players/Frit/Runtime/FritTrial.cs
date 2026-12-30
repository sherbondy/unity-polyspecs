using System;
using UnityEngine;
using UnityEngine.UIElements;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FritTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    public StyleSheet sheet;
    void Start()
    {
        swatch = new VisualElement();
        swatch.style.width = 120; swatch.style.height = 72;
        swatch.style.backgroundColor = new Color(.125f,.75f,.5f,1);
        board.rootVisualElement.Add(swatch);
        swatch.styleSheets.Add(sheet);
    }
    void Change()
    {
        switch(stage)
        {
            case 0: swatch.AddToClassList("washed"); break;
            case 1: swatch.AddToClassList("shifted"); break;
            case 2:
                stack.Add(One(FilterFunctionType.Blur,3));
                swatch.style.filter = new StyleList<FilterFunction>(stack);
                stack.Clear();
                break;
            case 3: swatch.RemoveFromClassList("shifted"); break;
            case 4: swatch.style.filter = StyleKeyword.Null; break;
            case 5: swatch.AddToClassList("curtain"); break;
            case 6: swatch.styleSheets.Remove(sheet); break;
            case 7: swatch.styleSheets.Add(sheet); break;
            case 8: swatch.ClearClassList(); break;
        }
    }
    void Update()
    {
        if (complete) return;
        if (tick==0) { Change(); tick=3; return; }
        if (--tick>0) return;
        Observe();
        complete = stage==sections.Length;
    }
}
