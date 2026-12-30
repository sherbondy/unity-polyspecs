using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class HatchTrial : MonoBehaviour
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

    public UIDocument board;
    VisualElement root,card,left,right,box,strip;
    int tick;
    void Start()
    {
        root=board.rootVisualElement;
        card=Add(root,26.35f,43.57f,126.75f,77.5f);
        left=Add(card,11.38f,8.5f,37.14f,42.71f);
        right=Add(card,49.12f,12.34f,56.35f,21.49f);
        box=Add(right,4.55f,4.5f,21.71f,9.49f);
        strip=Add(card,-1.7f,25.9f,58.74f,.85f);
    }
    static VisualElement Add(VisualElement parent,float x,float y,float w,float h)
    {
        var child=new VisualElement();
        child.style.position=Position.Absolute;
        child.style.left=x;child.style.top=y;
        child.style.width=w;child.style.height=h;
        child.style.backgroundColor=Color.yellow;
        child.style.borderLeftWidth=3.12f;child.style.borderRightWidth=1.52f;
        child.style.borderBottomWidth=2;child.style.borderTopWidth=.4f;
        child.style.paddingTop=2.3f;child.style.paddingBottom=1.4f;
        child.style.paddingLeft=2;child.style.paddingRight=1;
        child.style.marginLeft=2.2f;child.style.marginTop=1.35f;
        parent.Add(child);
        return child;
    }
    void Read(VisualElement e)
    {
        Note(e.layout); Note(e.worldBound); Note(e.resolvedStyle.width);Note(e.resolvedStyle.height);
        var r=e.resolvedStyle;
        Note(r.left);Note(r.top);Note(e.contentRect);
        Note(r.marginLeft);Note(r.marginTop);Note(r.paddingLeft);Note(r.paddingTop);
        Note(r.borderLeftWidth);Note(r.borderTopWidth);Note(r.borderBottomWidth);Note(r.borderRightWidth);
    }
    void Update()
    {
        if(complete||++tick%4!=0)return;
        Note(root.scaledPixelsPerPoint);Note(root.layout);
        Read(card);Read(left);Read(right);Read(box);Read(strip);
        Check(card.layout.width>0&&right.layout.width>0,"No layout");End();
        switch(tick)
        {
            case 4:board.panelSettings.scale=2;break;
            case 8:board.panelSettings.scale=480f/820f;break;
            case 12:card.style.width=Length.Percent(65);right.style.left=Length.Percent(48);break;
            case 16:card.style.translate=new Translate(4.53f,2.38f);break;
            case 20:board.panelSettings.scale=3.25f;break;
            case 24:card.style.translate=StyleKeyword.Null;board.panelSettings.scale=1.6f;break;
            case 28:board.panelSettings.scale=1;break;
            case 32:complete=true;break;
        }
    }
}
