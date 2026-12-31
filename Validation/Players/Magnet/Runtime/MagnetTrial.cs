using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Phase = UnityEngine.InputSystem.TouchPhase;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MagnetTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[800];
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

    sealed class Drag : PointerManipulator
    {
        public int attached, detached, starts, drops, gains, losses, pointer = -1;
        public Vector2 down, offset, delta;
        public bool held, allowed;
        public Drag()
        {
            activators.Add(new ManipulatorActivationFilter { button = UnityEngine.UIElements.MouseButton.LeftMouse });
        }

        protected override void RegisterCallbacksOnTarget()
        {
            target.RegisterCallback<PointerDownEvent>(Begin);
            target.RegisterCallback<PointerMoveEvent>(Move);
            target.RegisterCallback<PointerUpEvent>(Drop);
            target.RegisterCallback<PointerCaptureEvent>(Gain);
            target.RegisterCallback<PointerCaptureOutEvent>(Lose);
            attached++;
        }
        protected override void UnregisterCallbacksFromTarget()
        {
            target.UnregisterCallback<PointerDownEvent>(Begin);
            target.UnregisterCallback<PointerMoveEvent>(Move);
            target.UnregisterCallback<PointerUpEvent>(Drop);
            target.UnregisterCallback<PointerCaptureEvent>(Gain);
            target.UnregisterCallback<PointerCaptureOutEvent>(Lose);
            detached++;
        }
        void Begin(PointerDownEvent e)
        {
            if (held || !CanStartManipulation(e)) return;
            starts++;
            pointer = e.pointerId;
            down = e.position;
            offset = e.localPosition;
            delta = Vector2.zero;
            target.CapturePointer(pointer);
            held = target.HasPointerCapture(pointer);
            e.StopPropagation();
        }
        void Move(PointerMoveEvent e)
        {
            if (!held || pointer != e.pointerId) return;
            delta = (Vector2)e.position - down;
            target.style.translate = new Translate(delta.x, delta.y, 0);
        }
        void Drop(PointerUpEvent e)
        {
            if (!held || !CanStopManipulation(e)) return;
            allowed = target.HasPointerCapture(e.pointerId);
            if (allowed && delta.x >= 90f) drops++;
            target.ReleasePointer(pointer);
            held = false;
        }
        void Gain(PointerCaptureEvent e) { if (pointer == e.pointerId) gains++; }
        void Lose(PointerCaptureOutEvent e)
        {
            if (pointer != e.pointerId) return;
            held = false;
            losses++;
        }
    }

    Drag drag;
    Touchscreen panel;
    VisualElement a, b;
    int tick, bubbles;
    VisualElement Tile(int top)
    {
        var element = new VisualElement();
        element.style.position = Position.Absolute;
        element.style.left = 40;
        element.style.top = top;
        element.style.width = 90;
        element.style.height = 72;
        element.style.backgroundColor = Color.blue;
        board.rootVisualElement.Add(element);
        return element;
    }
    void Start()
    {
        panel = InputSystem.AddDevice<Touchscreen>();
        a = Tile(50);
        b = Tile(175);
        board.rootVisualElement.RegisterCallback<PointerDownEvent>(e => bubbles++);
        drag = new Drag();
        a.AddManipulator(drag);
    }
    void Touch(int x, int y, Phase phase) =>
        InputSystem.QueueStateEvent(panel, new TouchState { touchId = 7, position = new Vector2(x, Screen.height - y),
            phase = phase, pressure = 1f });

    void Snapshot()
    {
        Note(drag.attached); Note(drag.detached); Note(drag.target == a); Note(drag.target == b);
        Note(bubbles); Note(drag.starts); Note(drag.drops); Note(drag.gains); Note(drag.losses);
        Note(drag.held); Note(drag.allowed); Note(drag.pointer); Note(drag.down); Note(drag.offset); Note(drag.delta);
        Note(a.worldBound); Note(b.worldBound);
        if (drag.pointer >= 0)
        {
            Note(a.HasPointerCapture(drag.pointer)); Note(b.HasPointerCapture(drag.pointer));
        }
        else { Note(false); Note(false); }
        End();
    }

    void Update()
    {
        if (complete) return;
        switch (++tick)
        {
            case 5: Snapshot(); Touch(63, 67, Phase.Began); break;
            case 9: Snapshot(); Touch(212, 141, Phase.Moved); break;
            case 13: Snapshot(); Touch(241, 150, Phase.Moved); break;
            case 17: Snapshot(); Touch(241, 150, Phase.Ended); break;
            case 21:
                Snapshot();
                Check(drag.drops == 1 && !drag.held, "Drop outside the original bounds");
                a.RemoveManipulator(drag); b.AddManipulator(drag);
                break;
            case 25:
                Snapshot(); Touch(241, 150, Phase.Began); break;
            case 29: Snapshot(); Touch(241, 150, Phase.Ended); break;
            case 33:
                Snapshot();
                Check(drag.starts == 1 && bubbles == 1, "Detached target");
                Touch(79, 205, Phase.Began);
                break;
            case 37: Snapshot(); Touch(180, 193, Phase.Moved); break;
            case 41:
                Snapshot();
                Check(drag.held && b.HasPointerCapture(drag.pointer), "Second target");
                a.CapturePointer(drag.pointer);
                break;
            case 45: Snapshot(); Touch(310, 268, Phase.Moved); break;
            case 49: Snapshot(); Touch(310, 268, Phase.Ended); break;
            case 53:
                Snapshot();
                Check(!drag.held && drag.drops == 1, "Lost capture must not commit");
                b.RemoveManipulator(drag);
                break;
            case 57:
                Snapshot();
                Check(drag.target == null && drag.attached == 2 && drag.detached == 2, "Remove callbacks");
                complete = true;
                break;
        }
    }
}
