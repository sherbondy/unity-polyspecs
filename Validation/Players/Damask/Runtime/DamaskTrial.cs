using System;
using UnityEngine;
using UnityEngine.UIElements;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DamaskTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[22400];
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

    public FilterFunctionDefinition first,second,ordered;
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
        var def = stage<4 ? first : stage>=9 ? ordered : second;
        var filter = new FilterFunction(def);
        var dye = stage==2||stage==10 ? new Color(1f,.25f,.75f,1f) : new Color(.25f,.875f,.5f,1f);
        filter.AddParameter(new FilterParameter(dye));
        filter.AddParameter(new FilterParameter(stage==1||stage==9?0f:stage==2||stage==10?.5f:1f));
        if (stage>0&&stage<6||stage>=9&&stage<=11) effects.Add(filter);
        if (stage==12) glass.Add(filter);
        if (stage==5) effects.Add(One(FilterFunctionType.Opacity,.375f));
        if (stage==6) glass.Add(filter);
        if (stage==7)
        {
            plate.style.left = 18;
            chip.style.filter = new StyleList<FilterFunction>(new List<FilterFunction>{filter});
            effects.Add(One(FilterFunctionType.Invert,.25f));
        }
        if (stage==8) chip.style.filter=StyleKeyword.Null;
        if (stage==9) plate.style.left = 12;
        Check(def.passes.Length==(stage<4||stage>=9?1:2),"Custom pass count");
        Check(def.passes[0].material!=null&&def.passes[0].parameterBindings[0].index==(stage<9?1:0),"Binding");
        Note(def.passes.Length);
        Note(def.passes[0].material==second.passes[1].material);
        Note(filter.customDefinition==def);
        Note(filter.GetParameter(1).floatValue);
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
