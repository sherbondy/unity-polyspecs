using System;
using UnityEngine;
using UnityEngine.UIElements;
using Mode = UnityEngine.UIElements.VisualElement.MeasureMode;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SlabTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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
    Label text;
    void Info()
    {
        var s=text.style;
        var r=text.resolvedStyle;
        var a=s.unityTextAutoSize;
        Note((int)s.unityTextGenerator.keyword);Note((int)s.unityTextGenerator.value);Note((int)r.unityTextGenerator);
        Note((int)a.keyword);Note((int)a.value.mode);Note(a.value.minSize.value);Note(a.value.maxSize.value);
        Note(r.fontSize);Note(r.letterSpacing);
        Size(text.MeasureTextSize("Eight",12.5f,Mode.Exactly,18.5f,Mode.Exactly));
        Size(text.MeasureTextSize("Eight",float.NaN,Mode.Undefined,float.NaN,Mode.Undefined));
        Size(text.MeasureTextSize("Eight",56f,Mode.AtMost,32f,Mode.AtMost));
        if(tick>0){
            Note(text.contentRect);
            var selection=text.selection;
            Note(text.isElided);
            for(int i=0;i<=text.text.Length;i++) Size(selection.GetCursorPositionFromStringIndex(i));
        }
        Check(text.text=="Eight stars","Unexpected text");
        End();
    }
    void Size(Vector2 p)
    {
        Note(float.IsFinite(p.x));Note(float.IsFinite(p.y));
        Note(float.IsFinite(p.x)?p.x:0);Note(float.IsFinite(p.y)?p.y:0);
    }
    void Start()
    {
        text=new Label("Eight stars");
        Info();
        board.rootVisualElement.Add(text);
        text.style.unityFontDefinition=FontDefinition.FromFont(face);
        text.style.fontSize=18;text.style.width=149;text.style.height=60;
        text.style.unityTextAlign=TextAnchor.UpperLeft;
        text.style.whiteSpace=WhiteSpace.NoWrap;
        text.selection.isSelectable=true;
    }
    void Update()
    {
        if(complete)return;
        switch(++tick){
            case 5: Info();text.style.unityTextAutoSize=new TextAutoSize(TextAutoSizeMode.BestFit,9,38);break;
            case 9: Info();text.style.width=76;text.style.height=39;break;
            case 13: Info();text.style.whiteSpace=WhiteSpace.Normal;break;
            case 17: Info();text.style.width=295;text.style.height=90;break;
            case 21: Info();text.style.unityTextGenerator=UnityEngine.TextGeneratorType.Standard;break;
            case 25: Info();text.style.unityTextAutoSize=TextAutoSize.None();break;
            case 29: Info();text.style.unityTextGenerator=StyleKeyword.Null;text.style.unityTextAutoSize=StyleKeyword.Null;break;
            case 33: Info();complete=true;break;
        }
    }
}
