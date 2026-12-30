using System;
using UnityEngine;
using UnityEngine.UIElements;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FoilTrial : MonoBehaviour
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
        var r=e.resolvedStyle;
        Note((int)s.width.keyword);Note((int)s.paddingLeft.keyword);Note((int)s.opacity.keyword);
        Note(r.opacity);Note(r.width);Note(r.height);Note(r.paddingLeft);Note(r.borderTopWidth);
        Note(r.backgroundColor.r);Note(r.flexGrow);Note(e.layout);Note(e.contentRect);
        Check(e.panel!=null,"Missing panel");
    }
    void Capture() { Sample(source); Sample(cascade); Sample(local); End(); }
    void Update()
    {
        if(complete)return;
        switch(++tick){
            case 5: Capture();Paint(source.style);Paint(cascade.style);Paint(local.style);break;
            case 9:
                Capture();
                source.style.Clear(false);cascade.style.Clear(false);local.style.Clear(false);
                Capture();break;
            case 13: Capture();source.style.opacity=.34f;break;
            case 17: Capture();cascade.style.paddingLeft=15;Capture();break;
            case 21: Capture();Paint(source.style);Paint(cascade.style);Paint(local.style);break;
            case 25:
                Capture();source.style.Clear(false);cascade.style.Clear(false);local.style.Clear(false);
                local.MarkDirtyRepaint();break;
            case 29: Capture();local.AddToClassList("another");break;
            case 33: Capture();Paint(cascade.style);Paint(local.style);break;
            case 37: Capture();cascade.style.Clear(true);break;
            case 41: Capture();source.style.Clear(true);break;
            case 45: Capture();complete=true;break;
        }
    }
}
