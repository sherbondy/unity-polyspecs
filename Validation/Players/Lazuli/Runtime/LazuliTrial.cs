using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using Measure = UnityEngine.UIElements.VisualElement.MeasureMode;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LazuliTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[18];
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

    public Font sourceFont;
    Label text;
    readonly string[] entries = { "WWW www", "11......W", "oo iiii ii", "2 4 6 8 10",
        "1  23  456   789", "Fish and\nchips", "100 %   + details", "Gu\u0308nter 007", "same same same" };
    void Start()
    {
        text = new Label(entries[0]);
        board.rootVisualElement.Add(text);
        var s = text.style;
        s.unityFont = sourceFont;
        s.unityFontDefinition = FontDefinition.FromFont(sourceFont);
        s.width = 180; s.height = 100;
        s.whiteSpace = WhiteSpace.NoWrap;
        s.overflow = Overflow.Hidden;
        s.textOverflow = TextOverflow.Ellipsis;
        Apply();
    }
    void Apply()
    {
        var s = text.style;
        s.fontSize = stage < 9 ? 16 : 21;
        s.unityFontStyleAndWeight = stage < 9 ? FontStyle.Normal : FontStyle.Bold;
        s.unityTextOverflowPosition = (TextOverflowPosition)(stage % 3);
        s.wordSpacing = stage % 9 < 3 ? 0 : 4;
        s.letterSpacing = stage % 9 < 3 ? 0 : stage % 9 < 6 ? -1f : 2.75f;
    }
    void Update()
    {
        if (complete || ++frame % 2 != 0) return;
        Check(text.layout.height > 0 && text.layout.width > 0, "Sign layout");
        Note((int)text.resolvedStyle.unityTextOverflowPosition);
        Note((int)text.resolvedStyle.unityFontStyleAndWeight);
        Note(text.resolvedStyle.letterSpacing);
        Note(text.resolvedStyle.wordSpacing);
        float[] widths = { 22, 30, 43, 62, 76, 80, 106, 132, 155 };
        foreach (var value in entries)
        {
            foreach (float width in widths)
            {
                var fit = text.MeasureTextSize(value, width, Measure.AtMost, float.NaN, Measure.Undefined);
                Note(fit);
                Check(fit.y > 0 && fit.x > 0 && fit.x <= width, "Measured sign");
            }
        }
        End();
        if (stage == sections.Length) complete = true;
        else Apply();
    }
}
