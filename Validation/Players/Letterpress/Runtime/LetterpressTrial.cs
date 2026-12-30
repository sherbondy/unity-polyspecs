using System;
using UnityEngine;
using UnityEngine.UIElements;
using Mode = UnityEngine.UIElements.VisualElement.MeasureMode;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LetterpressTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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
    public Font face;

    int tick;
    Label label;
    ITextSelection selection;
    Label auto;

    void Start()
    {
        label=new Label("Map");
        Point(label.MeasureTextSize("map",float.NaN,Mode.Undefined,float.NaN,Mode.Undefined));
        Point(label.MeasureTextSize("map",12.5f,Mode.Exactly,18.5f,Mode.Exactly));
        End();
        var root=board.rootVisualElement;
        root.Add(label);
        label.style.unityFontDefinition=FontDefinition.FromFont(face);
        label.style.fontSize=18;
        label.style.width=238;
        label.style.height=84;
        label.style.unityTextAlign=TextAnchor.UpperLeft;
        label.style.paddingLeft=6;label.style.paddingTop=4;
        label.style.paddingRight=3;label.style.paddingBottom=2;
        label.style.whiteSpace=WhiteSpace.NoWrap;
        selection=label.selection;
        selection.isSelectable=true;
        auto=new Label("Map");
        auto.style.unityFontDefinition=FontDefinition.FromFont(face);
        auto.style.fontSize=18;
        auto.style.alignSelf=Align.FlexStart;
        root.Add(auto);
    }
    void Point(Vector2 p)
    {
        Note(float.IsFinite(p.x));Note(float.IsFinite(p.y));
        Note(float.IsFinite(p.x)?p.x:0);Note(float.IsFinite(p.y)?p.y:0);
    }
    void Checkpoint(int end)
    {
        Note(label.isElided);
        Note(label.contentRect);Note(auto.contentRect);
        Point(label.MeasureTextSize(label.text,float.NaN,Mode.Undefined,float.NaN,Mode.Undefined));
        Point(label.MeasureTextSize("Map",29.5f,Mode.AtMost,16.75f,Mode.AtMost));
        Point(label.MeasureTextSize("Map",40.5f,Mode.Exactly,24.125f,Mode.Exactly));
        Point(label.MeasureTextSize("Map",float.NaN,Mode.Undefined,float.NaN,Mode.Undefined,32f));
        Point(label.MeasureTextSize("Map of the sky",65.25f,Mode.AtMost,float.NaN,Mode.Undefined));
        Point(label.MeasureTextSize("ii",float.NaN,Mode.Undefined,float.NaN,Mode.Undefined));
        Point(label.MeasureTextSize("WW",float.NaN,Mode.Undefined,float.NaN,Mode.Undefined));
        for (int i=0;i<=end;i++){
            Point(selection.GetCursorPositionFromStringIndex(i));
        }
        selection.SelectRange(1,1);
        Point(selection.cursorPosition);
        Check(label.panel!=null&&selection.isSelectable,"caption ready");
        End();
    }

    void Update()
    {
        if(complete)return;
        switch(++tick){
            case 5:
                Checkpoint(3);
                label.style.fontSize=24;
                label.text="Points 12";
                auto.text="Points 12";auto.style.fontSize=24;
                break;
            case 9:
                Checkpoint(9);
                label.text="Hi\nMap";
                auto.text=label.text;
                break;
            case 13:
                Checkpoint(6);
                label.style.unityTextAlign=TextAnchor.MiddleCenter;
                break;
            case 17:
                Checkpoint(6);
                label.style.whiteSpace=WhiteSpace.Normal;
                label.style.width=118;
                label.style.height=132;
                label.style.unityTextAlign=TextAnchor.UpperLeft;
                label.text="Map of the sky";
                auto.text=label.text;
                break;
            case 21:
                Checkpoint(14);
                label.style.whiteSpace=WhiteSpace.NoWrap;
                label.style.overflow=Overflow.Hidden;
                label.style.textOverflow=TextOverflow.Ellipsis;
                label.style.width=95;
                break;
            case 25:
                Checkpoint(4);
                label.style.width=340;
                break;
            case 29:
                Checkpoint(14);
                label.text="<size=18>Map</size> 2";
                auto.text=label.text;
                break;
            case 33:
                Checkpoint(5);
                label.style.fontSize=16;
                label.style.letterSpacing=2;
                label.text="A V";
                auto.text=label.text;
                break;
            case 37:
                Checkpoint(3);complete=true;
                break;
        }
    }
}
