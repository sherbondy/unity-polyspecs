using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PenmanshipTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[4500];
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
    TextField field;
    int tick;

    void Start()
    {
        field = new TextField("Title") { multiline = true, value = "Open gate. élan\nGo  now!" };
        field.style.width = 342;
        field.style.height = 134;
        field.style.fontSize = 15;
        board.rootVisualElement.Add(field);
    }

    void Mark(ITextSelection mark)
    {
        Note(mark.cursorIndex);
        Note(mark.selectIndex);
        Note(mark.HasSelection());
        Note(field.cursorIndex == mark.cursorIndex);
        Note(field.selectIndex == mark.selectIndex);
    }

    void Navigate(ITextSelection mark, int where)
    {
        mark.SelectRange(where, where);
        Mark(mark);
        mark.MoveToStartOfNextWord(); Mark(mark);
        mark.MoveToEndOfPreviousWord(); Mark(mark);
        mark.MoveWordForward(); Mark(mark);
        mark.MoveWordBackward(); Mark(mark);
        mark.MoveForward(); Mark(mark);
        mark.MoveBackward(); Mark(mark);
        mark.MoveToParagraphEnd(); Mark(mark);
        mark.MoveToParagraphStart(); Mark(mark);
        Check(field.value.Length == field.text.Length, "navigation changed the value");
    }

    void Options(ITextSelection mark)
    {
        Note(mark != null); Note(field.textSelection == mark);
        Note(mark.isSelectable); Note(mark.selectAllOnFocus); Note(mark.selectAllOnMouseUp);
        Note(mark.doubleClickSelectsWord); Note(mark.tripleClickSelectsLine);
        Note(field.doubleClickSelectsWord); Note(field.tripleClickSelectsLine);
        Note(field.emojiFallbackSupport); Note(field.textEdition.hideSoftKeyboard);
        Note(field.hideSoftKeyboard); Note(field.touchScreenKeyboard == null);
        Note(field.textEdition.touchScreenKeyboard == null);
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        var mark = field.textSelection;
        if (tick == 6)
        {
            Options(mark);
            mark.doubleClickSelectsWord = false;
            field.tripleClickSelectsLine = false;
            field.emojiFallbackSupport = false;
            field.hideSoftKeyboard = true;
            Options(mark);
            Check(!field.doubleClickSelectsWord && !mark.tripleClickSelectsLine, "selection policy");
            End();
            field.hideSoftKeyboard = false;
            mark.SelectRange(1, 4); Mark(mark);
            mark.MoveForward(); Mark(mark);
            mark.SelectRange(4, 1); Mark(mark);
            mark.MoveBackward(); Mark(mark);
            mark.SelectAll(); Mark(mark);
            mark.SelectNone(); Mark(mark);
            mark.SelectRange(12, 14); mark.MoveToStartOfNextWord(); Mark(mark);
            mark.SelectRange(12, 14); mark.MoveToEndOfPreviousWord(); Mark(mark);
            End();
            for (int i = 0; i <= field.value.Length; ++i) Navigate(mark, i);
            End();
            field.SetValueWithoutNotify("I \U0001F680 go\n\né\u0301, 風。");
        }
        if (tick == 11)
        {
            for (int i = 0; i <= field.value.Length; ++i) Navigate(mark, i);
            End();
            field.SetValueWithoutNotify("");
        }
        if (tick == 16)
        {
            Navigate(mark, 0); End();
            field.value = "abc";
            mark.SelectRange(-2, 8); Mark(mark);
            mark.isSelectable = false;
            Note(mark.isSelectable);
            Mark(mark);
            mark.isSelectable = true;
            Mark(mark);
            Check(field.value == "abc", "value");
            End();
            complete = true;
        }
    }
}
