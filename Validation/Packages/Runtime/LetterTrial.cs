using System.Text;
using TMPro;
using UnityEngine;

public sealed class LetterTrial : PackageTrial
{
    public TMP_Text world, panel;
    int step;
    void Label(TMP_Text field, bool canvas)
    {
        field.richText = true;
        field.fontSize = canvas ? 23 : 3;
        field.alignment = TextAlignmentOptions.Center;
        field.characterSpacing = .8f;
        field.maxVisibleCharacters = step + 3;
        field.color = Color.Lerp(Color.green, Color.white, step / 16f);
        if (step < 5) field.SetText("<b>Stage {0}</b>\n<color=#44ccff>+{1:00}</color>", 1 + step, 7 + step);
        else if (step < 10) field.SetText(new StringBuilder("Level ").Append(step).Append("\nReady"));
        else field.SetCharArray(new[] { 'P', 'l', 'a', 'y', ' ', '1', '2' });
        field.ForceMeshUpdate();
        var info = field.textInfo;
        Check(info.characterCount > 0 && info.lineCount == (step < 10 ? 2 : 1), "line count");
        var size = field.GetPreferredValues();
        Check(size.x > 0 && size.y > 0, "preferred bounds");
        Record(size.x);Record(size.y);Record(info.lineCount);Record(info.characterCount);
        int visible = 0;
        for (int i = 0; i < info.characterCount; ++i)
        {
            var ch = info.characterInfo[i];
            if (!ch.isVisible) continue;
            visible++;
            var mesh = info.meshInfo[ch.materialReferenceIndex];
            for (int j = 0; j < 4; ++j)
                mesh.vertices[ch.vertexIndex + j].y += Mathf.Sin(step * .4f + i) * .02f;
        }
        field.UpdateVertexData(TMP_VertexDataUpdateFlags.Vertices);
        Check(visible > 0 && field.mesh.vertexCount >= visible * 4, "glyph quads");
        Record(visible);
        Position(info.meshInfo[0].vertices[0]);
    }
    void Update()
    {
        if (complete) return;
        Label(world, false);
        Label(panel, true);
        if (++step == 16) Finish();
    }
}
