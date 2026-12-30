using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LeafletTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[1700];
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
    Label label;
    int tick;

    void Flags(TextElement line)
    {
        var selection = line.selection;
        Note(line.enableRichText); Note(line.emojiFallbackSupport); Note(line.parseEscapeSequences);
        Note(line.displayTooltipWhenElided); Note(line.focusable);
        Note(selection.isSelectable); Note(selection.selectAllOnFocus); Note(selection.selectAllOnMouseUp);
        Note(selection.doubleClickSelectsWord); Note(selection.tripleClickSelectsLine);
        Note(selection.HasSelection()); Note(selection.cursorIndex); Note(selection.selectIndex);
        Note(ReferenceEquals(line, selection)); Note(ReferenceEquals(line, line.experimental));
        Note(line.text.Length); Note(line.text.Contains("<b>")); Note(line.text.Contains("\\n"));
    }

    void Read(TextElement line)
    {
        int status = 0, len = -1;
        try { var parsed = line.parsedText; status = 1; len = parsed.Length; }
        catch (InvalidOperationException) { status = 2; }
        catch (NotImplementedException) { status = 3; }
        Note(status); Note(len);
    }

    void Move(ITextSelection mark)
    {
        Note(mark.cursorIndex); Note(mark.selectIndex); Note(mark.HasSelection());
    }

    void Start()
    {
        label = new Label("One <b>two</b>\\nThree.");
        var mark = label.selection;
        Flags(label);
        Read(label);
        mark.SelectRange(1, 2);
        Move(mark);
        Check(!mark.HasSelection(),"disabled");
        End();
        label.style.width = 352;
        label.style.height = 65;
        label.style.fontSize = 14;
        board.rootVisualElement.Add(label);
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        var mark = label.selection;
        if (tick == 6)
        {
            Flags(label); Read(label);
            Note((int)label.resolvedStyle.unityTextGenerator);
            Check(label.panel != null,"attached");
            End();
            mark.isSelectable = true;
            label.parseEscapeSequences = true;
            label.emojiFallbackSupport = false;
            label.displayTooltipWhenElided = false;
            mark.doubleClickSelectsWord = false;
            mark.tripleClickSelectsLine = false;
            label.MarkDirtyText();
        }
        if (tick == 10)
        {
            Flags(label); Read(label);
            mark.SelectRange(1, 5); Move(mark);
            mark.MoveForward(); Move(mark);
            mark.SelectAll(); Move(mark);
            Check(mark.HasSelection(), "visible selection");
            mark.SelectNone(); Move(mark);
            End();
            label.experimental.SetRenderedText("Short");
            label.MarkDirtyText();
        }
        if (tick == 14)
        {
            Flags(label); Read(label);
            mark.SelectAll(); Move(mark);
            Check(label.text.Contains("Three"),"logical text");
            End();
            label.experimental.SetRenderedText(null);
            label.enableRichText = false;
            label.parseEscapeSequences = false;
            label.MarkDirtyText();
        }
        if (tick == 18)
        {
            Flags(label); Read(label);
            mark.SelectAll(); Move(mark);
            label.focusable = false;
            Flags(label); Move(mark);
            label.focusable = true;
            Move(mark);
            End();
            label.text = "Route 17: waiting\nfor train";
        }
        if (tick == 23)
        {
            mark.SelectRange(3, 3); Move(mark);
            mark.MoveWordForward(); Move(mark);
            mark.MoveToStartOfNextWord(); Move(mark);
            mark.MoveToParagraphEnd(); Move(mark);
            mark.MoveToParagraphStart(); Move(mark);
            mark.MoveToEndOfPreviousWord(); Move(mark);
            mark.SelectRange(11, 12);
            mark.MoveWordBackward(); Move(mark);
            End();
            mark.isSelectable = false;
            mark.SelectRange(1, 2);
            Flags(label); Move(mark);
            mark.isSelectable = true; Move(mark);
            mark.SelectRange(-1, int.MaxValue); Move(mark);
            Check(label.text.Length == 27, "stable text");
            End();
            complete = true;
        }
    }
}
