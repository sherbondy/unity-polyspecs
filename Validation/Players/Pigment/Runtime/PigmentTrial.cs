using System;
using UnityEngine;
using UnityEngine.UIElements;
using Unity.UI.Shaders.UITK.Sample;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PigmentTrial : MonoBehaviour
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

    // Each stage puts two of the original materials on the visible
    // panel. The separate target below provides repeatable pixel probes.
    public Material[] examples;
    public UIDocument wall;
    readonly VisualElement[] swatches=new VisualElement[2];

    void ShowExamples()
    {
        for(int i=0;i<swatches.Length;i++)
        {
            if(swatches[i]==null)
                swatches[i]=Panel(wall.rootVisualElement,"Swatch"+i,32+i*380,130,356,340);
            var m=examples[(2*stage+i)%examples.Length];
            var def=new MaterialDefinition(m);
            if(m.HasProperty("_RectSize"))def.SetVector("_RectSize",new Vector4(356,340,0,0));
            if(m.HasProperty("_MeterValue"))def.SetFloat("_MeterValue",.62f);
            swatches[i].style.unityMaterial=def;
        }
    }

    void RecordExamples()
    {
        for(int i=0;i<swatches.Length;i++)
        {
            var active=swatches[i].resolvedStyle.unityMaterial.material;
            bool matched=active==examples[(2*stage+i)%examples.Length];
            Note(matched);
            Note(swatches[i].contentRect.width);
            Note(swatches[i].contentRect.height);
            Check(matched,"Material assignment "+i);
        }
    }

    public RenderTexture canvas;
    public UIDocument document;
    public Material button, gauge, tab;

    VisualElement home, meter;
    MeterBinding progress;
    InteractiveElementStateBinding interaction;
    Texture2D image;
    int wait;
    bool pending;

    static VisualElement Panel(VisualElement parent,string id,int x,int y,int w,int h)
    {
        var e = new VisualElement { name = id };
        e.style.position = Position.Absolute;
        e.style.left = x;
        e.style.top = y;
        e.style.width = w;
        e.style.height = h;
        e.style.backgroundColor = Color.white;
        parent.Add(e);
        return e;
    }

    void Start()
    {
        image = new Texture2D(canvas.width,canvas.height,TextureFormat.RGBA32,false);
        var root = document.rootVisualElement;
        home = Panel(root,"Home",8,22,126,52);
        meter = Panel(root,"Fuel",152,8,80,80);
        home.style.unityMaterial = new MaterialDefinition(button);
        meter.style.unityMaterial = new MaterialDefinition(gauge);
        interaction = new InteractiveElementStateBinding(button);
        home.AddManipulator(interaction);
        home.AddManipulator(new ElementSizeBinding(button));
        meter.AddManipulator(new ElementSizeBinding(gauge));
        progress = new MeterBinding(gauge);
        meter.AddManipulator(progress);
        UIShaderBinding.SetColor(home,button,"_NormalColor",Color.red);
        UIShaderBinding.SetColor(home,button,"_HoverColor",Color.green);
        UIShaderBinding.SetColor(home,button,"_PressedColor",Color.blue);
    }

    void Change()
    {
        ShowExamples();
        switch(stage)
        {
            case 0: progress.Value = .05f; break;
            case 1:
                using (var hover=PointerEnterEvent.GetPooled())
                {
                    hover.target=home;
                    home.SendEvent(hover);
                }
                progress.Value = .25f; break;
            case 2:
                using (var down=PointerDownEvent.GetPooled())
                {
                    down.target=home;
                    home.SendEvent(down);
                }
                progress.Value = .5f; break;
            case 3:
                using (var up=PointerUpEvent.GetPooled())
                {
                    up.target=home;
                    home.SendEvent(up);
                }
                progress.Value = .75f; break;
            case 4:
                using (var leave=PointerLeaveEvent.GetPooled())
                {
                    leave.target=home;
                    home.SendEvent(leave);
                }
                progress.Value = 1.2f; break;
            case 5: home.style.width=88; meter.style.opacity=.5f; break;
            case 6:
                var definition = new MaterialDefinition(button);
                definition.SetFloat("_State",1);
                definition.SetVector("_RectSize",new Vector4(88,52,0,0));
                definition.SetColor("_HoverColor",Color.cyan);
                home.style.unityMaterial = definition;
                break;
            case 7: home.style.unityMaterial = StyleKeyword.Null; break;
            case 8: home.style.unityMaterial = new MaterialDefinition(tab); break;
            case 9:
                UIShaderBinding.SetFloat(home,tab,"isOn",1);
                UIShaderBinding.SetVector(home,tab,"_RectSize",new Vector4(88,52,0,0));
                break;
            case 10: home.RemoveFromHierarchy(); break;
            case 11:
                document.rootVisualElement.Add(home);
                home.style.unityMaterial=new MaterialDefinition(button);
                UIShaderBinding.SetFloat(home,button,"_State",2);
                UIShaderBinding.SetColor(home,button,"_PressedColor",Color.yellow);
                UIShaderBinding.SetVector(home,button,"_RectSize",new Vector4(88,52,0,0));
                break;
        }
    }

    void Measure()
    {
        RecordExamples();
        // The managed formatter uses IStyleValue<T> on a boxed struct.
        StyleMaterialDefinition unset = StyleKeyword.Null;
        Check(unset.ToString() == StyleKeyword.Null.ToString(),"boxed material keyword");
        var inline = home.style.unityMaterial;
        var active = home.resolvedStyle.unityMaterial;
        var shown = active.material;
        var face = inline.value.material;
        var fill = meter.style.unityMaterial.value.material;
        Note((int)inline.keyword); Note(face!=null); Note(shown!=null);
        Note(shown==face); Note(shown==button); Note(shown==tab);
        Note(home.panel!=null); Note(home.contentRect.width); Note(progress.Value);
        Note(fill==gauge); Note(fill.GetFloat("_MeterValue"));
        Note(face!=null && stage<7 ? face.GetFloat("_State") : -1);
        Note(button.GetFloat("_State")); Note(meter.resolvedStyle.opacity);
        if(stage==6)
        {
            Note(inline.value.GetFloat("_State"));
            Note(inline.value.GetVector("_RectSize").x);
            var custom = inline.value.GetColor("_HoverColor");
            Note(custom.r); Note(custom.g); Note(custom.b); Note(custom.a);
        }
        var prior = RenderTexture.active;
        RenderTexture.active=canvas;
        image.ReadPixels(new Rect(0,0,256,96),0,0,false);
        RenderTexture.active=prior;
        var bytes = image.GetPixels32();
        // Record complete RGBA at fixed points across the face and the dial.
        // Include clear pixels so an absent shader cannot pass on layout alone.
        int[] columns={2,32,58,115,148,165,184,199,212,222,247};
        int[] lines={7,38,48,59,86};
        foreach(int y in lines) foreach(int x in columns)
        {
            var c=bytes[y*256+x];
            Note(c.r); Note(c.g); Note(c.b); Note(c.a);
        }
        Check(fill!=null && fill!=gauge,"independent meter");
        Check(progress.Value>=0 && progress.Value<=1,"meter range");
        End();
    }

    void Update()
    {
        if (complete) return;
        if (!pending) { Change(); wait=3; pending=true; return; }
        if (--wait>0) return;
        Measure();
        pending=false;
        complete = stage==sections.Length;
    }
}
