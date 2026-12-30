using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class EstuaryTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[13];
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

    public UIDocument board;
    int tick,leafCount,childCount,parentCount,rootCount;
    ScrollView inner,outer;
    VisualElement content;
    bool retain;

    static ScrollView View(int width,int height,int step)
    {
        var view = new ScrollView(ScrollViewMode.Vertical);
        view.horizontalScrollerVisibility=ScrollerVisibility.Hidden;
        view.verticalScrollerVisibility=ScrollerVisibility.Hidden;
        view.style.width=width;view.style.height=height;view.style.flexShrink=0;
        view.mouseWheelScrollSize=step;
        return view;
    }
    static VisualElement Block(int width,int height)
    {
        var e = new VisualElement();
        e.style.width=width;e.style.height=height;e.style.flexShrink=0;
        return e;
    }
    void Start()
    {
        inner=View(250,116,12);
        outer=View(306,213,18);
        content=Block(208,312);
        inner.Add(content);
        outer.Add(inner);
        outer.Add(Block(207,515));
        var root=board.rootVisualElement;
        root.Add(outer);
        content.RegisterCallback<WheelEvent>(Leaf);
        inner.RegisterCallback<WheelEvent>(Child);
        outer.RegisterCallback<WheelEvent>(Parent);
        root.RegisterCallback<WheelEvent>(Root);
    }
    void Leaf(WheelEvent evt)
    {
        ++leafCount;
        if(retain) evt.StopPropagation();
    }
    void Child(WheelEvent evt) { ++childCount; }
    void Parent(WheelEvent evt) { ++parentCount; }
    void Root(WheelEvent evt) { ++rootCount; }

    void Record()
    {
        Note(inner.scrollOffset.y);Note(outer.scrollOffset.y);
        Note(leafCount);Note(childCount);Note(parentCount);Note(rootCount);
        Note((int)inner.nestedInteractionKind);Note((int)inner.touchScrollDirection);
        Note(inner.elasticAnimationIntervalMs);
        Note((int)inner.touchScrollBehavior);
        Note(inner.verticalScroller.highValue);Note(outer.verticalScroller.highValue);
        Check(inner.scrollOffset.y>=0&&outer.scrollOffset.y>=0,"Scroll bounds");
        End();
    }
    void Wheel(float y,EventModifiers keys=EventModifiers.None)
    {
        var w=new Event{type=EventType.ScrollWheel,delta=new Vector2(0,y),
            mousePosition=new Vector2(43,38),modifiers=keys};
        using(var evt=WheelEvent.GetPooled(w))
        {
            evt.target=content;
            content.SendEvent(evt);
            Note(evt.delta.y);Note(evt.isPropagationStopped);Note(evt.isImmediatePropagationStopped);
        }
        Record();
    }
    void Update()
    {
        if(complete)return;
        switch(++tick)
        {
            case 5: Record();break;
            case 7: Wheel(1.5f);break;
            case 9: Wheel(50f);break;
            case 11: Wheel(1f);break;
            case 13:
                inner.nestedInteractionKind=ScrollView.NestedInteractionKind.StopScrolling;
                Wheel(1f);break;
            case 15: Wheel(-1.25f);break;
            case 17:
                inner.nestedInteractionKind=ScrollView.NestedInteractionKind.ForwardScrolling;
                inner.scrollOffset=new Vector2(0,inner.verticalScroller.highValue);
                Wheel(.5f);break;
            case 19:
                // Exercise both the system zoom chord and the secondary modifier.
                var mac=Application.platform==RuntimePlatform.OSXPlayer||Application.platform==RuntimePlatform.OSXEditor;
                Wheel(-1f,mac?EventModifiers.Command:EventModifiers.Control);
                Wheel(-1f,mac?EventModifiers.Control:EventModifiers.Command);
                break;
            case 21:
                inner.touchScrollDirection=ScrollView.TouchScrollDirection.Inverted;
                inner.elasticAnimationIntervalMs=26;
                Wheel(-.5f);break;
            case 23:
                inner.scrollOffset=Vector2.zero;
                outer.scrollOffset=Vector2.zero;
                inner.nestedInteractionKind=ScrollView.NestedInteractionKind.Default;
                Wheel(-1);break;
            case 25:
                retain=true;Wheel(2);break;
            case 27:
                retain=false;Wheel(1);
                complete=true;break;
        }
    }
}
