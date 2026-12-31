using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.TextCore;
using UnityEngine.TextCore.Text;
using UnityEngine.TextCore.LowLevel;
#pragma warning disable CS0618
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TopazTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[2048];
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

    void Start()
    {
        var atlas = FontAsset.CreateFontAsset(sourceFont, 40, 5, GlyphRenderMode.SDFAA, 512, 512,
            AtlasPopulationMode.Dynamic, true);
        Note(atlas.atlasWidth); Note(atlas.atlasHeight); Note(atlas.atlasPadding);
        Note(atlas.atlasTextureCount); Note(atlas.atlasTextures.Length);
        Note(atlas.IsBitmap()); Note(atlas.sourceFontFile == sourceFont);
        Check(!atlas.IsBitmap() && atlas.atlasTextures[0] == atlas.atlasTexture, "distance atlas");
        End();

        Note(atlas.regularStyleWeight); Note(atlas.boldStyleWeight);
        atlas.regularStyleWeight = .125f;
        atlas.boldStyleWeight = .375f;
        Note(atlas.regularStyleWeight); Note(atlas.boldStyleWeight);
        var face = atlas.faceInfo;
        float cap = face.capLine, middle = face.meanLine;
        Note(face.tabWidth); Note(face.scale); Note(cap); Note(middle);
        face.capLine = cap + 2;
        face.meanLine = middle - 3;
        face.scale = 1.25f;
        Note(face.capLine); Note(face.meanLine); Note(face.scale);
        Check(atlas.faceInfo.capLine == cap && atlas.faceInfo.meanLine == middle, "face copied");
        End();

        bool completeSet = atlas.TryAddCharacters("AVé1", out string missing, false);
        Note(completeSet); Note(string.IsNullOrEmpty(missing)); Note(atlas.HasCharacter('A'));
        Note(atlas.atlasTexture.width); Note(atlas.atlasTexture.height);
        Note(atlas.atlasTextures.Length);
        Check(completeSet && atlas.HasCharacter('V'), "score glyphs");
        End();

        var a = GlyphInfo(atlas, 'A');
        var v = GlyphInfo(atlas, 'V');
        Check(a.index != v.index && a.index != 0 && v.index != 0, "indices");
        End();

        var first = new GlyphValueRecord(1, 2, -3, 0);
        var second = first;
        second.xPlacement = -4; second.yPlacement = 5; second.xAdvance = 0;
        var pair = new GlyphPairAdjustmentRecord(new GlyphAdjustmentRecord(a.index, first),
            new GlyphAdjustmentRecord(v.index, second));
        Note(pair.firstAdjustmentRecord.glyphIndex); Note(pair.secondAdjustmentRecord.glyphIndex);
        Record(pair.firstAdjustmentRecord.glyphValueRecord);
        Record(pair.secondAdjustmentRecord.glyphValueRecord);
        Check(first.xPlacement == 1 && first.xAdvance == -3 && second.xPlacement == -4, "pair values");
        End();

        string symbol = char.ConvertFromUtf32(0x1F7E1);
        int point = char.ConvertToUtf32(symbol[0], symbol[1]);
        Note(symbol.Length); Note(point);
        Note(atlas.TryGetGlyphIndex((uint)point, out uint unknown)); Note(unknown);
        Check(point == 0x1F7E1, "supplementary character");
        End();

        var bitmap = FontAsset.CreateFontAsset(sourceFont, 24, 1, GlyphRenderMode.SMOOTH, 128, 128,
            AtlasPopulationMode.Dynamic, false);
        Note(bitmap.IsBitmap()); Note(bitmap.isMultiAtlasTexturesEnabled);
        Note(bitmap.atlasWidth); Note(bitmap.atlasHeight); Note(bitmap.atlasPadding);
        Note(bitmap.atlasTexture != atlas.atlasTexture);
        Check(bitmap.IsBitmap() && !atlas.IsBitmap(), "bitmap font");
        End();

        Note(bitmap.TryAddCharacters("AV", false));
        var small = GlyphInfo(bitmap, 'V');
        Note(small.index == v.index);
        Check(small.metrics.height < v.metrics.height, "separate sizes");
        End();
        complete = true;
    }

    Glyph GlyphInfo(FontAsset font, char ch)
    {
        bool named = font.TryGetGlyphIndex(ch, out uint index);
        bool read = font.TryGetGlyphMetrics(index, out var metrics);
        Note(named); Note(read);
        var g = new Glyph { index = index, metrics = metrics,
            glyphRect = new GlyphRect(3, 9, (int)metrics.width, (int)metrics.height), scale = .75f };
        Note(g.index); Note(g.metrics.width); Note(g.metrics.height);
        Note(g.metrics.horizontalBearingX); Note(g.metrics.horizontalBearingY); Note(g.metrics.horizontalAdvance);
        Note(g.glyphRect.x); Note(g.glyphRect.y); Note(g.glyphRect.width); Note(g.glyphRect.height);
        Note(g.scale);
        Check(named && read && g.metrics.height > 0, "metrics");
        return g;
    }

    void Record(GlyphValueRecord x)
    {
        Note(x.xPlacement); Note(x.yPlacement); Note(x.xAdvance); Note(x.yAdvance);
    }
}
