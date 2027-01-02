using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.AR.Inputs;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using Phase = UnityEngine.InputSystem.TouchPhase;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-28000)]
public sealed class LodestarTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[47];
    public float[] samples = new float[3072];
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

    // The installed gesture controller consumes Enhanced Touch via the normal
    // Input System update. Only the raw contacts are provided by this test.
    public TouchscreenGestureInputLoader loader;
    public ScreenSpaceRayPoseDriver pointer;
    public XRRayInteractor ray;
    public ScreenSpaceSelectInput select;
    public ScreenSpaceRotateInput rotate;
    public ScreenSpacePinchScaleInput scale;
    public TouchscreenHoverFilter hover;
    TouchscreenGestureInputController controller;
    Touchscreen screen;
    InputSettings.UpdateMode previousMode;
    bool tapped, dragged, pinched, twisted, movedPair, began, released, movedRay, sawTwo;
    int tick;

    void Start()
    {
        previousMode = InputSystem.settings.updateMode;
        InputSystem.settings.updateMode = InputSettings.UpdateMode.ProcessEventsManually;
        screen = InputSystem.AddDevice<Touchscreen>();
        controller = InputSystem.GetDevice<TouchscreenGestureInputController>();
        Check(controller != null && controller.added, "XRI gesture input loader");
        // These are direct actions on the select reader rather than references
        // to an externally enabled input asset.
        select.tapStartPositionInput.inputAction.Enable();
        select.dragCurrentPositionInput.inputAction.Enable();
        select.pinchGapDeltaInput.inputAction.Enable();
        select.twistDeltaRotationInput.inputAction.Enable();
    }

    void Finger(int id, int x, int y, Phase phase)
    {
        InputSystem.QueueStateEvent(screen, new TouchState {
            touchId = id, phase = phase, position = new Vector2(x, y),
            pressure = phase == Phase.Ended || phase == Phase.Canceled ? 0f : 1f
        });
    }

    void Pair(int id, int x1, int y1, int x2, int y2, Phase phase)
    {
        Finger(id, x1, y1, phase);
        Finger(id + 1, x2, y2, phase);
    }

    void Update()
    {
        if (complete || controller == null) return;
        // Hold each completed gesture long enough to read its terminal state.
        switch (tick)
        {
            case 1: Finger(1, 268, 252, Phase.Began); break;
            case 2: Finger(1, 268, 252, Phase.Ended); break;
            case 6: Finger(2, 220, 280, Phase.Began); break;
            case 7: Finger(2, 310, 280, Phase.Moved); break;
            case 8: Finger(2, 396, 312, Phase.Moved); break;
            case 9: Finger(2, 464, 354, Phase.Moved); break;
            case 10: Finger(2, 464, 354, Phase.Ended); break;
            case 13: Pair(3, 300, 240, 460, 240, Phase.Began); break;
            case 14: Pair(3, 264, 240, 496, 240, Phase.Moved); break;
            case 15: Pair(3, 234, 240, 526, 240, Phase.Moved); break;
            case 16: Pair(3, 260, 240, 500, 240, Phase.Moved); break;
            case 17: Pair(3, 260, 240, 500, 240, Phase.Ended); break;
            case 20: Pair(5, 280, 300, 520, 300, Phase.Began); break;
            case 21: Pair(5, 296, 240, 504, 360, Phase.Moved); break;
            case 22: Pair(5, 340, 196, 460, 404, Phase.Moved); break;
            case 23: Pair(5, 400, 180, 400, 420, Phase.Moved); break;
            case 24: Pair(5, 400, 180, 400, 420, Phase.Ended); break;
            case 27: Pair(7, 240, 280, 400, 280, Phase.Began); break;
            case 28: Pair(7, 240, 312, 400, 312, Phase.Moved); break;
            case 29: Pair(7, 240, 350, 400, 350, Phase.Moved); break;
            case 30: Pair(7, 240, 392, 400, 392, Phase.Moved); break;
            case 31: Pair(7, 240, 392, 400, 392, Phase.Ended); break;
            case 34: Finger(9, 500, 310, Phase.Began); break;
            case 35: Finger(9, 500, 310, Phase.Canceled); break;
            case 38: loader.enabled = false; break;
            case 40: loader.enabled = true; break;
            case 42: Finger(10, 560, 344, Phase.Began); break;
            case 43: Finger(10, 560, 344, Phase.Ended); break;
        }
        InputSystem.Update();
        // Read the Enhanced Touch snapshot once per manual update. Its
        // active list is built lazily. The next before-update callback
        // should see this update's phases, including taps and cancellations.
        var touches = UnityEngine.InputSystem.EnhancedTouch.EnhancedTouchSupport.enabled
            ? UnityEngine.InputSystem.EnhancedTouch.Touch.activeTouches : default;
        Note(touches.Count);
        for (int i = 0; i < 2; ++i)
        {
            bool present = i < touches.Count;
            Note(present ? (int)touches[i].phase : -1);
            Note(present ? touches[i].screenPosition : Vector2.zero);
        }
    }

    void LateUpdate()
    {
        if (complete || controller == null) return;
        if (tick == 0)
        {
            Note(Screen.width);
            Note(Screen.height);
            Note(Screen.dpi);
        }
        bool linked = controller.added;
        Note(linked);
        Note(select.tapStartPositionInput.inputAction.controls.Count);
        Note(InputSystem.GetDevice<TouchscreenGestureInputController>() == controller);
        Note(select.ReadIsPerformed());
        Note(select.ReadWasPerformedThisFrame());
        Note(select.ReadWasCompletedThisFrame());
        Note(select.ReadValue());
        Note(ray.selectInput.ReadIsPerformed());
        Note(ray.selectInput.ReadWasPerformedThisFrame());
        Note(ray.selectInput.ReadWasCompletedThisFrame());
        Check(ray.selectInput.ReadIsPerformed() == select.ReadIsPerformed(), "Ray object reader");
        Note(hover.screenTouchCountInput.ReadValue());
        Note(rotate.ReadValue());
        Note(scale.ReadValue());
        Note(pointer.transform.localPosition);
        Note(pointer.transform.forward);
        began |= select.ReadWasPerformedThisFrame();
        released |= select.ReadWasCompletedThisFrame();
        movedRay |= Mathf.Abs(pointer.transform.forward.x) > .005f;
        if (linked)
        {
            var fingers = controller.fingerCount.ReadValue();
            var tap = controller.tapStartPosition.ReadValue();
            var drag = controller.dragDelta.ReadValue();
            var gap = controller.pinchGapDelta.ReadValue();
            var angle = controller.twistDeltaRotation.ReadValue();
            var both = controller.twoFingerDragDelta.ReadValue();
            Note(fingers); Note(tap);
            Note(controller.dragStartPosition.ReadValue());
            Note(controller.dragCurrentPosition.ReadValue());
            Note(drag);
            Note(controller.pinchStartPosition1.ReadValue());
            Note(controller.pinchStartPosition2.ReadValue());
            Note(controller.pinchGap.ReadValue());
            Note(gap);
            Note(controller.twistStartPosition1.ReadValue());
            Note(controller.twistStartPosition2.ReadValue());
            Note(angle);
            Note(controller.twoFingerDragStartPosition1.ReadValue());
            Note(controller.twoFingerDragStartPosition2.ReadValue());
            Note(controller.twoFingerDragCurrentPosition.ReadValue());
            Note(both);
            tapped |= tick < 6 && tap.x == 268;
            dragged |= tick >= 6 && tick < 13 && drag.sqrMagnitude > 0;
            pinched |= tick >= 13 && tick < 20 && Mathf.Abs(gap) > .1f;
            twisted |= tick >= 20 && tick < 27 && Mathf.Abs(angle) > .5f;
            movedPair |= tick >= 27 && tick < 34 && both.sqrMagnitude > 0;
            sawTwo |= fingers == 2;
        }
        End();
        if (tick == 39) Check(!linked && select.tapStartPositionInput.inputAction.controls.Count == 0, "Disconnect");
        if (++tick < sections.Length) return;
        Check(tapped, "Tap");
        Check(dragged, "Drag");
        Check(pinched, "Pinch");
        Check(twisted, "Twist");
        Check(movedPair, "Two finger drag");
        Check(sawTwo && began && released && movedRay, "Pose and select");
        Check(linked && controller.tapStartPosition.ReadValue().x == 560, "Reconnect");
        InputSystem.RemoveDevice(screen);
        InputSystem.settings.updateMode = previousMode;
        complete = true;
    }
}
