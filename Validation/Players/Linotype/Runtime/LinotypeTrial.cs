using System;
using UnityEngine;
using UnityEngine.UIElements;
using Mode = UnityEngine.UIElements.VisualElement.MeasureMode;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class LinotypeTrial : MonoBehaviour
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
    public Font face;
    int tick;
    TextField field;
    void Start()
    {
        field=new TextField { value="Wii W" };
        board.rootVisualElement.Add(field);
        field.style.width=255; field.style.height=60;
        field.style.unityFontDefinition=FontDefinition.FromFont(face);
        field.style.fontSize=18;
        field.style.unityTextAlign=TextAnchor.UpperLeft;
        field.style.whiteSpace=WhiteSpace.NoWrap;
        field.textEdition.hideSoftKeyboard=true;
    }
    void Point(Vector2 p)
    {
        Note(float.IsFinite(p.x));Note(float.IsFinite(p.y));
        Note(float.IsFinite(p.x)?p.x:0);Note(float.IsFinite(p.y)?p.y:0);
    }
    void Record()
    {
        ITextSelection selection=field.textSelection;
        Note(field.cursorIndex);Note(field.selectIndex);
        Note((int)field.verticalScrollerVisibility);
        Note(field.multiline);Note(field.isPasswordField);Note(field.isReadOnly);
        Note(field.value.Length);Note(field.text.Length);
        Note(ReferenceEquals(field.Q<TextElement>(),selection));
        var scroller=field.Q<ScrollView>();
        Note(scroller!=null);
        Note(scroller==null?-1:(int)scroller.verticalScrollerVisibility);
        Point(field.cursorPosition);Point(selection.cursorPosition);
        Point(field.MeasureTextSize("iWi",float.NaN,Mode.Undefined,float.NaN,Mode.Undefined));
        Point(field.MeasureTextSize("Edit an entry",65,Mode.AtMost,float.NaN,Mode.Undefined));
        Point(field.MeasureTextSize(field.text,59.25f,Mode.Exactly,23.5f,Mode.Exactly));
        for(int i=0;i<5;i++) Point(selection.GetCursorPositionFromStringIndex(i));
        Check(field.cursorIndex==selection.cursorIndex,"Selection owner");
        End();
    }
    void Update()
    {
        if(complete)return;
        switch(++tick)
        {
            case 5: Record();field.SelectRange(1,4);break;
            case 9: Record();field.SelectRange(3,3);break;
            case 13: Record();field.style.fontSize=24;field.style.letterSpacing=1;break;
            case 17:
                Record();field.style.width=48;field.style.whiteSpace=WhiteSpace.Normal;
                field.multiline=true;break;
            case 21:
                Record();field.value="Wi\niW";field.SelectRange(3,1);
                field.verticalScrollerVisibility=ScrollerVisibility.Auto;break;
            case 25:
                Record();field.SetValueWithoutNotify("Line 1\nLine 2\nLine 3\nLine 4");
                field.verticalScrollerVisibility=ScrollerVisibility.AlwaysVisible;break;
            case 29:
                Record();field.isReadOnly=true;field.SelectRange(4,0);break;
            case 33:
                Record();field.multiline=false;field.isReadOnly=false;
                field.style.width=270;field.value="WiWi";field.isPasswordField=true;field.SelectRange(2,2);break;
            case 37:
                Record();field.isPasswordField=false;field.style.fontSize=18;
                field.style.letterSpacing=0;field.style.unityTextAlign=TextAnchor.MiddleCenter;break;
            case 41:
                Record();field.verticalScrollerVisibility=ScrollerVisibility.Hidden;
                field.SetValueWithoutNotify("Wi\niW");break;
            case 45:
                Record();field.multiline=true;field.verticalScrollerVisibility=ScrollerVisibility.Hidden;break;
            case 49:
                Record();complete=true;break;
        }
    }
}
