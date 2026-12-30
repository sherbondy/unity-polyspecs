using System;
using UnityEngine;
using UnityEngine.UIElements;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ScrimTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[15];
    public float[] samples = new float[24750];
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
    public RenderTexture surface;
    VisualElement plate, chip, back;
    Texture2D image;
    int wait;

    VisualElement Block(VisualElement parent, int x, int y, int w, int h, Color32 color)
    {
        var item = new VisualElement();
        item.style.position = Position.Absolute;
        item.style.left = x; item.style.top = y;
        item.style.width = w; item.style.height = h;
        item.style.backgroundColor = (Color)color;
        parent.Add(item);
        return item;
    }
    void Start()
    {
        var root = board.rootVisualElement;
        back = Block(root,0,0,72,80,new Color32(16,54,104,255));
        Block(back,46,0,26,80,new Color32(230,136,68,255));
        plate = Block(root,12,8,100,64,new Color32(0,0,0,0));
        chip = Block(plate,8,8,40,44,new Color32(212,80,40,255));
        Block(chip,16,10,40,22,new Color32(40,196,84,144));
        Block(plate,68,12,20,36,new Color32(40,80,244,192));
        image = new Texture2D(128,80,TextureFormat.RGBA32,false);
    }
    static FilterFunction One(FilterFunctionType kind, float value)
    {
        var f = new FilterFunction(kind);
        f.AddParameter(new FilterParameter(value));
        return f;
    }
    void Change()
    {
        var effects = new List<FilterFunction>();
        var glass = new List<FilterFunction>();
        var shade = new FilterFunction(FilterFunctionType.DropShadow);
        shade.AddParameter(new FilterParameter(8f));
        shade.AddParameter(new FilterParameter(6f));
        shade.AddParameter(new FilterParameter(2f));
        shade.AddParameter(new FilterParameter(new Color(1f,0f,.375f,.75f)));
        var tint = new FilterFunction(FilterFunctionType.Tint);
        tint.AddParameter(new FilterParameter(new Color(.5f,1f,.125f,.75f)));
        var luma = One(FilterFunctionType.Grayscale,.625f);
        switch(stage)
        {
            case 1: effects.Add(tint); break;
            case 2: effects.Add(One(FilterFunctionType.Opacity,.375f)); break;
            case 3: effects.Add(One(FilterFunctionType.Invert,.875f)); break;
            case 4: effects.Add(luma); break;
            case 5: effects.Add(One(FilterFunctionType.Sepia,.75f)); break;
            case 6: effects.Add(One(FilterFunctionType.Contrast,1.375f)); break;
            case 7: effects.Add(One(FilterFunctionType.HueRotate,90)); break;
            case 8: effects.Add(One(FilterFunctionType.Blur,3f)); break;
            case 9: effects.Add(shade); break;
            case 10: effects.Add(tint); effects.Add(luma); effects.Add(shade); break;
            case 11: glass.Add(One(FilterFunctionType.Blur,4f)); break;
            case 12: case 13:
                glass.Add(One(FilterFunctionType.Invert,.5f));
                effects.Add(tint);
                chip.style.filter = new StyleList<FilterFunction>(new List<FilterFunction>{luma});
                if (stage == 13) plate.style.left = 18;
                break;
            case 14:
                plate.style.left = 12;
                chip.style.filter = StyleKeyword.Null;
                break;
        }
        plate.style.filter = new StyleList<FilterFunction>(effects);
        plate.style.backdropFilter = new StyleList<FilterFunction>(glass);
    }

    void Measure()
    {
        var prior = RenderTexture.active;
        RenderTexture.active = surface;
        image.ReadPixels(new Rect(0,0,128,80),0,0,false);
        RenderTexture.active = prior;
        var pixels = image.GetPixels32();
        int[] columns={2,12,15,19,20,21,28,34,40,44,45,46,47,51,59,61,65,68,71,72,76,80,86,96,99,102,105,109,112,118};
        int[] lines={2,10,16,24,29,39,47,56,59,62,68,72,78};
        foreach (var y in lines)
        {
            foreach (var x in columns)
            {
                var c = pixels[(79-y)*128+x];
                Note(c.r); Note(c.g); Note(c.b); Note(c.a);
            }
        }
        Check(plate.panel != null,"Live render target");
        Note(plate.layout); Note(chip.layout);
        End();
    }
    void Update()
    {
        if (complete) return;
        if (wait == 0) { Change(); wait=3; return; }
        if (--wait!=0) return;
        Measure();
        complete = stage==sections.Length;
    }
}
