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
public sealed class SlidewayTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[36];
    public float[] samples = new float[2048];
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

    // Exercise the upstream page controller with the same queued contacts
    // on macOS and Lens. Only the screen coordinates are supplied here.
    Bagel.PageSwipe swipe;
    Touchscreen screen;
    VisualElement book, child, handle, other;
    int tick, drags, releases, permitted, pointer = -1;
    int childPresses, childReleases, gains, losses, cancelCount;
    bool enabledPages = true;
    float offset, releasedAt, speed;
    int horizontal, backward, zero, dragBubbles;
    long pressedAt, previousTime;
    bool timed = true, touch = true, primary = true;
    VisualElement RectOn(VisualElement parent, string id, int x, int w)
    {
        var box = new VisualElement { name = id };
        box.style.position = Position.Absolute;
        box.style.left = x;
        box.style.top = parent == board.rootVisualElement ? 40 : 0;
        box.style.width = w;
        box.style.height = 220;
        parent.Add(box);
        return box;
    }
    void Start()
    {
        screen = InputSystem.AddDevice<Touchscreen>();
        var root = board.rootVisualElement;
        book = RectOn(root, "chapters", 40, 440);
        child = RectOn(book, "page", 0, 300);
        handle = RectOn(book, "handle", 320, 100);
        other = RectOn(root, "other", 500, 140);
        handle.AddToClassList(Bagel.PageSwipe.noSwipeUssClassName);
        book.RegisterCallback<PointerDownEvent>(e => {
            pointer = e.pointerId;
            touch &= e.pointerType == UnityEngine.UIElements.PointerType.touch;
            primary &= e.isPrimary && e.button == 0;
            pressedAt = previousTime = e.timestamp;
        }, TrickleDown.TrickleDown);
        book.RegisterCallback<PointerMoveEvent>(e => {
            if (e.pointerId != pointer) return;
            timed &= e.timestamp >= previousTime;
            previousTime = e.timestamp;
        }, TrickleDown.TrickleDown);
        book.RegisterCallback<PointerMoveEvent>(e => {
            if (stage != 34 || !swipe.isDragging || e.pointerId != pointer || cancelCount != 0) return;
            using (var cancel = PointerCancelEvent.GetPooled(e)) {
                cancel.target = book;
                book.SendEvent(cancel);
            }
        }, TrickleDown.TrickleDown);
        book.RegisterCallback<PointerMoveEvent>(e => {
            if (stage == 34 && e.pointerId == pointer) dragBubbles++;
        });
        book.RegisterCallback<PointerUpEvent>(e => {
            if (e.pointerId != pointer) return;
            timed &= e.timestamp >= previousTime && e.timestamp > pressedAt;
        }, TrickleDown.TrickleDown);
        child.RegisterCallback<PointerDownEvent>(e => childPresses++);
        child.RegisterCallback<PointerUpEvent>(e => childReleases++);
        book.RegisterCallback<PointerCaptureEvent>(e => { if (e.target == book) gains++; });
        book.RegisterCallback<PointerCaptureOutEvent>(e => { if (e.target == book) losses++; });
        book.RegisterCallback<PointerCancelEvent>(e => cancelCount++, TrickleDown.TrickleDown);
        swipe = new Bagel.PageSwipe(() => { permitted++; return enabledPages; });
        swipe.dragged += delta => { drags++; offset = delta; };
        swipe.released += (delta, velocity) => {
            releases++; releasedAt = delta; speed = velocity;
            if (velocity > 0) horizontal++;
            else if (velocity < 0) backward++;
            else zero++;
        };
        book.AddManipulator(swipe);
    }

    void Contact(int x, int y, Phase phase) =>
        InputSystem.QueueStateEvent(screen, new TouchState {
            touchId = 12, position = new Vector2(x, Screen.height - y), phase = phase, pressure = 1f
        });

    void Snapshot()
    {
        Note(drags); Note(releases); Note(permitted); Note(swipe.isDragging); Note(swipe.target == book);
        Note(childPresses); Note(childReleases); Note(gains); Note(losses); Note(cancelCount);
        Note(offset); Note(releasedAt); Note(float.IsFinite(speed)); Note(horizontal); Note(backward); Note(zero);
        Note(timed); Note(touch); Note(primary);
        var owner = pointer >= 0 ? book.panel.GetCapturingElement(pointer) : null;
        Note(owner == null); Note(owner == book); Note(owner == child); Note(owner == other);
        End();
    }

    void Update()
    {
        if (complete || ++tick < 5 || (tick - 5) % 4 != 0) return;
        Snapshot();
        switch (stage)
        {
            case 1: Contact(80, 90, Phase.Began); break;
            case 2: Contact(86, 93, Phase.Moved); break;
            case 3:
                Check(drags == 0 && !swipe.isDragging, "Slop still permits a tap");
                Contact(86, 93, Phase.Ended); break;
            case 4:
                Check(childReleases == 1 && releases == 0, "Tap belongs to the child");
                Contact(80, 90, Phase.Began); break;
            case 5: Contact(118, 94, Phase.Moved); break;
            case 6:
                Check(swipe.isDragging && book.HasPointerCapture(pointer), "Axis lock and capture");
                Contact(518, 100, Phase.Moved); break;
            case 7:
                Check(offset == 438f, "Drag outside panel element");
                Contact(550, 108, Phase.Ended); break;
            case 8:
                Check(releases == 1 && horizontal == 1 && releasedAt == 470f && !swipe.isDragging, "Fling right");
                Contact(222, 164, Phase.Began); break;
            case 9: Contact(218, 112, Phase.Moved); break;
            case 10: Contact(121, 112, Phase.Moved); break;
            case 11: Contact(121, 112, Phase.Ended); break;
            case 12:
                Check(releases == 1 && childReleases == 2, "Vertical scrolling wins");
                Contact(400, 86, Phase.Began); break;
            case 13: Contact(338, 85, Phase.Moved); break;
            case 14: Contact(328, 84, Phase.Ended); break;
            case 15:
                Check(permitted == 3 && releases == 1 && childReleases == 3, "Child opts out, release follows current pick");
                enabledPages = false;
                Contact(222, 160, Phase.Began); break;
            case 16: Contact(168, 160, Phase.Moved); break;
            case 17: Contact(156, 160, Phase.Ended); break;
            case 18:
                Check(permitted == 4 && releases == 1, "Modal suppresses gestures");
                enabledPages = true;
                Contact(245, 169, Phase.Began); break;
            case 19: Contact(129, 165, Phase.Moved); break;
            case 20: Contact(81, 163, Phase.Ended); break;
            case 21:
                Check(releases == 2 && backward == 1 && releasedAt == -164f, "Fling left");
                Contact(78, 162, Phase.Began); break;
            case 22: Contact(126, 163, Phase.Moved); break;
            case 23: Contact(127, 163, Phase.Canceled); break;
            case 24:
                // The default Input System provider maps a raw Canceled
                // phase to a falling press. Exercise an actual UI Toolkit
                // PointerCancelEvent separately below.
                Check(!swipe.isDragging && releases == 3 && horizontal == 2 && zero == 0 &&
                    cancelCount == 0 && releasedAt == 49, "Touch press released");
                Contact(113, 149, Phase.Began); break;
            case 25: Contact(174, 151, Phase.Moved); break;
            case 26:
                Check(swipe.isDragging, "Start a new swipe");
                other.CapturePointer(pointer); break;
            case 27: Contact(250, 151, Phase.Moved); break;
            case 28: Contact(307, 151, Phase.Ended); break;
            case 29:
                Check(!swipe.isDragging && releases == 4 && zero == 1, "Capture transferred");
                book.RemoveManipulator(swipe);
                Contact(106, 124, Phase.Began); break;
            case 30: Contact(184, 122, Phase.Moved); break;
            case 31: Contact(202, 121, Phase.Ended); break;
            case 32:
                Check(swipe.target == null && releases == 4 && permitted == 7, "Removed callbacks");
                book.AddManipulator(swipe);
                Contact(95, 119, Phase.Began); break;
            case 33: Contact(142, 119, Phase.Moved); break;
            case 34:
                Check(swipe.isDragging && book.HasPointerCapture(pointer), "Drag before cancellation");
                Contact(164, 119, Phase.Moved); break;
            case 35:
                Check(!swipe.isDragging && releases == 5 && zero == 2 && cancelCount == 1, "UI pointer canceled");
                Contact(166, 119, Phase.Ended); break;
            case 36:
                Check(releases == 5 && !book.HasPointerCapture(pointer), "No extra release after cancel");
                Check(dragBubbles == 0, "Drag stops before target bubble");
                Check(timed && primary && touch && float.IsFinite(speed), "Touch identity and time");
                complete = true;
                break;
        }
    }
}
