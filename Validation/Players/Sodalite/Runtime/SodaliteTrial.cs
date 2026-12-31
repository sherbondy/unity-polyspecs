using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SodaliteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[9600];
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
    public RenderTexture surface;
    VisualElement sheet;
    Texture2D image;
    VectorImage badge;
    int wait, painted;

    static void Trace(Painter2D p, bool outline, bool blend)
    {
        p.fillColor = Color.green;
        p.lineWidth = 6;
        if (blend)
        {
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Color.red, 0), new GradientColorKey(Color.blue, 1) },
                new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(1, 1) });
            p.strokeGradient = g;
        }
        else p.strokeColor = Color.red;
        p.BeginPath();
        p.MoveTo(new Vector2(18, 12));
        p.ArcTo(new Vector2(52, 12), new Vector2(52, 20), 8);
        p.ArcTo(new Vector2(52, 44), new Vector2(44, 44), 8);
        p.ArcTo(new Vector2(10, 44), new Vector2(10, 36), 8);
        p.ArcTo(new Vector2(10, 12), new Vector2(18, 12), 8);
        p.ClosePath();
        if (outline) p.Stroke(); else p.Fill();
    }
    void Paint(MeshGenerationContext ctx)
    {
        painted++;
        Trace(ctx.painter2D, (stage & 1) != 0, (stage & 2) != 0);
        ctx.DrawVectorImage(badge, stage < 4 ? new Vector2(72, 12) : new Vector2(114, 12),
            Angle.Degrees(stage < 4 ? 0 : 90), Vector2.one);
    }
    void Start()
    {
        sheet = new VisualElement();
        sheet.style.width = 128; sheet.style.height = 80;
        board.rootVisualElement.Add(sheet);
        badge = ScriptableObject.CreateInstance<VectorImage>();
        image = new Texture2D(128, 80, TextureFormat.RGBA32, false, true);
        sheet.generateVisualContent += Paint;
    }
    void Change()
    {
        using (var p = new Painter2D())
        {
            p.BeginPath(); p.MoveTo(new Vector2(1,1)); p.LineTo(new Vector2(120,1)); p.Stroke();
            p.Clear();
            Trace(p, (stage & 1) != 0, (stage & 2) != 0);
            Check(p.SaveToVectorImage(badge), "Saved vector data");
        }
        sheet.MarkDirtyRepaint();
    }
    void Update()
    {
        if (complete) return;
        if (wait == 0) { Change(); wait = 3; return; }
        if (--wait != 0) return;
        Check(badge.width > 0 && badge.height > 0 && painted > 0, "Vector image");
        Note(badge.width); Note(badge.height);
        var previous = RenderTexture.active;
        RenderTexture.active = surface;
        image.ReadPixels(new Rect(0, 0, 128, 80), 0, 0, false);
        RenderTexture.active = previous;
        var pixels = image.GetPixels32();
        int[] columns = { 3, 10, 13, 18, 24, 31, 40, 46, 49, 52, 58, 68, 72, 75, 80, 84, 88, 98, 102, 110, 114, 118, 124 };
        int[] lines = { 2, 8, 12, 14, 18, 26, 34, 41, 44, 47, 54, 60 };
        foreach (var y in lines)
        {
            foreach (var x in columns)
            {
                var pixel = pixels[(79 - y) * 128 + x];
                Note(pixel.r); Note(pixel.g); Note(pixel.b); Note(pixel.a);
            }
        }
        End();
        complete = stage == sections.Length;
    }
}
