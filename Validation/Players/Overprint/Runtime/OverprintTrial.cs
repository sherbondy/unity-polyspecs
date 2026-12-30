using System;
using UnityEngine;
using UnityEngine.UIElements;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OverprintTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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
    VisualElement source, cascade, local;
    int tick;
    void Start()
    {
        var root = board.rootVisualElement;
        source = root.Q("source");
        cascade = root.Q("cascade");
        local = new VisualElement();
        local.AddToClassList("card");
        root.Add(local);
    }

    void Paint(IStyle style)
    {
        style.width = 191;
        style.height = 65;
        style.opacity = .82f;
        style.backgroundColor = new Color(.125f,.25f,.75f,.5f);
        style.paddingLeft = 19;
        style.borderTopWidth = 6;
        style.color = new Color(.7f,.4f,.3f,1);
        style.flexGrow = 0;
        style.rotate = new Rotate(new Angle(18, AngleUnit.Degree));
        style.scale = new Scale(new Vector2(1.2f,.75f));
        style.transitionDuration = new List<TimeValue> { new TimeValue(0) };
    }

    void Sample(VisualElement e)
    {
        var s=e.style;
        Note((int)s.width.keyword); Note(s.width.value.value);
        Note((int)s.height.keyword); Note(s.height.value.value);
        Note((int)s.opacity.keyword); Note(s.opacity.value);
        Note((int)s.flexGrow.keyword); Note(s.flexGrow.value);
        Note((int)s.paddingLeft.keyword); Note(s.paddingLeft.value.value);
        Note((int)s.borderTopWidth.keyword); Note(s.borderTopWidth.value);
        Note((int)s.backgroundColor.keyword);
        var tint=s.backgroundColor.value;
        Note(tint.r); Note(tint.g); Note(tint.b); Note(tint.a);
        Note((int)s.color.keyword);
        Note((int)s.rotate.keyword); Note((int)s.scale.keyword);
        Note((int)s.transitionDuration.keyword);
        Note(s.transitionDuration.value == null ? -1 : s.transitionDuration.value.Count);
        var r=e.resolvedStyle;
        Note(r.width); Note(r.height); Note(r.paddingLeft); Note(r.opacity);
        Note(r.flexGrow); Note(r.borderTopWidth);
        Note(r.backgroundColor.r); Note(r.backgroundColor.g); Note(r.backgroundColor.b);
        Note(r.rotate.angle.ToDegrees()); Note(r.scale.value);
        Check(e.panel != null,"attached");
    }

    void Capture() { Sample(source); Sample(cascade); Sample(local); End(); }
    void ResetStyles(bool assets)
    {
        source.style.Clear(assets);
        cascade.style.Clear(assets);
        local.style.Clear(assets);
    }
    void Update()
    {
        if (complete) return;
        switch (++tick)
        {
            case 5: Capture(); Paint(source.style); Paint(cascade.style); Paint(local.style); break;
            case 9: Capture(); ResetStyles(false); break;
            case 13:
                Capture();
                source.AddToClassList("hot"); cascade.AddToClassList("hot"); local.AddToClassList("hot");
                break;
            case 17: Capture(); ResetStyles(true); break;
            case 21: Capture(); Paint(source.style); Paint(cascade.style); Paint(local.style); break;
            case 25:
                Capture();
                ResetStyles(true);
                source.RemoveFromClassList("hot"); cascade.RemoveFromClassList("hot"); local.RemoveFromClassList("hot");
                ResetStyles(false);
                break;
            case 29: Capture(); Paint(source.style); Paint(cascade.style); Paint(local.style); break;
            case 33: Capture(); ResetStyles(true); break;
            case 37: Capture(); cascade.style.width=155; break;
            case 41: Capture(); local.AddToClassList("other"); break;
            case 45: Capture(); cascade.AddToClassList("hot"); break;
            case 49: Capture(); complete=true; break;
        }
    }
}
