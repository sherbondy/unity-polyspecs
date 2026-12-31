using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.UIElements.Experimental;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TourmalineTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    VisualElement deck;
    readonly VisualElement[] rows = new VisualElement[13];

    void Start()
    {
        deck = new VisualElement { name = "Map" };
        board.rootVisualElement.Add(deck);
        var s = deck.style;
        s.width = 331; s.height = 173;
        s.borderTopWidth = 3; s.borderBottomWidth = 5; s.borderLeftWidth = 4; s.borderRightWidth = 6;
        s.paddingTop = 13; s.paddingBottom = 9; s.paddingLeft = 17; s.paddingRight = 5;
        s.justifyContent = Justify.SpaceBetween; s.alignItems = Align.FlexEnd; s.alignContent = Align.FlexEnd;
        s.rowGap = 7; s.columnGap = 3;
        for (int i = 0; i < rows.Length; i++)
        {
            var c = rows[i] = new VisualElement { name = "Row" + i };
            deck.Add(c);
            var style = c.style;
            style.width = 72 - i % 4 * 3; style.height = 33 + i % 3 * 4;
            if (i % 3 == 2) style.alignSelf = Align.FlexStart;
            style.marginLeft = 2 * i; style.marginRight = 4 - i; style.marginTop = 7 - i; style.marginBottom = 5 + i % 4;
            style.borderTopLeftRadius = i * 4;
            style.borderTopRightRadius = Length.Percent(4 + 8 * i);
            style.backgroundColor = new Color(.15f + i / 24f, .5f, .65f, .75f);
            if (i >= 6) style.position = Position.Absolute;
            switch (i)
            {
                case 1: case 7: style.left = Length.Percent(8); style.top = -7; break;
                case 2: case 8: style.right = -8; style.bottom = Length.Percent(7); break;
                case 3: case 9:
                    style.top = 7; style.right = 32; style.bottom = 5; style.left = 4; break;
                case 4: case 10: style.left = Length.Percent(25); style.top = Length.Percent(50); break;
                case 5:
                    style.bottom = 8; style.left = -4; style.flexGrow = 1; break;
                case 11:
                    style.left = 14; style.top = 12;
                    style.right = Length.Percent(50); style.bottom = Length.Percent(25);
                    style.width = StyleKeyword.Auto; style.height = StyleKeyword.Auto; break;
                case 12:
                    style.left = StyleKeyword.Auto; style.top = StyleKeyword.Auto;
                    style.right = Length.Percent(20); style.bottom = Length.Percent(40); break;
            }
        }
        Apply();
    }

    void Apply()
    {
        var s = deck.style;
        s.flexDirection = (FlexDirection)(stage % 4);
        s.flexWrap = (Wrap)(stage / 4);
    }

    void Update()
    {
        if (complete || ++frame % 2 != 0) return;
        Check(deck.layout.width > 0 && deck.layout.height > 0, "Missing panel");
        var settings = deck.resolvedStyle;
        Note((int)settings.flexDirection); Note((int)settings.flexWrap);
        Check((int)settings.flexDirection == stage % 4 && (int)settings.flexWrap == stage / 4, "Line direction");
        foreach (var row in rows)
        {
            var p = row.resolvedStyle;
            Note(row.layout);
            Value(p.left); Value(p.top); Value(p.right); Value(p.bottom);
            Value(p.borderTopLeftRadius); Value(p.borderTopRightRadius);
        }
        End();
        if (stage == sections.Length) complete = true;
        else Apply();
    }
}
