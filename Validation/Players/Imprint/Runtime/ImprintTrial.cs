using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ImprintTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[93];
    public float[] samples = new float[20480];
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

    Text caption;
    TextGenerator draw, measure;
    Font font;
    readonly List<UILineInfo> rows = new List<UILineInfo>();
    readonly List<UICharInfo> chars = new List<UICharInfo>();
    readonly List<UIVertex> verts = new List<UIVertex>();

    void Start()
    {
        font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        caption = new GameObject("Caption", typeof(RectTransform)).AddComponent<Text>();
        caption.font = font;
        caption.fontSize = 18;
        caption.color = new Color32(120, 45, 80, 255);
        caption.rectTransform.pivot = new Vector2(.25f,.75f);
        caption.supportRichText = true;
        draw = caption.cachedTextGenerator;
        measure = caption.cachedTextGeneratorForLayout;
        Check(draw != measure && draw == caption.cachedTextGenerator, "Independent generated and measured text");
    }

    void Record(string label, TextGenerationSettings settings)
    {
        float width = measure.GetPreferredWidth(label, settings);
        float height = measure.GetPreferredHeight(label, settings);
        Note(width); Note(height);
        draw.Invalidate();
        bool ok = draw.PopulateWithErrors(label, settings, gameObject);
        Note(ok);
        Check(ok, "Text generation failed");
        Note(draw.characterCount); Note(draw.characterCountVisible); Note(draw.lineCount);
        Note(draw.vertexCount); Note(draw.fontSizeUsedForBestFit); Note(draw.rectExtents);
        draw.GetLines(rows); draw.GetCharacters(chars); draw.GetVertices(verts);
        Check(draw.characters.Count == chars.Count && draw.lines.Count == rows.Count &&
            draw.verts.Count == verts.Count, "Collection count");
        var letters = draw.GetCharactersArray();
        var strips = draw.GetLinesArray();
        var quads = draw.GetVerticesArray();
        Check(strips.Length == rows.Count && letters.Length == chars.Count &&
            quads.Length == verts.Count, "Copy count");
        Check(draw.Populate(label,settings), "Reuse layout");
        for (int i = 0; i < 4; i++)
        {
            var line = i < rows.Count ? rows[i] : default;
            Note(line.startCharIdx); Note(line.topY); Note(line.height); Note(line.leading);
        }
        for (int i = 0; i < 12; i++)
        {
            var ch = i < chars.Count ? chars[i] : default;
            Note(ch.cursorPos); Note(ch.charWidth);
        }
        for (int i = 0; i < 8; i++)
        {
            int k = i * 4;
            if (k + 3 >= quads.Length)
            {
                for (int j = 0; j < 17; j++) Note(0);
                continue;
            }
            var pt = quads[k];
            Note(pt.position); Note(quads[k + 2].position);
            Note(pt.color.r); Note(pt.color.g); Note(pt.color.b); Note(pt.color.a);
            Note(pt.normal); Note(pt.tangent.x); Note(pt.tangent.w);
            // The font packer deliberately uses a different atlas. Test
            // that a nonempty quad samples a nondegenerate rectangle.
            var u = quads[k + 2].uv0 - pt.uv0;
            Note(u.x != 0); Note(u.y != 0);
        }
    }

    void Warm(string prior, TextGenerationSettings settings)
    {
        draw.Invalidate();
        draw.Populate(prior,settings);
        draw.GetVertices(verts);
    }

    void Update()
    {
        if (complete) return;
        var settings = caption.GetGenerationSettings(new Vector2(192,96));
        Check(settings.font == font && settings.fontSize == 18 && settings.richText, "Text settings");
        Note(settings.pivot); Note(settings.scaleFactor); Note(settings.lineSpacing);
        string label = "To Ag";
        switch(stage)
        {
            case 0: label = "A"; settings.pivot = Vector2.zero; break;
            case 1: label = "To"; break;
            case 2: settings.updateBounds = true; break;
            case 3: label = "Ag\nTo"; settings.textAnchor = TextAnchor.MiddleCenter; break;
            case 4: label = "1\n2\n3"; settings.textAnchor = TextAnchor.LowerRight;
                settings.updateBounds = true; settings.lineSpacing = 1.25f; break;
            case 5: label = "A B C D"; settings.generationExtents = new Vector2(31,130); break;
            case 6: label = "A B C D"; settings.generationExtents = new Vector2(31,36); break;
            case 7: label = "Ready"; settings.fontStyle = FontStyle.Bold; settings.scaleFactor = 2; break;
            case 8: label = "<b>In</b> <color=#00FF00>3</color>"; break;
            case 9: label = "A<size=28>g</size>2"; settings.textAnchor = TextAnchor.UpperCenter; break;
            case 10: label = "Play"; settings.generationExtents = new Vector2(60,40);
                settings.resizeTextMinSize = 8; settings.resizeTextMaxSize = 40; settings.resizeTextForBestFit = true; break;
            case 11: label = "Play"; settings.generationExtents = new Vector2(55,20);
                settings.horizontalOverflow = HorizontalWrapMode.Overflow;
                settings.verticalOverflow = VerticalWrapMode.Overflow; settings.textAnchor = TextAnchor.LowerCenter; break;
            case 12: label = "Feet"; settings.fontStyle = FontStyle.Italic; settings.alignByGeometry = true;
                settings.textAnchor = TextAnchor.MiddleRight; break;
            case 13: label = "A\tB\n"; settings.pivot = Vector2.one; break;
            case 14: label = ""; break;
            case 15: label = " Long word  "; settings.textAnchor = TextAnchor.MiddleLeft;
                settings.generationExtents = new Vector2(54,130); break;
            case 16: label = "Journey"; settings.generationExtents = new Vector2(29,25);
                settings.generateOutOfBounds = true; break;
            case 17: label = "I\r\nQ"; settings.textAnchor = TextAnchor.LowerLeft; break;
            case 18: label = "AV"; settings.fontStyle = FontStyle.BoldAndItalic;
                settings.scaleFactor = 1.5f; settings.fontSize = 27; settings.updateBounds = true; break;
            case 19: label="xy\n"; break;
            case 20: label="XX\ni"; settings.textAnchor = TextAnchor.MiddleCenter; break;
            case 21: label="WWW\nA"; settings.textAnchor = TextAnchor.UpperRight; break;
            case 22: label="To"; settings.textAnchor = TextAnchor.UpperCenter; break;
            case 23: label="T<color=#FF4010>o</color>"; break;
            case 24: label="Text"; settings.updateBounds=true;
                settings.verticalOverflow=VerticalWrapMode.Overflow; break;
            case 25: label="Text"; settings.updateBounds=true;
                settings.horizontalOverflow=HorizontalWrapMode.Overflow;
                settings.verticalOverflow=VerticalWrapMode.Overflow; break;
            case 26: label="Text"; settings.updateBounds=true;
                settings.horizontalOverflow=HorizontalWrapMode.Overflow; break;
            case 27: label="A B"; settings.generationExtents=new Vector2(70, 9); break;
            case 28: label="AB\nCD"; settings.generationExtents=new Vector2(60, 33); break;
            case 29: label="A\n\nB"; settings.generationExtents=new Vector2(60, 45); break;
            case 30: label="Text"; settings.generateOutOfBounds=true; break;
            case 31: label="A\rB"; break;
            case 32: label="Ab\nTo"; settings.alignByGeometry=true; settings.textAnchor=TextAnchor.MiddleCenter; break;
            case 33: label="<size=12>Ag</size>"; break;
            case 34: label="A<size=28>g</size>2"; settings.textAnchor=TextAnchor.MiddleCenter; break;
            case 35: label="Hi"; settings.resizeTextMinSize=8; settings.resizeTextMaxSize=24; settings.resizeTextForBestFit=true; break;
            case 36: label="Go!"; settings.generationExtents=new Vector2(28,19); settings.horizontalOverflow=HorizontalWrapMode.Overflow; break;
            case 37: label="y\n<size=24>M</size>"; settings.lineSpacing=1.5f; break;
            case 38: label="To"; settings.textAnchor=TextAnchor.UpperCenter; break;
            case 39: label="To"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(191, 96); break;
            case 40: label="A"; settings.textAnchor=TextAnchor.UpperCenter; break;
            case 41: label="A"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(191, 96); break;
            case 42: label="i"; settings.textAnchor=TextAnchor.UpperCenter; break;
            case 43: label="i"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(191, 96); break;
            case 44: label="Waves"; settings.textAnchor=TextAnchor.UpperCenter; break;
            case 45: label="Waves"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(191, 96); break;
            case 46: label="AV\nTo"; settings.textAnchor=TextAnchor.UpperRight; break;
            case 47: label="AV\nTo"; settings.textAnchor=TextAnchor.UpperRight; settings.generationExtents=new Vector2(191, 96); break;
            case 48: label="To\nAg"; settings.textAnchor=TextAnchor.MiddleCenter; settings.alignByGeometry=true; break;
            case 49: label="Ab\nTo"; settings.textAnchor=TextAnchor.MiddleCenter; settings.generationExtents=new Vector2(191, 96); settings.alignByGeometry=true; break;
            case 50: label="iA"; settings.textAnchor=TextAnchor.MiddleCenter; settings.alignByGeometry=true; break;
            case 51: label="iA"; settings.textAnchor=TextAnchor.UpperRight; settings.generationExtents=new Vector2(191, 96); settings.alignByGeometry=true; break;
            case 52: label="A B C D"; settings.textAnchor=TextAnchor.UpperLeft; settings.generationExtents=new Vector2(31, 40); break;
            case 53: label="M T To i"; settings.textAnchor=TextAnchor.UpperLeft; settings.generationExtents=new Vector2(31, 40); break;
            case 54: label="A B  C D"; settings.textAnchor=TextAnchor.UpperLeft; settings.generationExtents=new Vector2(31, 36); break;
            case 55: label="go  go go"; settings.textAnchor=TextAnchor.UpperLeft; settings.generationExtents=new Vector2(34, 40); break;
            case 56: label="one two"; settings.textAnchor=TextAnchor.UpperLeft; settings.generationExtents=new Vector2(42, 32); break;
            case 57: label="A B C D"; settings.textAnchor=TextAnchor.MiddleCenter; settings.generationExtents=new Vector2(31, 36); break;
            case 58: label="A B C D E"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(31, 44); break;
            case 59: label="j"; settings.textAnchor=TextAnchor.UpperCenter; settings.alignByGeometry=true; break;
            case 60: label=" A  "; settings.textAnchor=TextAnchor.UpperCenter; break;
            case 61: label="way   "; settings.textAnchor=TextAnchor.LowerRight; break;
            case 62: label="To"; settings.textAnchor=TextAnchor.MiddleCenter; settings.generationExtents=new Vector2(190, 96); settings.pivot=Vector2.zero; break;
            case 63: label="To"; settings.textAnchor=TextAnchor.MiddleCenter; settings.pivot=Vector2.zero; break;
            case 64: label="To"; settings.textAnchor=TextAnchor.MiddleCenter; settings.generationExtents=new Vector2(193, 96); settings.pivot=Vector2.zero; break;
            case 65: label="  Top "; settings.textAnchor=TextAnchor.MiddleRight; settings.alignByGeometry=true; break;
            case 66: label="CAT"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(172, 96); break;
            case 67: label="AVAv"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(130, 96); break;
            case 68: label="ToTo"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(186, 96); break;
            case 69: label="Toll"; settings.textAnchor=TextAnchor.UpperCenter; break;
            case 70: label="ToTo"; settings.textAnchor=TextAnchor.UpperRight; break;
            case 71: label="Aga"; settings.textAnchor=TextAnchor.MiddleCenter; settings.alignByGeometry=true; break;
            case 72: label="Aga"; settings.textAnchor=TextAnchor.LowerCenter; settings.alignByGeometry=true; break;
            case 73: label="ToTo"; settings.textAnchor=TextAnchor.UpperCenter; settings.alignByGeometry=true; break;
            case 74: label="A B C D"; settings.textAnchor=TextAnchor.UpperCenter; settings.generationExtents=new Vector2(31, 96); break;
            case 75: label="A B C D"; settings.textAnchor=TextAnchor.LowerRight; settings.generationExtents=new Vector2(31, 96); break;
            case 76: label="A B C D"; settings.textAnchor=TextAnchor.MiddleCenter; settings.generationExtents=new Vector2(31, 96); settings.alignByGeometry=true; break;
            case 77: label="  "; settings.textAnchor=TextAnchor.MiddleCenter; settings.alignByGeometry=true; break;
            case 78: label=""; settings.textAnchor=TextAnchor.MiddleCenter; settings.alignByGeometry=true; break;
            case 79: label="Text"; settings.textAnchor=TextAnchor.MiddleCenter; settings.alignByGeometry=true; settings.updateBounds=true; settings.horizontalOverflow=HorizontalWrapMode.Overflow; settings.verticalOverflow=VerticalWrapMode.Overflow; break;
            case 80: label="Text"; settings.textAnchor=TextAnchor.MiddleCenter; settings.updateBounds=true; settings.horizontalOverflow=HorizontalWrapMode.Overflow; settings.verticalOverflow=VerticalWrapMode.Overflow; break;
            case 81: label="To"; settings.textAnchor=TextAnchor.MiddleRight; settings.updateBounds=true; settings.horizontalOverflow=HorizontalWrapMode.Overflow; settings.verticalOverflow=VerticalWrapMode.Overflow; break;
            case 82: Warm("12345678",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 83: Warm("A B C D",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 84: Warm("AB",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 85: Warm("C D",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 86: Warm("WWWWWWWW",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 87: Warm("<b>ABCD</b>",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 88: Warm("    ",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 89: Warm("W",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 90: Warm("",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 91: Warm("gi",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
            case 92: Warm("jIgMy",settings); label="A B C D"; settings.generationExtents=new Vector2(31,36); break;
        }
        var anchor = Text.GetTextAnchorPivot(settings.textAnchor);
        Note(anchor);
        var other = settings;
        Note(settings.Equals(other));
        other.color = Color.green;
        Note(settings.Equals(other));
        Record(label,settings);
        End();
        complete = stage == sections.Length;
    }
}
