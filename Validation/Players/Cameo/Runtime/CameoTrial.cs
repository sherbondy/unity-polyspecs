using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CameoTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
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
    public Texture2D ink;
    Button primary, second;
    Image image;
    TextElement caption;
    VisualElement child;
    int tick, clicks;

    void Choose() => ++clicks;
    void Start()
    {
        var root=board.rootVisualElement;
        primary=new Button(Choose){text="Inventory"};
        primary.style.width=177;
        primary.style.height=33;
        child=new VisualElement();
        child.name="Extra";
        primary.Add(child);
        root.Add(primary);
        second=new Button(Background.FromTexture2D(ink), Choose);
        second.style.width=128; second.style.height=33;
        root.Add(second);
    }

    void Record(Button button)
    {
        var icon = button.iconImage;
        Note(icon.texture==ink); Note(icon.IsEmpty());
        Note(button.text.Length);
        Note(button.text=="Resume");
        Note(((INotifyValueChanged<string>)button).value.Length);
        Note(button.ClassListContains("unity-button--with-icon"));
        Note(button.ClassListContains("unity-button--with-icon-only"));
        Note(button.childCount);
        Note(button.Contains(child));
        Note(button.clickable!=null);
        for (int i=0;i<3;i++){
            var item=i<button.childCount?button.ElementAt(i):null;
            var picture=item as Image;
            var title=item as TextElement;
            Note(item!=null); Note(item==child);
            Note(picture!=null); Note(picture!=null&&picture.image==ink);
            Note(picture!=null&&picture.ClassListContains("unity-button__image"));
            Note(title!=null); Note(title!=null&&title.text==button.text);
        }
        Check(button.panel!=null,"live button");
    }

    void Update()
    {
        if (complete) return;
        switch (++tick)
        {
            case 5:
                Record(primary); Record(second); End();
                primary.iconImage=Background.FromTexture2D(ink);
                second.text="Open";
                break;
            case 9:
                Record(primary); Record(second); End();
                image=primary.Q<Image>();
                caption=primary.Q<TextElement>();
                Check(image!=null && image.image==ink, "attached icon");
                primary.text="";
                second.text="Resume";
                break;
            case 13:
                Record(primary); Record(second);
                Note(primary.Q<Image>()==image); Note(primary.Q<TextElement>()==caption);
                End();
                primary.iconImage=Background.FromTexture2D(ink);
                primary.text="Resume";
                image.style.width=19;
                image.style.height=19;
                break;
            case 17:
                Record(primary);
                Note(primary.Q<Image>()==image);
                Note(image.resolvedStyle.width); Note(image.resolvedStyle.height);
                Note(clicks);
                Check(image.parent==primary,"same child");
                End();
                primary.iconImage=default;
                second.iconImage=default;
                break;
            case 21:
                Record(primary); Record(second);
                Note(image.parent==null); Note(primary.Contains(image));
                Check(primary.text=="Resume" && primary.Contains(child),"surviving content");
                End();
                primary.iconImage=Background.FromTexture2D(ink);
                break;
            case 25:
                Record(primary); Note(primary.Q<Image>()!=image);
                Note(primary.clickable!=second.clickable); End();
                primary.iconImage=default;
                primary.text="Map";
                primary.iconImage=default;
                break;
            case 29:
                Record(primary); Record(second); Note(clicks);
                Check(primary.text=="Map" && primary.childCount==1,"remove twice");
                End();
                complete=true;
                break;
        }
    }
}
