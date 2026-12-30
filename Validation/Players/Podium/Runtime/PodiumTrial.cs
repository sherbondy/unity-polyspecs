using System;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PodiumTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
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
        label.SetText("Points {0:0}",120f);
        label.ForceMeshUpdate();
        var info=label.textInfo; Note(info.characterCount); Note(info.lineCount);Note(info.materialCount);
        for(int i=0;i<info.characterCount;i++){
            var c=info.characterInfo[i];
            Note(c.character); Note(c.isVisible); Note(c.origin); Note(c.xAdvance);
        }
        Check(info.characterCount==10,"points");
        End();
        label.CrossFadeColor(new Color(.2f,.4f,.7f,1f),.1f,false,true);
    }
    void Update(){
        if(complete||!label)return;
        var col=label.canvasRenderer.GetColor();
        Note(col.r);Note(col.g);Note(col.b);Note(col.a);
        if(++tick==6){
            Check(Mathf.Abs(col.g-.4f)<.001f,"tint");
            End();label.CrossFadeAlpha(.2f,.1f,false);
        }else if(tick==12){
            Check(Mathf.Abs(col.a-.2f)<.001f,"alpha");
            End();complete=true; Destroy(root);
        }
    }
}
