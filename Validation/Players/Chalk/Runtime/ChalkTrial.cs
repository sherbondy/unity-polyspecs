using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ChalkTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    // The behaviour lives on a separate object so its render callback
    // must be discovered independently of Camera and MeshRenderer.
    public Camera eye;
    public Shader ink;
    Material brush;
    RenderTexture canvas;
    Texture2D image, tile;
    int tick, passes, pattern;
    bool drawing, ready;

    void Awake()
    {
        brush = new Material(ink);
        brush.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.One);
        brush.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.Zero);
        brush.SetInt("_Cull", (int)UnityEngine.Rendering.CullMode.Off);
        brush.SetInt("_ZWrite", 0);
        brush.SetInt("_ZTest", (int)UnityEngine.Rendering.CompareFunction.Always);
        canvas = new RenderTexture(160, 120, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        eye.targetTexture = canvas;
        tile = new Texture2D(32, 32, TextureFormat.RGBA32, false, true);
        tile.filterMode = FilterMode.Point;
        tile.wrapMode = TextureWrapMode.Clamp;
        for (int y = 0; y < 32; y++) for (int x = 0; x < 32; x++)
            tile.SetPixel(x, y, x < 8 ? Color.red : y < 8 ? Color.green :
                x > 23 ? Color.blue : y > 23 ? Color.magenta : Color.cyan);
        tile.Apply();
        image = new Texture2D(160, 120, TextureFormat.RGBA32, false, true);
    }

    void Stamp(Matrix4x4 mat)
    {
        for (int i = 0; i < 16; ++i) Note(mat[i]);
    }

    void Paint(float x, float y, float w, float h, Color c)
    {
        GL.Begin(GL.QUADS);
        GL.Color(c);
        GL.TexCoord2(0, 0); GL.Vertex3(x, y, 0);
        GL.TexCoord(new Vector3(0, 1, 0)); GL.Vertex(new Vector3(x, y + h, 0));
        GL.TexCoord3(1, 1, 0); GL.Vertex3(x + w, y + h, 0);
        GL.MultiTexCoord2(0, 1, 0); GL.Vertex3(x + w, y, 0);
        GL.End();
    }

    void OnRenderObject()
    {
        if (!drawing || Camera.current != eye) return;
        ++passes;
        GL.PushMatrix();
        Check(brush.SetPass(0), "Vertex pass");
        Stamp(GL.modelview);
        GL.LoadIdentity();
        GL.LoadProjectionMatrix(Matrix4x4.Ortho(0, 1, 0, 1, -1, 100));
        Stamp(GL.modelview);
        GL.PushMatrix();
        GL.MultMatrix(Matrix4x4.TRS(new Vector3(.125f, .25f, 0),
            Quaternion.AngleAxis(20, Vector3.forward), new Vector3(.8f, .9f, 1)));
        Stamp(GL.modelview);
        GL.PopMatrix();
        Stamp(GL.modelview);
        GL.LoadOrtho();
        if (pattern == 0)
        {
            Paint(-.25f, -.25f, .75f, .75f, Color.red);
            Paint(.5f, .5f, .75f, .75f, Color.green);
        }
        else if (pattern == 1)
        {
            GL.LoadPixelMatrix(0, 160, 120, 0);
            Paint(0, 0, 80, 60, Color.blue);
            GL.LoadPixelMatrix();
            Paint(80, 0, 80, 60, Color.yellow);
        }
        else if (pattern == 2)
        {
            GL.Begin(GL.TRIANGLES);
            GL.Color(Color.cyan);
            GL.MultiTexCoord(0, Vector3.zero);
            GL.Vertex3(0, 0, 0);
            GL.MultiTexCoord3(0, 0, 1, 0);
            GL.Vertex3(0, 1, 0);
            GL.Vertex3(1, 0, 0);
            GL.End();
        }
        else if (pattern == 3)
        {
            GL.MultMatrix(Matrix4x4.Translate(new Vector3(.25f, 0, 0)));
            GL.Begin(GL.TRIANGLE_STRIP);
            GL.Color(Color.magenta);
            GL.Vertex3(0, 0, 0); GL.Vertex3(0, 1, 0);
            GL.Vertex3(.5f, 0, 0); GL.Vertex3(.5f, 1, 0);
            GL.End();
        }
        else if (pattern == 4)
        {
            GL.LoadPixelMatrix();
            GL.Begin(GL.LINES);
            GL.Color(Color.red);
            GL.Vertex3(-20, 15.5f, 0); GL.Vertex3(180, 15.5f, 0);
            GL.Color(Color.green);
            GL.Vertex3(51.5f, -15, 0); GL.Vertex3(51.5f, 140, 0);
            GL.End();
            GL.Begin(GL.LINE_STRIP);
            GL.Color(Color.blue);
            GL.Vertex3(10, 107.5f, 0); GL.Vertex3(150.5f, 107.5f, 0); GL.Vertex3(150.5f, 70, 0);
            GL.End();
        }
        else if (pattern == 5)
        {
            GL.Viewport(new Rect(80, 60, 80, 60));
            Paint(0, 0, 1, 1, Color.white);
            GL.Viewport(new Rect(0, 0, 160, 120));
        }
        else
        {
            GL.LoadPixelMatrix(0, 160, 120, 0);
            if (pattern == 6) Graphics.DrawTexture(new Rect(7, 9, 108, 72), tile);
            else if (pattern == 7) Graphics.DrawTexture(new Rect(7, 8, 128, 100), tile, 8, 8, 8, 8);
            else Graphics.DrawTexture(new Rect(-16, 11, 140, 80), tile, new Rect(.125f, .125f, .5f, .75f),
                0, 0, 0, 0, new Color(0, .5f, .5f, .5f));
        }
        GL.PopMatrix();
        Stamp(GL.modelview);
    }

    void Read()
    {
        var before = RenderTexture.active;
        RenderTexture.active = canvas;
        image.ReadPixels(new Rect(0, 0, 160, 120), 0, 0, false);
        RenderTexture.active = before;
        var pixels = image.GetPixels32();
        int lit = 0;
        // Include samples on line centres and both sides of each colored
        // region. Avoid the diagonal boundary's rasterization tie breaker.
        int[] cols = { 12, 51, 72, 96, 130, 150 };
        int[] rows = { 15, 36, 68, 87, 107 };
        foreach (int y in rows) foreach (int x in cols)
        {
            Color32 c = pixels[160 * y + x];
            if (c.r > 128 || c.g > 128 || c.b > 128) ++lit;
            Note(c.r > 128); Note(c.g > 128); Note(c.b > 128);
        }
        Check(lit >= 4 && lit < 28, "Nonempty localized marks");
        Note(passes);
        End();
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        if (tick < 3) return;
        if (ready)
        {
            if (tick % 3 != 2) return;
            ready = false;
            Read();
            if (stage == sections.Length) { complete = true; return; }
        }
        pattern = stage;
        drawing = true;
        eye.Render();
        drawing = false;
        Check(passes == stage + 1, "Single render callback");
        ready = true;
    }
}
