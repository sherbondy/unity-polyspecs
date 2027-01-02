using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.TextCore;
using UnityEngine.TextCore.LowLevel;
using UnityEngine.TextCore.Text;

// Populate small dynamic pages, lay out the same headline twice, drop
// the atlas and typeset different characters. Run on both render modes.
public sealed class SpecimenTrial : MonoBehaviour
{
    public Font font;
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    FontAsset face;
    int tick;

    void Check(bool success, string why)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = why;
    }

    void Note(float x)
    {
        Check(float.IsFinite(x), "measurement");
        samples[count++] = x;
    }

    void End() => sections[stage++] = count;
    void Open(bool bitmap)
    {
        face = FontAsset.CreateFontAsset(font, 36, bitmap ? 1 : 4,
            bitmap ? GlyphRenderMode.SMOOTH : GlyphRenderMode.SDFAA, 128, 128,
            AtlasPopulationMode.Dynamic, true);
        Check(face && face.sourceFontFile == font, "import");
        Check(face.IsBitmap() == bitmap, "texture type");
        Note(face.atlasWidth); Note(face.atlasHeight); Note(face.atlasPadding);
        Note(face.atlasTextureCount); Note(face.IsBitmap() ? 1 : 0);
        var metrics = face.faceInfo;
        Note(metrics.meanLine); Note(metrics.capLine); Note(metrics.tabWidth);
        float cap = metrics.capLine;
        metrics.meanLine += .25f;
        metrics.capLine += 1;
        metrics.scale = .875f;
        Check(face.faceInfo.capLine == cap, "metric copy");
        face.faceInfo = metrics;
        face.regularStyleWeight = bitmap ? 0 : .125f;
        face.boldStyleWeight = bitmap ? .125f : .3125f;
        Note(face.faceInfo.meanLine); Note(face.faceInfo.capLine);
        Note(face.faceInfo.scale); Note(face.regularStyleWeight); Note(face.boldStyleWeight);
        End();
    }

    void Add(string alphabet, bool expectMany)
    {
        bool ok = face.TryAddCharacters(alphabet, out string missing, false);
        Check(ok && string.IsNullOrEmpty(missing), "new characters");
        var pages = face.atlasTextures;
        int n = face.atlasTextureCount;
        Note(n);
        Check(n <= pages.Length && pages[0] == face.atlasTexture, "active pages");
        Check(!expectMany || n > 1, "spill");
        for (int i = 0; i < n; ++i)
        {
            Note(pages[i].width); Note(pages[i].height);
            Check(pages[i].width == face.atlasWidth && pages[i].height == face.atlasHeight, "allocated size");
            for (int j = 0; j < i; ++j) Check(pages[j] != pages[i], "separate pages");
        }
        var seen = new List<Glyph>();
        foreach (char ch in alphabet)
        {
            var g = Lookup(ch);
            bool duplicate = false;
            var box = g.glyphRect;
            Check(g.atlasIndex >= 0 && g.atlasIndex < n, "page index");
            Check(box.width > 0 && box.height > 0 && box.x >= 0 && box.y >= 0 &&
                  box.x + box.width <= face.atlasWidth && box.y + box.height <= face.atlasHeight, "inside atlas");
            foreach (var other in seen)
            {
                if (g.index == other.index) { duplicate = true; break; }
                if (g.atlasIndex != other.atlasIndex) continue;
                var r = other.glyphRect;
                Check(r.x + r.width <= box.x || box.x + box.width <= r.x ||
                    r.y + r.height <= box.y || box.y + box.height <= r.y, "overlap");
            }
            if (!duplicate) seen.Add(g);
            Note(g.index); Note(g.atlasIndex);
            Note(box.x); Note(box.y); Note(box.width); Note(box.height);
        }
        Note(seen.Count);
        End();
    }

    Glyph Lookup(char code)
    {
        Check(face.TryGetGlyphIndex(code, out var index), "glyph mapping");
        Check(face.TryGetGlyphMetrics(index, out var metrics), "metrics");
        // Third-party mesh builders also read the published atlas rectangles.
#pragma warning disable CS0618
        var item = face.glyphLookupTable[index];
#pragma warning restore CS0618
        return new Glyph { index = index, metrics = metrics, scale = item.scale,
            glyphRect = item.glyphRect, atlasIndex = item.atlasIndex };
    }

    float Layout(string word)
    {
        var a = Lookup('A');
        var v = Lookup('V');
        var first = new GlyphValueRecord(0, .125f, -1.5f, 0);
        var next = first;
        next.xPlacement = -.25f; next.yPlacement = 0; next.xAdvance = 0;
        var pair = new GlyphPairAdjustmentRecord(new GlyphAdjustmentRecord(a.index, first),
            new GlyphAdjustmentRecord(v.index, next));
        var left = pair.firstAdjustmentRecord;
        var right = pair.secondAdjustmentRecord;
        float x = 0;
        uint last = 0;
        for (int i = 0; i < word.Length; ++i)
        {
            if (word[i] == '\t')
            {
                float tab = face.tabMultiple * face.faceInfo.tabWidth;
                Check(tab > 0, "tab size");
                x = (Mathf.Floor(x / tab) + 1) * tab;
                last = 0;
                continue;
            }
            var glyph = Lookup(word[i]);
            var adjustment = default(GlyphValueRecord);
            if (glyph.index == right.glyphIndex && last == left.glyphIndex)
                adjustment = right.glyphValueRecord;
            if (glyph.index == left.glyphIndex && i + 1 < word.Length && word[i+1] == 'V')
                adjustment = left.glyphValueRecord;
            var m = glyph.metrics;
            float scale = glyph.scale * face.faceInfo.scale;
            Note(x + scale * (m.horizontalBearingX + adjustment.xPlacement));
            Note(scale * (m.horizontalBearingY + adjustment.yPlacement));
            Note(m.width * scale); Note(m.height * scale);
            x += scale * (m.horizontalAdvance + adjustment.xAdvance);
            Note(x);
            last = glyph.index;
        }
        Note(x);
        return x;
    }

    void Update()
    {
        if (complete) return;
        try
        {
            switch (tick % 5)
            {
                case 0: Open(tick != 0); break;
                case 1: Add("AVATAR", false); break;
                case 2: Add("Café0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", true); break;
                case 3:
                    float first = Layout("AVATAR\tCafé");
                    Check(Layout("AVATAR\tCafé") == first, "repeat");
                    End();
                    break;
                case 4:
                    face.ClearFontAssetData();
                    Check(face.atlasTextureCount == 1, "page reset");
                    Add("SPECS", false);
                    Destroy(face);
                    break;
            }
            complete = ++tick == 10;
        }
        catch (Exception ex) { failure = "Typography " + tick + " " + ex.Message; }
    }
}
