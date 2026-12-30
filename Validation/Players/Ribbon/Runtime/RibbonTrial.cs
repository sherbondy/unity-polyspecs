using System;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RibbonTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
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

    public Font sourceFont;
    TextMeshProUGUI label;
    GameObject root;
    int tick;
    void Start() {
        root=new GameObject("HUD",typeof(RectTransform));
        var canvas=root.AddComponent<Canvas>(); canvas.renderMode=RenderMode.WorldSpace;
        var item=new GameObject("Points",typeof(RectTransform));
        item.transform.SetParent(root.transform,false);
        item.SetActive(false);
        var face=TMP_FontAsset.CreateFontAsset(sourceFont,40,5,UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA,512,512);
        Check(face!=null,"missing font");
        label=item.AddComponent<TextMeshProUGUI>();
        label.font=face; label.fontSize=32;
        label.rectTransform.sizeDelta=new Vector2(280,92);
        label.text="Points 100";
        item.SetActive(true);
        Note(label.fontSize);Note(label.text=="Points 100"); Note(label.enabled);Note(label.canvasRenderer!=null);
        End();
        label.richText=true;
        label.textWrappingMode=TextWrappingModes.Normal;
        label.alignment=TextAlignmentOptions.TopLeft;
        label.text="<link=\"A\">Open</link> <color=#00CCEE><link=\"B\">Map</link></color>";
        label.ForceMeshUpdate();
        var info=label.textInfo;
        Check(info.characterCount==8&&info.linkCount==2,"markup");
        Note(info.characterCount); Note(info.linkCount); Note(info.lineCount);
        for(int i=0;i<info.linkCount;i++){
            var link=info.linkInfo[i];
            Note(link.GetLinkText()==(i==0?"Open":"Map"));
            Note(link.GetLinkID()==(i==0?"A":"B"));
            Note(link.linkTextfirstCharacterIndex); Note(link.linkTextLength);
        }
        End();
        Hits();
        int rebuilds=0;
        label.OnPreRenderText+=t=>rebuilds++;
        label.rectTransform.sizeDelta=new Vector2(102,138);
        label.SetLayoutDirty(); label.SetVerticesDirty();
        TMP_UpdateRegistry.RegisterCanvasElementForLayoutRebuild(label);
        TMP_UpdateRegistry.RegisterCanvasElementForGraphicRebuild(label);
        Canvas.ForceUpdateCanvases();
        Note(info.lineCount);Note(rebuilds);Note(label.rectTransform.rect);Note(label.preferredWidth);Note(label.preferredHeight);
        Check(info.lineCount==2,"no wrap");
        Check(rebuilds!=0,"refresh");
        End();
        label.transform.localRotation=Quaternion.Euler(0,0,13);
        label.transform.localScale=new Vector3(1.3f,.9f,1);
        label.ForceMeshUpdate();
        Hits();
        complete=true;Destroy(root);
    }
    void Hits(){
        var info=label.textInfo;
        for(int i=0;i<info.characterCount;i++){
            var ch=info.characterInfo[i];
            if(!ch.isVisible)continue;
            var point=label.transform.TransformPoint((ch.bottomLeft+ch.topRight)/2f);
            int k=TMP_TextUtilities.FindIntersectingCharacter(label,point,null,true);
            int n=TMP_TextUtilities.FindIntersectingLink(label,point,null);
            Note(k);Note(n);
            Note(TMP_TextUtilities.FindIntersectingWord(label,point,null));
            Note(TMP_TextUtilities.GetCursorIndexFromPosition(label,point,null));
            Check(k==i,"character");
            Check(n==(i<4?0:1),"link");
        }
        Note(TMP_TextUtilities.FindIntersectingLink(label,new Vector3(-800,-800,0),null));
        End();
    }
}
