using System;
using UnityEngine;
using TMPro;
using System.Collections.Generic;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TypecaseTrial : MonoBehaviour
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
    GameObject root;
    TextMeshProUGUI label;
    TMP_FontAsset body,extra;
    bool enabledBefore;
    int tick;
    void Start() {
        enabledBefore=TMP_Settings.useOSFontFallbacks;
        TMP_Settings.useOSFontFallbacks=true;
        body=TMP_FontAsset.CreateFontAsset(sourceFont,40,5,UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA,512,512);
        Check(body!=null,"primary");
        Check(body.TryAddCharacters("PS"),"base glyphs");
        body.atlasPopulationMode=AtlasPopulationMode.Static;
        body.fallbackFontAssetTable=new List<TMP_FontAsset>();
        root=new GameObject("Bilingual",typeof(RectTransform));
        root.AddComponent<Canvas>().renderMode=RenderMode.WorldSpace;
        var cell=new GameObject("Title",typeof(RectTransform));cell.SetActive(false);
        cell.transform.SetParent(root.transform,false);
        label=cell.AddComponent<TextMeshProUGUI>();
        label.font=body;
        label.fontSize=32;
        label.rectTransform.sizeDelta=new Vector2(280,64);
        label.text="PS";
        cell.SetActive(true);
        Note(TMP_Settings.useOSFontFallbacks);Note(body.HasCharacter('P'));Note(body.HasCharacter('\u05d1'));
        End();
    }
    void Sample(string text,int count){
        label.text=text;
        label.ForceMeshUpdate();
        Canvas.ForceUpdateCanvases();
        var info=label.textInfo;
        Note(info.characterCount); Note(info.materialCount);
        Check(info.characterCount==text.Length,"length");
        Check(info.materialCount==(count==0?1:2),"materials");
        for(int i=0;i<info.characterCount;i++){
            var c=info.characterInfo[i];
            Note(c.character);Note(c.isVisible);Note(c.materialReferenceIndex);
            Check(c.isVisible&&c.character==text[i]&&c.textElement.unicode==text[i],"lookup");
            if(text[i]=='\u05d1'){
                extra??=c.fontAsset;
                Check(c.fontAsset!=null&&c.fontAsset!=body&&c.fontAsset==extra,"reused font");
                if(c.fontAsset!=null){
                    Note(c.fontAsset.atlasPopulationMode==AtlasPopulationMode.DynamicOS);
                    Note(c.fontAsset.HasCharacter(text[i]));
                    Note(c.fontAsset.characterLookupTable.ContainsKey(text[i]));
                    Note(c.textElement.glyphIndex!=0);
                }
            }else Check(c.fontAsset==body,"primary retained");
        }
        if(count>0){
            var page=label.GetComponentInChildren<TMP_SubMeshUI>(true);
            Check(page!=null&&page.fontAsset==extra,"submesh");
            if(page!=null){
                Note(info.meshInfo[1].vertexCount); Note(page.gameObject.activeSelf);
                Note(page.canvasRenderer.GetMaterial()!=null);
                Check(info.meshInfo[1].vertexCount==4*count,"glyph quads");
            }
        }
        End();
    }
    void LateUpdate(){
        if(complete)return;
        switch(++tick){
            case 1:Sample("PS\u05d1",1);break;
            case 2:Sample("PS",0);break;
            case 3:Sample("P\u05d1S\u05d1",2);break;
            case 4:
                Sample("\u05d1SP",1);
                TMP_Settings.useOSFontFallbacks=enabledBefore;
                Destroy(root);complete=true;break;
        }
    }
}
