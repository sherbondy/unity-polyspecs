using System;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
using DamageNumbersPro;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ReviveTrial : MonoBehaviour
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
    RectTransform area;
    DamageNumberGUI origin;
    DamageNumber badge;
    int tick,returns;
    void Start() {
        var root=new GameObject("Battle",typeof(RectTransform));
        var canvas=root.AddComponent<Canvas>(); canvas.renderMode=RenderMode.WorldSpace;
        area=(RectTransform)root.transform;
        var face=TMP_FontAsset.CreateFontAsset(sourceFont,40,5,UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA,512,512);
        Check(face!=null,"missing font");
        var marker=new GameObject("Hit",typeof(RectTransform));marker.SetActive(false);
        marker.transform.SetParent(area,false);
        for(int i=0;i<2;++i){
            var cell=new GameObject(i==0?"TMPA":"TMPB",typeof(RectTransform));
            cell.transform.SetParent(marker.transform,false);
            var label=cell.AddComponent<TextMeshProUGUI>();
            label.font=face; label.fontSize=32;
            label.alignment=TextAlignmentOptions.Center;
            label.rectTransform.sizeDelta=new Vector2(220,64);
            label.text="";
        }
        origin=marker.AddComponent<DamageNumberGUI>();
        origin.permanent=true; origin.enablePooling=true; origin.enableLerp=false;
        origin.enableScaleFadeIn=false;origin.enableOffsetFadeIn=false;
        badge=origin.SpawnGUI(area,new Vector2(-60,30),125f);
        Note(badge.number);Note(badge.gameObject.activeSelf);Note(badge!=origin);Note(badge.transform.parent==area);End();
    }
    void Sample(float n){
        var label=badge.GetTextMesh(); var tm=badge.GetTextMeshs();
        Note(tm.Length); Note(badge.number); Note(label.text.Length);
        Note(label.text.Contains(n.ToString("0")));
        Note(badge.GetPosition());
        Note(label.textInfo.characterCount);
        Check(badge.number==n,"amount");
        Check(label.text.Contains(n.ToString("0")),"digits");
        Check(label.textInfo.characterCount>=2,"mesh");
    }
    void LateUpdate(){
        if(complete||badge==null)return;
        ++tick;
        if(tick==5){
            Sample(125f);
            badge.SetColor(new Color(.2f,.8f,.55f,1)); badge.number=250f; badge.UpdateText(); End();
        }
        if(tick==8){
            Sample(250f);
            var prev=badge;
            badge.OnDespawn+=()=>returns++;
            badge.DestroyDNP();
            Note(badge.gameObject.activeSelf);Note(returns);
            badge=origin.SpawnGUI(area,new Vector2(10,30),75f);
            Note(prev==badge);Check(prev==badge,"reuse");
            End();
        }
        if(tick==13){
            Sample(75f);End();
            badge.DestroyDNP(); Note(badge.gameObject.activeSelf);Note(returns);
            Note(origin.gameObject.activeSelf); End();
            complete=true;Destroy(area.gameObject);
        }
    }
}
