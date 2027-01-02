using System.IO;
using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.VectorGraphics;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class StainedTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[12800];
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

    // Identical documents go through Unity's scene painter and its indexed
    // tessellator. The player records each side independently.
    const string Begin = "<svg xmlns='http://www.w3.org/2000/svg' width='56' height='52' viewBox='0 0 56 52'>";
    const string EndTag = "</svg>";
    const string Stops = "<stop offset='0' stop-color='#f02410'/><stop offset='.45' stop-color='#ffd850'/>" +
        "<stop offset='1' stop-color='#1230bc'/>";
    static string Drawing(int page)
    {
        switch (page)
        {
            case 0:
                return Begin + "<rect width='56' height='52' fill='#2040c0'/>" +
                    "<path d='M4 4 H52 L28 40 Z' fill='#f09428'/><circle cx='28' cy='18' r='8' fill='white'/>" + EndTag;
            case 1:
                return Begin + "<defs><linearGradient id='g' x1='10%' x2='70%' y1='20%' y2='80%'>" + Stops +
                    "</linearGradient></defs><rect width='56' height='52' opacity='.6' fill='url(#g)'/>" + EndTag;
            case 2:
                return Begin + "<defs><radialGradient id='r' cx='40%' cy='60%' r='45%' fx='45%' fy='55%'>" + Stops +
                    "</radialGradient></defs><rect width='56' height='52' fill='url(#r)'/>" + EndTag;
            case 3:
                return Begin + "<path d='M0 0 H56 V52 H0 Z M12 12 V40 H44 V12 Z' fill-rule='evenodd' fill='#f5c840'/>" +
                    "<g transform='translate(28 26) rotate(25)'><rect x='-14' y='-6' width='28' height='12' fill='blue'/></g>" + EndTag;
            case 4:
                return Begin + "<defs><clipPath id='p'><ellipse cx='26' cy='26' rx='22' ry='20'/></clipPath></defs>" +
                    "<g clip-path='url(#p)'><rect width='56' height='52' fill='#7b53c0'/><rect width='28' height='52' fill='#10d090'/></g>" + EndTag;
            default:
                return Begin + "<style>.lake { fill: #112233; stroke: cyan; stroke-width: 3; }</style>" +
                    "<path class='lake' d='M3 43 Q28 -23 53 43 C46 51 9 51 3 43Z'/><circle cx='28' cy='27' r='7' fill='yellow'/>" + EndTag;
        }
    }

    static VectorUtils.TessellationOptions Quality() => new VectorUtils.TessellationOptions
    {
        StepDistance = 6f, MaxCordDeviation = 0.25f, MaxTanAngleDeviation = 0.3f, SamplingStepSize = 0.02f
    };

    static VectorImage Build(int page, bool indexed)
    {
        using (var stream = new StringReader(Drawing(page)))
        {
            var info = SVGParser.ImportSVG(stream);
            if (!indexed) return VectorUtils.BuildVectorImage(info);
            var g = VectorUtils.TessellateScene(info.Scene, Quality(), info.NodeOpacity);
            return VectorUtils.BuildVectorImage(g, 64u);
        }
    }

    public UIDocument board;
    public RenderTexture surface;
    VisualElement sheet;
    Texture2D image;
    VectorImage left, right;
    int wait, painted;

    void Paint(MeshGenerationContext ctx)
    {
        if (!left || !right) return;
        painted++;
        ctx.DrawVectorImage(left, new Vector2(4, 8), Angle.Degrees(0), Vector2.one);
        ctx.DrawVectorImage(right, new Vector2(68, 8), Angle.Degrees(0), Vector2.one);
    }
    void Start()
    {
        sheet = new VisualElement();
        sheet.style.width = 128; sheet.style.height = 80;
        board.rootVisualElement.Add(sheet);
        image = new Texture2D(128, 80, TextureFormat.RGBA32, false, true);
        sheet.generateVisualContent += Paint;
    }
    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        if (wait == 0)
        {
            painted = 0;
            left = Build(stage, false);
            right = Build(stage, true);
            sheet.MarkDirtyRepaint();
            wait = 3;
            return;
        }
        if (--wait != 0) return;
        Check(left && right && painted > 0, "Missing a drawing");
        Note(left.width); Note(left.height);
        Note(right.width); Note(right.height);
        var previous = RenderTexture.active;
        RenderTexture.active = surface;
        image.ReadPixels(new Rect(0, 0, 128, 80), 0, 0, false);
        RenderTexture.active = previous;
        var pixels = image.GetPixels32();
        // Keep the source, clipped boundary and transparent margins in view.
        int[] columns = { 0, 6, 12, 16, 22, 28, 34, 41, 47, 54, 61 };
        int[] lines = { 1, 10, 15, 21, 33, 40, 45, 50, 54, 57, 63 };
        for (int pass = 0; pass < 2; pass++)
        {
            int ink = 0, empty = 0;
            foreach (var y in lines)
            {
                foreach (var x in columns)
                {
                    var pixel = pixels[(79 - y) * 128 + pass * 64 + x];
                    Note(pixel.r); Note(pixel.g); Note(pixel.b); Note(pixel.a);
                    if (pixel.a > 0) ink++; else empty++;
                }
            }
            Check(ink > 0 && empty > 0, "Missing paint or transparent margin");
        }
        End();
        complete = stage == sections.Length;
        if (complete) sheet.generateVisualContent -= Paint;
        Destroy(left); Destroy(right);
    }
}
