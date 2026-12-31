using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class HeliodorTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[18];
    public float[] samples = new float[4200];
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
    readonly string[] captions = { "Map of the sky", "Windswept", "city 24", "Office" };
    readonly Label[] labels = new Label[4];

    void Start()
    {
        for (int i = 0; i < labels.Length; i++)
        {
            var label = labels[i] = new Label(captions[i]);
            board.rootVisualElement.Add(label);
            var style = label.style;
            style.unityFontDefinition = FontDefinition.FromFont(sourceFont);
            style.fontSize = 24;
            style.width = 95;
            style.height = 50;
            style.paddingLeft = 6;
            style.paddingRight = 3;
            style.whiteSpace = WhiteSpace.NoWrap;
            style.overflow = Overflow.Hidden;
            style.textOverflow = TextOverflow.Ellipsis;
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
            style.unityTextAlign = (TextAnchor)(stage % 3);
            style.unityTextOverflowPosition = (TextOverflowPosition)(stage / 3 % 3);
            style.letterSpacing = stage < 9 ? 0f : .75f;
        }
    }

    void Update()
    {
        if (complete || ++frame % 3 != 0) return;
        foreach (var label in labels)
        {
            ITextSelection selection = label.selection;
            Check(label.layout.width > 0 && selection.isSelectable, "Selectable label");
            Note(label.isElided);
            Note((int)label.resolvedStyle.unityTextOverflowPosition);
            Note((int)label.resolvedStyle.unityTextAlign);
            Note(label.contentRect);
            for (int i = 0; i <= label.text.Length; i++)
                Note(selection.GetCursorPositionFromStringIndex(i));
            selection.SelectRange(1, label.text.Length - 1);
            Note(selection.cursorIndex);
            Note(selection.selectIndex);
            Note(selection.cursorPosition);
        }
        End();
        if (stage == sections.Length) complete = true;
        else Apply();
    }
}
