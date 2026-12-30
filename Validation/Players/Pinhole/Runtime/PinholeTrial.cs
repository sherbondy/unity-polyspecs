using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-28000)]
public sealed class PinholeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[15];
    public float[] samples = new float[4096];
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

    class Aperture : VisualElement
    {
        public Vector2 hole = new Vector2(70, 55);
        public bool closed;
        public override bool ContainsPoint(Vector2 local)
        {
            return base.ContainsPoint(local) && (closed || (local - hole).sqrMagnitude >= 900);
        }
    }
    sealed class Sign : Aperture
    {
        public new bool ContainsPoint(Vector2 local) => false;
    }
    public UIDocument board;
    Touchscreen screen;
    VisualElement card, back;
    Sign front;
    int tick, downs, ups, cancels, first, clicks;
    readonly List<VisualElement> hits = new List<VisualElement>();
    void Start()
    {
        screen = InputSystem.AddDevice<Touchscreen>();
        card = new VisualElement();
        back = new VisualElement();
        front = new Sign();
        Place(card, 23, 17);
        Place(back, 0, 0);
        Place(front, 0, 0);
        back.RegisterCallback<PointerDownEvent>(e => { downs += 1; first = e.pointerId; });
        back.RegisterCallback<PointerUpEvent>(e => ups += 1);
        front.RegisterCallback<ClickEvent>(e => clicks++);
        front.RegisterCallback<PointerDownEvent>(e => downs += 10);
        front.RegisterCallback<PointerCancelEvent>(e => cancels++);
        front.RegisterCallback<PointerUpEvent>(e => ups += 10);
        card.Add(back);
        card.Add(front);
        board.rootVisualElement.Add(card);
        stamp=new VisualElement();
        stamp.pickingMode=PickingMode.Ignore;
        Place(stamp,52,10);
        stamp.style.display=DisplayStyle.None;
        card.Add(stamp);
    }
    static void Place(VisualElement element, int left, int top)
    {
        element.style.position = Position.Absolute;
        element.style.left = left;
        element.style.top = top;
        element.style.width = 180;
        element.style.height = 120;
        element.style.backgroundColor = Color.blue;
    }
    void Send(Vector2 at, UnityEngine.InputSystem.TouchPhase phase)
    {
        var world = front.LocalToWorld(at);
        InputSystem.QueueStateEvent(screen, new TouchState { touchId = 19,
            phase = phase, position = new Vector2(world.x, Screen.height - world.y), pressure = 1f });
    }
    void Read()
    {
        var asElement = (VisualElement)front;
        Note(downs); Note(ups); Note(cancels); Note(first); Note(clicks);
        Note(front.layout);
        foreach (var p in new[] { front.hole, new Vector2(40,55), new Vector2(41,55), new Vector2(4,21), new Vector2(175,99) })
        {
            var point = front.LocalToWorld(p);
            bool on = asElement.ContainsPoint(p);
            var expected = on ? (VisualElement)front : back;
            hits.Clear();
            var hit = front.panel.PickAll(point,hits);
            Note(on); Note(front.ContainsPoint(p)); Note(hit == front); Note(hit == back);
            Note(hits.Contains(front)); Note(hits.Contains(back));
            Check(hit == expected && hits.Contains(front) == on && hits.Contains(back) == back.worldBound.Contains(point),"Custom pick");
        }
        End();
    }
    VisualElement stamp;
    void State()
    {
        Note(stamp.layout);
        Note(stamp.worldBound);
        var local = new Vector2(13, 9);
        var world = stamp.LocalToWorld(local);
        Note(world);
        Note(stamp.WorldToLocal(world));
        Note((Vector2)stamp.worldTransform.MultiplyPoint3x4(local));
        End();
    }
    void LateUpdate()
    {
        if (complete) return;
        var edge = new Vector2(21, 21);
        switch (++tick)
        {
            case 5: Read(); Send(front.hole, UnityEngine.InputSystem.TouchPhase.Began); break;
            case 9: Read(); Send(front.hole, UnityEngine.InputSystem.TouchPhase.Ended); break;
            case 13:
                Read(); Check(downs==1&&ups==1,"Through");
                Send(edge, UnityEngine.InputSystem.TouchPhase.Began); break;
            case 17: Read(); Send(edge,UnityEngine.InputSystem.TouchPhase.Canceled); break;
            case 21:
                Read(); Check(downs==11,"Edge");
                front.hole=new Vector2(43,65);
                front.style.translate=new Translate(29,13,0); break;
            case 25:
                Read(); Send(front.hole, UnityEngine.InputSystem.TouchPhase.Began); break;
            case 29: Send(front.hole,UnityEngine.InputSystem.TouchPhase.Ended); break;
            case 33:
                Read(); Check(downs==12,"Moved");
                front.closed=true;break;
            case 37: Read();State();stamp.style.display=DisplayStyle.Flex;State();break;
            case 41:
                State();stamp.style.display=DisplayStyle.None;State();break;
            case 45:
                State();stamp.style.translate=new Translate(4,8);State();break;
            case 49:
                State();complete=true;break;
        }
    }
}
