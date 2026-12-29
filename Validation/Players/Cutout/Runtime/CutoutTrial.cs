using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CutoutTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[22];
    public float[] samples = new float[9500];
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

    public Material paint, textured;
    public Mesh tile;
    Texture2D view;
    RenderTexture window, other;
    Texture2D source;
    int tick;
    bool pending;

    void Awake()
    {
        view = new Texture2D(96, 64, TextureFormat.RGBA32, false, true);
        window = new RenderTexture(96, 64, 16, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        window.Create();
        other = new RenderTexture(96, 64, 16, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear);
        other.Create();
        source = new Texture2D(2, 2, TextureFormat.RGBA32, false, true);
        source.SetPixels(new [] { Color.red, Color.red, Color.red, Color.red });
        source.Apply(false);
    }

    void Paint(CommandBuffer cmd, Material brush, float x = 0, float w = 3)
    {
        var m = Matrix4x4.TRS(new Vector3(x, 0, -3), Quaternion.identity, new Vector3(w, 3, 3));
        cmd.DrawMesh(tile, m, brush, 0, 0);
    }

    void Render()
    {
        using (var cmd = new CommandBuffer())
        {
            cmd.SetRenderTarget(window, RenderBufferLoadAction.DontCare, RenderBufferStoreAction.Store);
            cmd.ClearRenderTarget(true, true, Color.blue);
            cmd.SetViewProjectionMatrices(Matrix4x4.identity, Matrix4x4.Ortho(-1, 1, -1, 1, .1f, 10));
            if (stage == 0) cmd.EnableScissorRect(new Rect(16, 8, 24, 48));
            if (stage == 1)
            {
                cmd.SetViewport(new Rect(16, 16, 64, 48));
                cmd.EnableScissorRect(new Rect(32, 0, 56, 32));
            }
            if (stage == 2)
            {
                cmd.EnableScissorRect(new Rect(4, 8, 8, 8));
                cmd.DisableScissorRect();
                cmd.SetViewport(new Rect(32, 0, 40, 64));
            }
            if (stage == 3)
            {
                cmd.SetViewport(new Rect(0, 0, 56, 24));
                cmd.EnableScissorRect(new Rect(64, 24, 8, 8));
            }
            if (stage == 4)
            {
                cmd.EnableScissorRect(new Rect(0, 8, 32, 40));
                Paint(cmd, paint);
                cmd.EnableScissorRect(new Rect(64, 16, 32, 16));
            }
            if (stage == 5)
            {
                cmd.SetViewport(new Rect(16, 8, 64, 48));
                cmd.EnableScissorRect(new Rect(24, 16, 48, 24));
                Paint(cmd, paint, -.5f, 1);
            }
            else if (stage < 5) Paint(cmd, paint);
            if (stage >= 6)
            {
                if (stage == 8 || stage == 10)
                    cmd.SetViewport(new Rect(8, 16, 24, 40));
                if (stage != 10)
                    cmd.EnableScissorRect(new Rect(16, 8, 24, 48));
                switch (stage)
                {
                    case 6: case 10:
                        cmd.ClearRenderTarget(false, true, Color.red);
                        break;
                    case 7: case 8:
                        cmd.Blit(source, window);
                        break;
                    case 9:
                        cmd.Blit(source, window, paint, 0);
                        break;
                    case 11:
                        cmd.SetRenderTarget(window);
                        Paint(cmd, paint);
                        break;
                    case 12:
                        cmd.SetRenderTarget(other);
                        cmd.SetRenderTarget(window);
                        Paint(cmd, paint);
                        break;
                    case 13:
                        cmd.Blit(source, other);
                        cmd.SetRenderTarget(window);
                        cmd.SetViewProjectionMatrices(Matrix4x4.identity, Matrix4x4.Ortho(-1, 1, -1, 1, .1f, 10));
                        Paint(cmd, paint);
                        break;
                    case 14:
                        cmd.SetViewport(new Rect(8,16,24,40));
                        cmd.SetRenderTarget(window);
                        Paint(cmd, paint);
                        break;
                    case 15:
                        cmd.ClearRenderTarget(false, true, Color.red);
                        paint.color = Color.blue;
                        cmd.Blit(source, window, paint);
                        break;
                    case 16:
                    case 17:
                        cmd.SetViewport(new Rect(stage == 16 ? 8 : 64, 16, 24, 40));
                        cmd.ClearRenderTarget(false, true, Color.red);
                        break;
                    case 18:
                        cmd.DisableScissorRect();
                        cmd.EnableScissorRect(new Rect(48,16,40,40));
                        paint.color = Color.red;
                        cmd.Blit(source, window, paint);
                        break;
                    case 19:
                        source.filterMode = FilterMode.Point;
                        source.wrapMode = TextureWrapMode.Clamp;
                        source.SetPixels(new [] { Color.red, Color.blue, Color.blue, Color.red });
                        source.Apply(false);
                        cmd.Blit(source, window, textured, 0);
                        break;
                    case 20:
                        cmd.Blit(source, window, new Vector2(.5f, 1), Vector2.zero);
                        break;
                    case 21:
                        cmd.Blit(source, window, new Vector2(.5f, 1), new Vector2(.5f,0));
                        break;
                }
            }
            cmd.DisableScissorRect();
            Graphics.ExecuteCommandBuffer(cmd);
        }
    }

    void Capture()
    {
        var before = RenderTexture.active;
        RenderTexture.active = window;
        try { view.ReadPixels(new Rect(0,0,96,64),0,0,false); }
        finally { RenderTexture.active = before; }
        var pixels = view.GetPixels32();
        int red = 0, blue = 0;
        for (int y = 4; y < 64; y += 8) for (int x = 4; x < 96; x += 8)
        {
            Color32 c = pixels[y * 96 + x];
            Note(c.r); Note(c.g); Note(c.b); Note(c.a);
            if (c.r == 255 && c.b == 0) red++;
            if (c.b == 255 && c.r == 0) blue++;
        }
        Check(red + blue == 96 && (stage >= 6 || blue > 0), "Invalid command colors");
        Check(stage >= 6 || (stage == 3) == (red == 0), "Scissor intersection");
        Note(red); Note(blue);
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
