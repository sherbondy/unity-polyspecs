using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CartoucheTrial : MonoBehaviour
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
    public VectorImage[] badges;
    VisualElement sheet;
    Texture2D image;
    int wait, painted;

    // Author the same badge in an Editor import and a runtime shop.
    public static void Rectangle(Painter2D p, float x, float y, float w, float h)
    {
        p.BeginPath();
        p.MoveTo(new Vector2(x, y));
        p.LineTo(new Vector2(x+w, y));
        p.LineTo(new Vector2(x+w, y+h));
        p.LineTo(new Vector2(x, y+h));
        p.ClosePath();
        p.Fill();
    }

    public static void Draw(Painter2D p, int index, Texture2D tiles)
    {
        var address = (AddressMode)(index % 3);
        if (index < 3)
            p.fillGradient = FillGradient.MakeLinearGradient(Color.red, Color.blue,
                new Vector2(8, 8), new Vector2(32, 24), address);
        else if (index < 6)
            p.fillGradient = FillGradient.MakeRadialGradient(Color.yellow, Color.cyan,
                new Vector2(24, 20), 16, new Vector2(18, 18), address);
        else if (index == 6) p.fillTexture = tiles;
        else p.fillColor = Color.green;
        Rectangle(p, 0, 0, 48, 40);
        p.fillColor = new Color(0, 0, 1, 0.75f);
        Rectangle(p, 0, 44, 8, 8);
        p.fillGradient = FillGradient.MakeLinearGradient(Color.green, Color.magenta,
            new Vector2(16, 44), new Vector2(48, 44), AddressMode.Clamp);
        Rectangle(p, 16, 44, 32, 8);
    }

    VectorImage drawn;
    public Texture2D tiles;
    void Paint(MeshGenerationContext ctx)
    {
        painted++;
        ctx.DrawVectorImage(badges[stage], new Vector2(4, 8), Angle.Degrees(0), Vector2.one);
        ctx.DrawVectorImage(drawn, new Vector2(68, 8), Angle.Degrees(0), Vector2.one);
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
        if (complete) return;
        if (wait == 0)
        {
            if (drawn) Destroy(drawn);
            drawn = ScriptableObject.CreateInstance<VectorImage>();
            using (var p = new Painter2D())
            {
                p.fillColor = Color.black;
                Rectangle(p, -10, -10, 4, 4);
                p.Clear();
                Draw(p, stage, tiles);
                Check(p.SaveToVectorImage(drawn), "Vector image");
            }
            sheet.MarkDirtyRepaint();
            wait = 3;
            return;
        }
        if (--wait != 0) return;
        Check(badges[stage] && drawn && painted > 0, "Missing a badge");
        Note(badges[stage].width); Note(badges[stage].height);
        Note(drawn.width); Note(drawn.height);
        var previous = RenderTexture.active;
        RenderTexture.active = surface;
        image.ReadPixels(new Rect(0, 0, 128, 80), 0, 0, false);
        RenderTexture.active = previous;
        var pixels = image.GetPixels32();
        // Compare both the imported and dynamic versions to the player.
        // Include the gap between the solid and gradient swatches.
        int[] columns = { 0, 7, 12, 16, 22, 28, 34, 41, 47, 54 };
        int[] lines = { 1, 10, 15, 21, 33, 40, 45, 50, 54, 57, 63 };
        for (int pass = 0; pass < 2; pass++)
        {
            int ink = 0;
            foreach (var y in lines)
            {
                foreach (var x in columns)
                {
                    var pixel = pixels[(79 - y) * 128 + pass * 64 + x];
                    Note(pixel.r); Note(pixel.g); Note(pixel.b); Note(pixel.a);
                    if (pixel.a > 0) ink++;
                }
            }
            Check(ink > 0, "Empty image");
        }
        End();
        complete = stage == sections.Length;
        if (complete) sheet.generateVisualContent -= Paint;
    }
}
