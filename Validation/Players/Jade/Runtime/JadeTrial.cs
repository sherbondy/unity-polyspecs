using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
using Measure = UnityEngine.UIElements.VisualElement.MeasureMode;

#pragma warning disable 0618, 0612
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class JadeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[6000];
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
    public UIDocument board;
    int frame;
    void NoteColor(Color c) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
    void Value(float f) { Note(float.IsFinite(f) ? f : -1000); }
    void Number(StyleFloat f) { Note((int)f.keyword); Value(f.value); }
    void LengthValue(StyleLength dim)
    {
        Note((int)dim.keyword); Note((int)dim.value.unit); Value(dim.value.value);
    }

    public Font sourceFont;
    Label text;
    VisualElement tile;
    void Start()
    {
        tile = new VisualElement();
        board.rootVisualElement.Add(tile);
        var s = tile.style;
        s.width = 330; s.height = 188;
        s.backgroundColor = new Color(.25f, .25f, .375f);
        s.unityBackgroundImageTintColor = Color.cyan;
        s.unityBackgroundScaleMode = ScaleMode.ScaleToFit;
        s.unitySliceBottom = 3; s.unitySliceLeft = 4;
        s.unitySliceRight = 5; s.unitySliceTop = 6; s.unitySliceScale = 1.5f;
        s.unityOverflowClipBox = OverflowClipBox.ContentBox;
        s.zIndex = 5;
        s.cursor = new UnityEngine.UIElements.Cursor { hotspot = new Vector2(3, 5) };
        text = new Label("Starboard station 18");
        tile.Add(text);
        s = text.style;
        s.unityFont = sourceFont;
        s.unityFontDefinition = FontDefinition.FromFont(sourceFont);
        s.whiteSpace = WhiteSpace.NoWrap;
        s.unityTextAlign = TextAnchor.MiddleCenter;
        s.unityFontStyleAndWeight = FontStyle.Normal;
        s.fontSize = 18;
        s.width = 145; s.height = 44;
        s.overflow = Overflow.Hidden;
        s.textOverflow = TextOverflow.Ellipsis;
        s.unityTextOverflowPosition = TextOverflowPosition.End;
        s.textShadow = new TextShadow { color = Color.black, offset = new Vector2(2, 1), blurRadius = 3 };
        s.unityTextOutlineColor = Color.magenta; s.unityTextOutlineWidth = 1.5f;
        s.unityEditorTextRenderingMode = EditorTextRenderingMode.Bitmap;
        s.wordSpacing = 3; s.letterSpacing = .5f; s.unityParagraphSpacing = 4;
    }

    void Shadow(TextShadow t)
    {
        Note(t.blurRadius); Note(t.offset); NoteColor(t.color);
    }
    void Record()
    {
        var s = tile.style;
        var r = tile.resolvedStyle;
        Check(text.layout.height > 0 && text.layout.width > 0, "Text is missing");
        Note(text.layout); Note(text.isElided);
        NoteColor(s.unityBackgroundImageTintColor.value); NoteColor(r.unityBackgroundImageTintColor);
        Note((int)s.unityBackgroundScaleMode.value); Note((int)r.unityBackgroundScaleMode.value);
        Note(s.unitySliceBottom.value); Note(s.unitySliceLeft.value);
        Note(s.unitySliceRight.value); Note(s.unitySliceTop.value); Note(s.unitySliceScale.value);
        Note(r.unitySliceBottom); Note(r.unitySliceLeft); Note(r.unitySliceRight); Note(r.unitySliceTop); Note(r.unitySliceScale);
        Note((int)s.unityOverflowClipBox.value);
        Note(s.zIndex.value); Note(r.zIndex.value);
        Note(s.cursor.value.hotspot); Note(s.cursor.value.texture == null);
        s = text.style; r = text.resolvedStyle;
        Note(s.unityFont.value == sourceFont); Note(s.unityFontDefinition.value.font == sourceFont);
        Note(r.unityFont == sourceFont); Note(r.unityFontDefinition.font == sourceFont);
        Note((int)s.whiteSpace.value); Note((int)r.whiteSpace);
        Note((int)s.unityFontStyleAndWeight.value); Note((int)r.unityFontStyleAndWeight);
        Note((int)s.unityTextAlign.value); Note((int)r.unityTextAlign);
        Note((int)s.textOverflow.value); Note((int)r.textOverflow);
        Note((int)s.unityTextOverflowPosition.value); Note((int)r.unityTextOverflowPosition);
        Shadow(s.textShadow.value); Shadow(r.textShadow);
        NoteColor(s.unityTextOutlineColor.value); NoteColor(r.unityTextOutlineColor);
        Note(s.unityTextOutlineWidth.value); Note(r.unityTextOutlineWidth);
        Note((int)s.unityEditorTextRenderingMode.value); Note((int)r.unityEditorTextRenderingMode);
        LengthValue(s.unityParagraphSpacing); Note(r.unityParagraphSpacing);
        LengthValue(s.fontSize); Note(r.fontSize); LengthValue(s.wordSpacing); Note(r.wordSpacing);
        LengthValue(s.letterSpacing); Note(r.letterSpacing);
        Note(text.MeasureTextSize(text.text, 145, Measure.AtMost, float.NaN, Measure.Undefined));
        End();
    }

    void Update()
    {
        if (complete || ++frame % 2 != 0) return;
        Record();
        var s = text.style;
        switch (stage)
        {
            case 1: s.unityTextOverflowPosition = TextOverflowPosition.Start; break;
            case 2: s.unityTextOverflowPosition = TextOverflowPosition.Middle; break;
            case 3: s.whiteSpace = WhiteSpace.Normal; s.height = 84; break;
            case 4: text.text = "Starboard\nPort side"; s.fontSize = 24; break;
            case 5: s.unityFontStyleAndWeight = FontStyle.Bold; s.unityTextAlign = TextAnchor.LowerRight; break;
            case 6:
                s.unityTextOutlineWidth = StyleKeyword.Null;
                s.textShadow = StyleKeyword.Null;
                s.unityFontStyleAndWeight = FontStyle.Normal;
                s.wordSpacing = StyleKeyword.Null;
                s.letterSpacing = StyleKeyword.Null;
                break;
            case 7: complete = true; break;
        }
    }
}
