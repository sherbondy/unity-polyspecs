using System;
using UnityEngine;
using TMPro;
using UnityEngine.TextCore.LowLevel;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MagazineTrial : MonoBehaviour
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
    void Start() {
        var f=TMP_FontAsset.CreateFontAsset(sourceFont,38,5,GlyphRenderMode.SDFAA,128,128);
        Check(f,"load");
        f.isMultiAtlasTexturesEnabled=true;
        Note(f.atlasTextureCount); Note(f.faceInfo.pointSize); End();
        const string tiles="ABCDEFGHIJKLMNabcdefghijklm0123456789";
        Note(f.TryAddCharacters(tiles,out string miss,true)); Note(string.IsNullOrEmpty(miss));
        Note(f.atlasTextureCount); Note(f.characterTable.Count); Note(f.glyphTable.Count);
        Check(f.atlasTextureCount>1,"multiple");
        foreach(var c in tiles){
            Check(f.HasCharacter(c),"retained");
            var g=f.characterLookupTable[c].glyph;
            Note(g.index); Note(g.atlasIndex); Note(g.glyphRect.x);Note(g.glyphRect.y);
        }
        End();
        var last=f.atlasTextures[f.atlasTextureCount-1];
        f.ClearFontAssetData(true); Note(f.atlasTextureCount); Note(f.atlasTexture.width);
        Note(f.characterTable.Count); Note(f.glyphTable.Count); Note(last==null);End();
        var coin=new uint[]{36,37,48,50,53,56,48,48};
        Note(f.TryAddCharacters(coin,out uint[] missing,true));
        Note(missing==null?0:missing.Length); Note(f.characterTable.Count); Note(f.atlasTexture.width); Note(f.atlasTexture.height); End();
        Note(f.TryAddCharacters(new uint[]{0x10feffu,36},out uint[] unplaced)); Note(unplaced.Length); Note(unplaced[0]);
        Note(f.HasCharacter(36)); Note(f.HasCharacter(0x10feff)); End();
        complete=true;
    }
}
