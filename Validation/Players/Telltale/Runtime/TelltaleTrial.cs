using System;
using System.Collections.Generic;
using UnityEngine;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TelltaleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    // Idle-frame contract for switching between a text prompt and controls.
    // The test runner supplies no user input. Do not mix in real pointer events.
    IMECompositionMode priorMode;
    Vector2 priorCursor;
    bool priorMulti, priorMouse;

    void Start()
    {
        priorMode = Input.imeCompositionMode;
        priorCursor = Input.compositionCursorPos;
        priorMulti = Input.multiTouchEnabled;
        priorMouse = Input.simulateMouseWithTouches;
    }

    static int ReadPastEnd(int index)
    {
        try { Input.GetTouch(index); return 0; }
        catch (ArgumentOutOfRangeException) { return 1; }
        catch (ArgumentException) { return 2; }
        catch (IndexOutOfRangeException) { return 3; }
        catch (UnityException) { return 4; }
        catch (Exception) { return 5; }
    }

    void Update()
    {
        if (complete) return;
        var mode = (IMECompositionMode)(stage % 3);
        Input.imeCompositionMode = mode;
        Input.compositionCursorPos = new Vector2(stage * 7.25f, stage * 1.5f);
        Input.multiTouchEnabled = (stage & 1) != 0;
        Input.simulateMouseWithTouches = (stage & 2) != 0;
        Note((int)Input.imeCompositionMode);
        Note(Input.compositionCursorPos);
        Note(Input.imeIsSelected);
        Note(Input.compositionString.Length);
        Note(Input.inputString.Length);
        Note(Input.anyKey);
        Note(Input.GetKeyUp(KeyCode.Space));
        Note(Input.GetKeyUp("space"));
        Note(Input.GetButtonUp("Jump"));
        Note(Input.GetMouseButton(0));
        Note(Input.GetMouseButtonUp(0));
        Note(Input.mouseScrollDelta);
        Note(Input.multiTouchEnabled);
        Note(Input.simulateMouseWithTouches);
        Check(!Input.touchPressureSupported || Input.touchSupported, "Pressure needs a touch source");
        var contacts = Input.touches;
        Note(contacts.Length);
        Check(Input.touchCount == contacts.Length, "Inconsistent contact count");
        var finger = contacts.Length == 0 ? default : Input.GetTouch(0);
        Note(finger.position);
        Note(finger.deltaPosition);
        Note((int)finger.phase);
        Note(finger.fingerId);
        int under = ReadPastEnd(-1), over = ReadPastEnd(contacts.Length);
        Note(under);
        Note(over);
        Check(under != 0 && over != 0, "Invalid touch index accepted");
        End();
        if (stage == sections.Length)
        {
            Input.imeCompositionMode = priorMode;
            Input.compositionCursorPos = priorCursor;
            Input.multiTouchEnabled = priorMulti;
            Input.simulateMouseWithTouches = priorMouse;
            complete = true;
        }
    }
}
