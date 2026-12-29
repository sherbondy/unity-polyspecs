using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class QuiltTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[6144];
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

    public Material paint;
    public Mesh tile;
    Texture2D view;
    RenderTexture window, counter;
    int tick;
    bool pending;
    uint begin;
    void Awake()
    {
        view = new Texture2D(96, 64, TextureFormat.RGBA32, false, true);
        window = new RenderTexture(96, 64, 16, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        window.Create();
        counter = new RenderTexture(16, 16, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        counter.Create();
    }
    static Matrix4x4 Piece(int x, int y)
    {
        return Matrix4x4.TRS(new Vector3((x - 1) * 2f/3, y - .5f, -3), Quaternion.identity, new Vector3(.5f,.75f,.2f));
    }
    void Render()
    {
        begin = counter.updateCount;
        var block = new MaterialPropertyBlock();
        block.SetColor("_Color", Color.red);
        var matrices = new Matrix4x4[6];
        var meshes = new Mesh[6];
        var parts = new int[6];
        for (int i = 0; i < 6; i++)
        {
            matrices[i] = Piece(i % 3, i / 3);
            meshes[i] = tile;
        }
        using (var cmd = new CommandBuffer())
        {
            cmd.SetRenderTarget(window, RenderBufferLoadAction.DontCare, RenderBufferStoreAction.Store);
            cmd.ClearRenderTarget(true, true, Color.blue);
            cmd.SetViewProjectionMatrices(Matrix4x4.identity, Matrix4x4.Ortho(-1, 1, -1, 1, .1f, 10));
            if (stage == 2) cmd.EnableScissorRect(new Rect(0,0,48,64));
            if (stage == 3) cmd.SetViewport(new Rect(0,0,48,32));
            if (stage == 4) cmd.SetInstanceMultiplier(2);
            if (stage == 5) cmd.SetGlobalDepthBias(32,0);
            if (stage == 6) cmd.SetGlobalDepthBias(-32,0);
            cmd.DrawMultipleMeshes(matrices, meshes, parts, stage == 1 ? 3 : 6, paint, 0, block);
            // Change the source arrays and block before submission.
            // Neither should affect the previously recorded draw.
            block.SetColor("_Color", Color.green);
            for (int i = 0; i < 6; i++) matrices[i] = Piece(2,1);
            cmd.SetGlobalDepthBias(0,0);
            cmd.SetInstanceMultiplier(1);
            if (stage == 2) cmd.DisableScissorRect();
            if (stage == 5 || stage == 6 || stage == 7)
                cmd.DrawMultipleMeshes(matrices, meshes, parts, 1, paint, -1, block);
            if (stage == 8) cmd.IncrementUpdateCount(counter);
            if (stage == 9)
            {
                cmd.IncrementUpdateCount(counter);
                cmd.IncrementUpdateCount(counter);
            }
            Graphics.ExecuteCommandBuffer(cmd);
            if (stage == 9) Graphics.ExecuteCommandBuffer(cmd);
        }
    }
    void Capture()
    {
        var before = RenderTexture.active;
        RenderTexture.active = window;
        try { view.ReadPixels(new Rect(0,0,96,64),0,0,false); }
        finally { RenderTexture.active = before; }
        var pixels = view.GetPixels32();
        int red = 0, green = 0, blue = 0;
        for (int y = 2; y < 64; y += 7) for (int x = 1; x < 96; x += 8)
        {
            Color32 c = pixels[y * 96 + x];
            Note(c.r); Note(c.g); Note(c.b); Note(c.a);
            if (c.r == 255 && c.g == 0 && c.b == 0) red++;
            if (c.g == 255 && c.r == 0 && c.b == 0) green++;
            if (c.b == 255 && c.r == 0 && c.g == 0) blue++;
        }
        Check(red + green + blue == 108 && blue > 0 && red > 0, "Invalid command colors");
        Note(red); Note(green); Note(blue);
        Note(counter.updateCount - begin);
        End();
    }

    void Update()
    {
        if (complete || ++tick < 4) return;
        tick = 0;
        if (pending)
        {
            Capture();
            if (stage == sections.Length) { complete = true; return; }
        }
        Render();
        pending = true;
    }
}
