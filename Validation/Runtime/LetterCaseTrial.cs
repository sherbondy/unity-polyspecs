using System;
using TMPro;
using UnityEngine;

// The build supplies the fallback through TextCore. The Unity reference
// explicitly selects the same face to avoid depending on a Mac's fonts.
public sealed class LetterCaseTrial : MonoBehaviour
{
    public TextMeshProUGUI caption;
    public bool complete;
    public string failure;
    public int count,checks;
    public float[] samples=new float[240];
    int cursor;

    public const string FontPath="Assets/PolySpecs Font Test/NotoEmoji.ttf";
    public const string Primary="Fonts & Materials/LiberationSans SDF";
    public const string Initial="A\U0001F60AV";

    void Check(bool passed)
    {
        if(!passed)throw new InvalidOperationException("Glyph check "+checks);
        ++checks;
    }

    public static TextMeshProUGUI Display(Camera camera,TMP_FontAsset face)
    {
        var canvas=new GameObject("Board",typeof(RectTransform)).AddComponent<Canvas>();
        canvas.renderMode=RenderMode.WorldSpace;
        canvas.worldCamera=camera;
        canvas.transform.position=Vector3.forward;
        canvas.transform.localScale=Vector3.one*.001f;
        var label=new GameObject("Line",typeof(RectTransform));
        label.transform.SetParent(canvas.transform,false);
        var text=label.AddComponent<TextMeshProUGUI>();
        text.font=face;
        text.fontSize=42;
        text.rectTransform.sizeDelta=new Vector2(200,90);
        text.alignment=TextAlignmentOptions.TopLeft;
        text.text=Initial;
        return text;
    }

    public void Read(string value,int code)
    {
        caption.text=value;
        caption.ForceMeshUpdate(true,true);
        var info=caption.textInfo;
        Check(info.characterCount==3&&info.lineCount==1);
        Check(info.materialCount==2&&info.meshInfo[0].vertexCount==8&&info.meshInfo[1].vertexCount==4);
        var glyph=info.characterInfo[1];
        Check(glyph.isVisible&&glyph.textElement.unicode==(uint)code&&glyph.materialReferenceIndex==1);
        samples[count++]=info.characterCount;
        samples[count++]=info.materialCount;
        samples[count++]=info.meshInfo[0].vertexCount;
        samples[count++]=info.meshInfo[1].vertexCount;
        samples[count++]=caption.preferredWidth;
        samples[count++]=caption.preferredHeight;
        for(int i=0;i<3;i++){
            var c=info.characterInfo[i];
            samples[count++]=c.textElement.unicode;
            samples[count++]=c.textElement.glyphIndex;
            samples[count++]=c.isVisible?1:0;
            samples[count++]=c.materialReferenceIndex;
            samples[count++]=c.vertexIndex;
            samples[count++]=c.origin;
            samples[count++]=c.xAdvance;
            samples[count++]=c.bottomLeft.x;
            samples[count++]=c.bottomLeft.y;
            samples[count++]=c.topRight.x;
            samples[count++]=c.topRight.y;
            samples[count++]=c.ascender;
            samples[count++]=c.descender;
            samples[count++]=c.baseLine;
        }
        Check(glyph.topRight.x>glyph.bottomLeft.x&&glyph.topRight.y>glyph.bottomLeft.y);
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            switch(cursor++){
                case 0:Read(Initial,0x1f60a);break;
                case 1:Read("B\U0001F30DW",0x1f30d);break;
                case 2:Read("C\U0001F44BX",0x1f44b);break;
                case 3:Read("D\U0001F3AEZ",0x1f3ae);break;
                case 4:Read(Initial,0x1f60a);complete=true;break;
            }
        }catch(Exception e){failure=e.Message;}
    }
}
