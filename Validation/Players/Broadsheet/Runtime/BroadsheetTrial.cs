using System;
using UnityEngine;
using L = UnityEngine.GUILayout;
using U = UnityEngine.GUILayoutUtility;

// The player owns the reference. Record control bounds in the active GUI
// group on repaint so layout events and OS pointer movement cannot add rows.
public sealed class BroadsheetTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    int tick;
    bool repaint;
    void Update()
    {
        if (!complete && ++tick > 90) failure = "Missing GUI repaint";
    }
    void Record(float value) { if (repaint) samples[count++] = value; }
    void Check(bool ok)
    {
        if (!repaint) return;
        if (!ok) throw new Exception("Invalid control geometry");
        checks++;
        Record(ok ? 1 : 0);
    }
    void Read()
    {
        if (!repaint) return;
        var r = U.GetLastRect();
        Check(r.width >= 0 && r.height >= 0);
        Record(r.x); Record(r.y); Record(r.width); Record(r.height);
    }
    void Edges(RectOffset e)
    {
        Record(e.left); Record(e.right); Record(e.top); Record(e.bottom);
    }
    void Style(GUIStyle style)
    {
        Record(style.stretchWidth ? 1 : 0); Record(style.stretchHeight ? 1 : 0);
        Record(style.fixedWidth); Record(style.fixedHeight);
        Record((int)style.alignment); Record((int)style.clipping);
        Record(style.fontSize); Record(style.lineHeight);
        Record(style.richText ? 1 : 0); Record(style.wordWrap ? 1 : 0);
        Edges(style.border); Edges(style.margin); Edges(style.padding); Edges(style.overflow);
    }
    void OnGUI()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        repaint = Event.current.type == EventType.Repaint;
        if (!repaint && Event.current.type != EventType.Layout) return;
        // Keep the entire sheet in one repaint. A Mac with its display
        // asleep can stop issuing drawables after the first few frames.
        for (int row = 0; row < sections.Length; ++row) DrawBand(row);
        if (repaint) complete = stage == sections.Length;
    }
    void DrawBand(int row)
    {
        var g = GUI.skin;
        var group = new GUIStyle { padding = new RectOffset(4, 6, 8, 10), margin = new RectOffset(1, 2, 3, 4) };
        var first = new GUIStyle { margin = new RectOffset(2, 7, 3, 11) };
        var next = new GUIStyle { margin = new RectOffset(5, 13, 9, 17) };
        L.BeginArea(new Rect(30, 40, 300, 340), row == 7 ? group : GUIStyle.none);
        if (row < 2)
        {
            if (row == 0)
            {
                Style(GUIStyle.none); Style(new GUIStyle());
                Style(g.box); Style(g.button); Style(g.toggle); Style(g.label);
                Style(g.window); Style(g.textField); Style(g.textArea); Style(g.scrollView);
            }
            else
            {
                Style(g.horizontalSlider); Style(g.verticalSlider);
                Style(g.horizontalSliderThumb); Style(g.verticalSliderThumb);
                Style(g.horizontalScrollbar); Style(g.verticalScrollbar);
                Style(g.horizontalScrollbarThumb); Style(g.verticalScrollbarThumb);
                Style(g.horizontalScrollbarLeftButton); Style(g.verticalScrollbarDownButton);
            }
            Check(g.button == g.GetStyle("button"));
        }
        else if (row < 4)
        {
            if (row == 2) L.BeginVertical(); else L.BeginHorizontal();
            var options = new[] { L.Width(84), L.Height(24) };
            L.Button("Open", options); Read();
            L.Label("Draft", options); Read();
            L.Toggle(true, "On", options); Read();
            L.TextField("edit", options); Read();
            L.Box("Info", options); Read();
            if (row == 2) L.EndVertical(); else L.EndHorizontal();
            Read();
        }
        else if (row < 10)
        {
            bool across = row % 2 == 0;
            var frame = row == 6 || row == 9 ? group : GUIStyle.none;
            if (across) L.BeginHorizontal(frame, L.Width(252), L.Height(123));
            else L.BeginVertical(frame, L.Width(252), L.Height(123));
            L.Label("one", first, L.Width(47), L.Height(21)); Read();
            if (row == 6 || row == 7) L.Space(12);
            if (row >= 8) L.FlexibleSpace();
            L.Label("two", next, L.Width(51), L.Height(25)); Read();
            if (across) L.EndHorizontal(); else L.EndVertical();
            Read();
            L.Label("three", first, L.Width(55), L.Height(26)); Read();
        }
        else if (row == 10)
        {
            L.BeginVertical();
            L.HorizontalSlider(.5f, 0, 1); Read();
            L.VerticalSlider(.5f, 0, 1); Read();
            L.HorizontalScrollbar(.5f, .1f, 0, 1); Read();
            L.VerticalScrollbar(.5f, .1f, 0, 1); Read();
            L.EndVertical(); Read();
        }
        else
        {
            int width = row == 11 ? 107 : row == 12 ? 157 : 220;
            L.BeginHorizontal(L.Width(width), L.Height(50));
            var a = U.GetRect(21, 51, 10, 20, first); Read();
            var b = U.GetRect(24, 70, 7, 19, next); Read();
            var c = U.GetRect(20, 36, 9, 10); Read();
            Check(a.xMax <= b.x && b.xMax <= c.x);
            L.EndHorizontal(); Read();
        }
        L.EndArea();
        if (!repaint) return;
        sections[stage++] = count;
    }
}
