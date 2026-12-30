using System;
using UnityEngine;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ChimeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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

    public sealed class Plain : Button {}
    public sealed class Press : Selectable {
        public int starts;
        public bool initiallyEmpty;
        protected override void Awake() {
            starts++;
            initiallyEmpty=targetGraphic==null;
            base.Awake();
        }
    }
    public sealed class Manual : Button {
        public int starts;
        protected override void Awake() { ++starts; }
    }

    GameObject owner;
    GameObject Make(string key, bool active=false) {
        var node=new GameObject(key,typeof(RectTransform));
        node.SetActive(active);
        node.transform.SetParent(owner.transform,false);
        return node;
    }
    void Observe(Selectable control, Image image) {
        Note(control.targetGraphic==image);
        Note(control.image==image);
        Note(control.enabled);
        Note(control.gameObject.activeSelf);
        Note(control.isActiveAndEnabled);
    }
    void Exercise(Selectable control, Image image, bool follows) {
        var node=control.gameObject;
        Observe(control,image);
        Check(control.targetGraphic==null,"inactive");
        node.SetActive(true);
        Observe(control,image);
        Check(control.targetGraphic==(follows?image:null),"initial target");
        control.targetGraphic=null;
        node.SetActive(false);
        node.SetActive(true);
        Observe(control,image);
        Check(control.targetGraphic==null,"awakens once");
    }
    void Start() {
        owner=new GameObject("Panel",typeof(RectTransform));
        owner.AddComponent<Canvas>().renderMode=RenderMode.WorldSpace;
        var slot=Make("Built-in");
        Image image=slot.AddComponent<Image>();
        Exercise(slot.AddComponent<Button>(),image,true);End();

        slot=Make("Inherited");
        Plain p=slot.AddComponent<Plain>();
        image=slot.AddComponent<Image>();
        Exercise(p,image,true);End();

        slot=Make("Override");
        image=slot.AddComponent<Image>();
        Press c=slot.AddComponent<Press>();
        c.enabled=false;
        Exercise(c,image,true);
        Note(c.starts); Note(c.initiallyEmpty);
        c.enabled=true;
        Observe(c,image);
        Check(c.starts==1 && c.initiallyEmpty,"override order");End();

        slot=Make("Suppress");
        image=slot.AddComponent<Image>();
        var m=slot.AddComponent<Manual>();
        Exercise(m,image,false); Note(m.starts);
        Check(m.starts==1,"suppressed");End();

        slot=Make("Explicit");
        slot.AddComponent<Image>();
        var button=slot.AddComponent<Button>();
        button.targetGraphic=image;
        Observe(button,image);
        slot.SetActive(true);
        Observe(button,image);
        Check(button.targetGraphic==image,"explicit target");End();

        slot=Make("Late",true);
        button=slot.AddComponent<Button>();
        image=slot.AddComponent<Image>();
        slot.SetActive(false);
        slot.SetActive(true);
        Observe(button,image);
        Check(button.targetGraphic==null,"first activation only");End();

        slot=Make("Ready",true);
        image=slot.AddComponent<Image>();
        c=slot.AddComponent<Press>();
        Observe(c,image);
        Note(c.starts); Note(c.initiallyEmpty);
        Check(c.targetGraphic==image && c.starts==1 && c.initiallyEmpty,"component awake");End();
        slot=Make("Toggle");
        var toggle=slot.AddComponent<Toggle>();
        var icon=Make("Check");
        icon.transform.SetParent(slot.transform,false);
        var mark=icon.AddComponent<Image>();
        toggle.graphic=mark;
        var copy=Instantiate(toggle,owner.transform,false);
        Note(copy.graphic!=null); Note(copy.graphic!=mark);
        Check(copy.graphic && copy.graphic.transform.parent==copy.transform,"local mark");
        copy.graphic=null;
        var blank=Instantiate(copy,owner.transform,false);
        Note(blank.graphic==null);
        Check(blank.graphic==null,"removed mark");
        copy.graphic=mark;
        var linked=Instantiate(copy,owner.transform,false);
        Note(linked.graphic==mark);
        Check(linked.graphic==mark,"external mark");
        End();
        complete=true;
        Destroy(owner);
    }
}
