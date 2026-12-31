using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CitrineTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
    public float[] samples = new float[8192];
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
    public Font sourceFont;
    readonly string[] captions = {
        "a    bb c", "a bb c", "   a  b    ", "a  b\n a  b ", "same same same",
        "2 4 6 8 10", "100 %   + details", "1  23  456   789", "7 89"
    };
    readonly Label[] labels = new Label[9];
    void Start()
    {
        for (int i = 0; i < labels.Length; i++)
        {
            var label = labels[i] = new Label(captions[i]);
            board.rootVisualElement.Add(label);
            var style = label.style;
            style.unityFontDefinition = FontDefinition.FromFont(sourceFont);
            style.width = 274;
            style.height = 26;
            style.flexShrink = 0;
            style.unityTextAlign = TextAnchor.UpperLeft;
            style.whiteSpace = WhiteSpace.NoWrap;
            ITextSelection selection = label.selection;
            selection.isSelectable = true;
        }
        Apply();
    }

    void Apply()
    {
        foreach (var label in labels)
        {
            var style = label.style;
            style.fontSize = stage % 2 == 0 ? 16 : 21;
            style.unityFontStyleAndWeight = stage % 4 < 2 ? FontStyle.Normal : FontStyle.Bold;
            style.letterSpacing = stage < 4 ? 0f : stage < 8 ? -1f : stage < 12 ? 2.75f : -2.25f;
            style.wordSpacing = stage < 4 ? 0f : 4;
        }
    }

    void Update()
    {
        if (complete || ++frame % 3 != 0) return;
        foreach (var label in labels)
        {
            ITextSelection selection = label.selection;
            Check(label.layout.width > 0 && selection.isSelectable, "Selectable label");
            Note(label.text.Length);
            Note(label.MeasureTextSize(label.text, float.NaN, VisualElement.MeasureMode.Undefined, float.NaN, VisualElement.MeasureMode.Undefined));
            Note(label.MeasureTextSize(label.text, 106, VisualElement.MeasureMode.AtMost, float.NaN, VisualElement.MeasureMode.Undefined));
            for (int i = 0; i <= label.text.Length; i++)
                Note(selection.GetCursorPositionFromStringIndex(i));
        }
        End();
        if (stage == sections.Length) complete = true;
        else Apply();
    }
}
