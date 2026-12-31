using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.UIElements.Experimental;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OnyxTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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

    readonly VisualElement[] cells = new VisualElement[8];
    VisualElement grid;

    void Start()
    {
        grid = new VisualElement { name = "Build Menu" };
        board.rootVisualElement.Add(grid);
        var s = grid.style;
        s.display = DisplayStyle.Grid;
        s.width = 352; s.height = 216;
        s.rowGap = 4;
        s.columnGap = 6;
        s.justifyItems = Align.Stretch;
        s.alignItems = Align.Stretch;
        s.gridAutoFlow = GridAutoFlow.Row;
        s.gridTemplateColumns = new List<GridTrackSize> {
            GridTrackSize.Pixels(60), GridTrackSize.Fraction(1), GridTrackSize.Fraction(2) };
        s.gridTemplateRows = new List<GridTrackSize> {
            GridTrackSize.Pixels(40), GridTrackSize.Percent(25) };
        s.gridAutoRows = new List<GridTrackSize> { GridTrackSize.Pixels(28), GridTrackSize.Pixels(32) };
        s.gridAutoColumns = new List<GridTrackSize> { GridTrackSize.Pixels(48) };
        for (int i = 0; i < cells.Length; i++)
        {
            var c = cells[i] = new VisualElement { name = "Tool" + i };
            c.style.backgroundColor = new Color(.2f, .8f, .5f + i / 16f);
            grid.Add(c);
        }
        var a = cells[0].style;
        a.gridRowStart = GridLine.AtLine(1); a.gridRowEnd = GridLine.AtLine(3);
        a.gridColumnStart = GridLine.AtLine(2); a.gridColumnEnd = GridLine.Span(2);
        var b = cells[1].style;
        b.gridColumnEnd = GridLine.Span(2);
        b.justifySelf = Align.Center;
        b.width = 52;
    }

    void Lines(GridLine a)
    {
        Note(a.isAuto); Note(a.isLine); Note(a.isSpan);
        Note((int)a.placement);
        Note(a.isLine ? a.line : 0); Note(a.isSpan ? a.span : 0);
    }
    void Tracks(IEnumerable<GridTrackSize> items)
    {
        int n = 0;
        if (items != null) foreach (var t in items)
        {
            Note((int)t.minUnit); Note((int)t.maxUnit);
            Value(t.minValue); Value(t.maxValue);
            Note(t.isMinmax); Note(t.isFitContent); Note(t.isAutoFill); Note(t.isAutoFit);
            n++;
        }
        Note(n);
    }
    void Pixels(IEnumerable<float> items)
    {
        int n = 0;
        if (items != null) foreach (float t in items) { Value(t); n++; }
        Note(n);
    }
    void Record()
    {
        Note(grid.layout);
        var s = grid.style;
        var r = grid.resolvedStyle;
        Check(r.display == DisplayStyle.Grid, "Grid not active");
        Note((int)s.gridAutoFlow.value); Note((int)r.gridAutoFlow);
        Note((int)s.justifyItems.value); Note((int)r.justifyItems);
        Tracks(s.gridAutoRows.value); Tracks(s.gridAutoColumns.value);
        Tracks(r.gridAutoRows); Tracks(r.gridAutoColumns);
        Tracks(s.gridTemplateRows.value); Tracks(s.gridTemplateColumns.value);
        Pixels(r.gridTemplateRows); Pixels(r.gridTemplateColumns);
        foreach (var c in cells)
        {
            s = c.style; r = c.resolvedStyle;
            Note(c.layout); Note((int)s.justifySelf.value); Note((int)r.justifySelf);
            if (c == cells[0] || c == cells[1])
            {
                Lines(s.gridColumnStart.value); Lines(s.gridColumnEnd.value);
                Lines(s.gridRowStart.value); Lines(s.gridRowEnd.value);
                Lines(r.gridColumnStart); Lines(r.gridColumnEnd); Lines(r.gridRowStart); Lines(r.gridRowEnd);
            }
        }
        End();
    }

    void Update()
    {
        if (complete || ++frame % 2 != 0) return;
        Record();
        var s = grid.style;
        switch (stage)
        {
            case 1: s.gridAutoFlow = GridAutoFlow.RowDense; break;
            case 2: s.gridAutoFlow = GridAutoFlow.Column; break;
            case 3: s.gridAutoFlow = GridAutoFlow.ColumnDense; break;
            case 4:
                cells[0].style.gridColumnStart = GridLine.AtLine(-3);
                cells[0].style.gridColumnEnd = GridLine.AtLine(-1);
                cells[1].style.gridColumnEnd = GridLine.Auto;
                s.gridAutoFlow = GridAutoFlow.Row;
                break;
            case 5:
                s.gridTemplateColumns = new List<GridTrackSize> {
                    GridTrackSize.Minmax(GridTrackSize.Pixels(64), GridTrackSize.Fraction(1)),
                    GridTrackSize.FitContent(120, GridTrackSizeUnit.Pixel), GridTrackSize.Fraction(1) };
                break;
            case 6:
                cells[0].style.gridColumnStart = GridLine.Auto;
                cells[0].style.gridColumnEnd = GridLine.Auto;
                cells[0].style.gridRowStart = GridLine.Auto;
                cells[0].style.gridRowEnd = GridLine.Auto;
                s.gridTemplateRows = new List<GridTrackSize> { GridTrackSize.Auto(), GridTrackSize.MinContent(), GridTrackSize.MaxContent() };
                cells[2].style.height = 20;
                cells[4].style.height = 35;
                cells[7].style.height = 27;
                break;
            case 7:
                s.gridTemplateColumns = new List<GridTrackSize> {
                    GridTrackSize.RepeatAutoFill(GridTrackSize.Pixels(73)) };
                break;
            case 8:
                s.gridTemplateColumns = new List<GridTrackSize> {
                    GridTrackSize.RepeatAutoFit(GridTrackSize.Pixels(73)) };
                for (int j = 3; j < cells.Length; j++) cells[j].style.display = DisplayStyle.None;
                break;
            case 9:
                s.width = 220; s.columnGap = 16;
                cells[4].style.display = DisplayStyle.Flex;
                break;
            case 10: complete = true; break;
        }
    }
}
