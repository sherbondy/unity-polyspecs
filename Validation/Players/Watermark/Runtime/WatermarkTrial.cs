using System;
using UnityEngine;
using TMPro;
using System.Collections.Generic;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class WatermarkTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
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
    GameObject root;
    TextMeshProUGUI label;
    TMP_FontAsset primary,fallback;
    Mask clip;
    int tick;
    void Start() {
        primary=TMP_FontAsset.CreateFontAsset(sourceFont,40,5,UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA,512,512);
        fallback=TMP_FontAsset.CreateFontAsset(sourceFont,40,5,UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA,512,512);
        Check(primary&&fallback&&primary!=fallback,"two font assets");
        primary.name="Headlines";fallback.name="Numbers";
        Check(primary.TryAddCharacters("PS",out string miss),"header font");
        Check(fallback.TryAddCharacters("1357",out miss),"number font");
        primary.atlasPopulationMode=AtlasPopulationMode.Static;
        fallback.atlasPopulationMode=AtlasPopulationMode.Static;
        primary.fallbackFontAssetTable=new List<TMP_FontAsset>{fallback};
        root=new GameObject("Score panel",typeof(RectTransform));
        var canvas=root.AddComponent<Canvas>(); canvas.renderMode=RenderMode.WorldSpace;
        var panel=new GameObject("Cutout",typeof(RectTransform)); panel.transform.SetParent(root.transform,false);
        panel.AddComponent<Image>(); clip=panel.AddComponent<Mask>();clip.enabled=false;
        var cell=new GameObject("Score",typeof(RectTransform));
        cell.SetActive(false);cell.transform.SetParent(panel.transform,false);
        label=cell.AddComponent<TextMeshProUGUI>();
        label.font=primary;label.fontSize=32;
        label.rectTransform.sizeDelta=new Vector2(220,64);
        label.text="PS13";cell.SetActive(true);
        Note(primary.HasCharacter('S')); Note(!primary.HasCharacter('1'));
        Note(fallback.HasCharacter('1'));Note(label.font==primary); End();
    }
    void Sample(string text,int digits){
        label.text=text;
        label.ForceMeshUpdate();
        Canvas.ForceUpdateCanvases();
        var info=label.textInfo;
        int mats=digits==0?1:2;
        Check(info.materialCount==mats,"materials");
        Note(info.characterCount); Note(info.materialCount);
        for(int i=0;i<info.characterCount;i++){
            var c=info.characterInfo[i];
            Note(c.character);Note(c.isVisible);Note(c.materialReferenceIndex);
            Note(c.fontAsset==fallback);Note(c.vertexIndex);
        }
        Check(info.meshInfo[0].vertexCount==(text.Length-digits)*4,"primary vertices");
        Note(info.meshInfo[0].vertexCount);
        Note(label.canvasRenderer.materialCount);
        Note(TMP_MaterialManager.GetStencilID(label.gameObject));
        var page=label.GetComponentInChildren<TMP_SubMeshUI>(true);
        if(digits>0){
            Check(page!=null&&page.fontAsset==fallback,"fallback owner");
            Check(info.meshInfo[1].vertexCount==digits*4,"extra vertices");
            Note(info.meshInfo[1].vertexCount); Note(page.gameObject.activeSelf);
            Note(page.canvasRenderer.materialCount);Note(page.sharedMaterial!=null);
            Note(page.canvasRenderer.GetMaterial()!=null);
            Note(TMP_MaterialManager.GetStencilID(page.gameObject));
        }
        End();
    }
    void LateUpdate(){
        if(complete)return;
        switch(++tick){
            case 1:Sample("PS13",2);break;
            case 2:Sample("PS",0);break;
            case 3:Sample("P7S5",2);break;
            case 4:clip.enabled=true;Sample("P153S",3);break;
            case 5:clip.enabled=false;Sample("PS31",2);Destroy(root);complete=true;break;
        }
    }
}
