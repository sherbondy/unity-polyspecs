using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AspectTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[6400];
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
    int tick;
    readonly VisualElement[] hosts = new VisualElement[8];
    readonly VisualElement[] tags = new VisualElement[8];
    void Start()
    {
        var root = board.rootVisualElement;
        for (int i = 0; i < tags.Length; ++i)
        {
            var host = hosts[i] = new VisualElement();
            var tag = tags[i] = new VisualElement();
            var h = host.style;
            h.position = Position.Absolute;
            h.left = i % 4 * 180;
            h.top = i / 4 * 240;
            h.width = 160;
            h.height = 192;
            h.flexDirection = FlexDirection.Row;
            h.alignItems = Align.FlexStart;
            host.Add(tag);
            root.Add(host);
            var s = tag.style;
            s.backgroundColor = Color.cyan;
            if ((i & 1) == 1) s.width = 96;
            if ((i & 2) == 2) s.height = 32;
            s.aspectRatio = i < 4 ? .5f : 2;
        }
    }
    void Read(VisualElement e)
    {
        Note(e.layout);
        Note(e.resolvedStyle.width); Note(e.resolvedStyle.height);
        Note(e.contentRect);
        float ratio = e.resolvedStyle.aspectRatio.value;
        Note(float.IsNaN(ratio)); Note(float.IsNaN(ratio) ? 0f : ratio);
    }
    void LateUpdate()
    {
        if (complete || ++tick < 3) return;
        for (int i = 0; i < tags.Length; i++)
        {
            var parent = hosts[i];
            var tag = tags[i];
            Check(tag.parent == parent, "Flex child");
            Read(tag);
            var p = parent.style;
            var s = tag.style;
            switch (tick)
            {
                case 3: p.flexDirection = FlexDirection.Column; break;
                case 4: s.position = Position.Absolute; s.left = 4; s.top = 8; break;
                case 5:
                    s.position = Position.Relative;
                    s.left = StyleKeyword.Null; s.top = StyleKeyword.Null;
                    p.alignItems = Align.Stretch; p.flexDirection = FlexDirection.Row;
                    break;
                case 6:
                    p.alignItems = Align.FlexStart;
                    s.minWidth = 24; s.minHeight = 16;
                    s.maxWidth = 72; s.maxHeight = 96;
                    break;
                case 7:
                    p.width = 44;
                    s.flexShrink = 1;
                    s.flexBasis = 48;
                    break;
                case 8:
                    p.width = 128;
                    s.flexGrow = 1;
                    s.maxWidth = StyleKeyword.Null;
                    s.maxHeight = StyleKeyword.Null;
                    break;
                case 9:
                    s.aspectRatio = StyleKeyword.Null;
                    s.flexGrow = 0;
                    s.flexBasis = StyleKeyword.Auto;
                    break;
                case 10:
                    s.aspectRatio = new Ratio(2);
                    p.flexDirection = FlexDirection.Column;
                    break;
                default: complete = true; break;
            }
        }
        End();
    }
}
