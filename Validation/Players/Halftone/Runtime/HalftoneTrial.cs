using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.Collections;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class HalftoneTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[5200];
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

    // Exercise lossy saves separately from PNG and EXR. Compare the
    // decoded RGB channels rather than prescribing an encoder bitstream.
    const int width = 13, height = 11;
    void Update()
    {
        if (complete) return;
        var source = new Texture2D(width, height, TextureFormat.RGBA32, false, true);
        var pixels = new Color32[width * height];
        for (int i = 0; i < pixels.Length; i++)
        {
            int x = i % width, y = i / width;
            pixels[i] = new Color32((byte)(x * 19), (byte)(y * 23), (byte)((x ^ y) * 13), (byte)(i * 3));
        }
        source.SetPixels32(pixels); source.Apply();
        int quality = stage % 3 == 0 ? 50 : stage % 3 == 1 ? 83 : 100;
        byte[] file;
        if (stage < 3) file = source.EncodeToJPG(quality);
        else if (stage < 6) file = ImageConversion.EncodeArrayToJPG(pixels,
            GraphicsFormat.R8G8B8A8_UNorm, width, height, width * 4, quality);
        else
        {
            var raw = source.GetRawTextureData<byte>();
            using (var buffer = ImageConversion.EncodeNativeArrayToJPG(raw,
                GraphicsFormat.R8G8B8A8_UNorm, width, height, 0, quality)) file = buffer.ToArray();
        }
        Check(file.Length > 4 && file[0] == 255 && file[1] == 216 && file[file.Length-2] == 255 &&
            file[file.Length-1] == 217, "JPEG file");
        var copy = new Texture2D(1, 1, TextureFormat.RGBA32, false, true);
        Check(copy.LoadImage(file) && copy.width == width && copy.height == height, "JPEG read");
        Note(copy.width); Note(copy.height); Note((int)copy.format);
        bool opaque = true;
        foreach (var c in copy.GetPixels32())
        {
            Note(c.r); Note(c.g); Note(c.b); opaque &= c.a == 255;
        }
        Check(opaque, "JPEG removes alpha");
        Destroy(copy); Destroy(source);

        if (stage == 0)
        {
            // An odd-sized icon catches the shift in chroma at the final row.
            // Use this same gradient in the host ImageConversion regression.
            var icon = new Texture2D(7, 5, TextureFormat.RGBA32, false, true);
            var gradient = new Color32[35];
            for (int i = 0; i < gradient.Length; i++)
                gradient[i] = new Color32((byte)(i * 7), (byte)(255 - i * 3), 45, (byte)(i * 5));
            icon.SetPixels32(gradient); icon.Apply();
            var decoded = new Texture2D(8, 4, TextureFormat.RGBA32, true, true);
            Check(decoded.LoadImage(icon.EncodeToJPG(97)), "Small JPEG");
            Note(decoded.width); Note(decoded.height); Note((int)decoded.format);
            foreach (var c in decoded.GetPixels32())
            {
                Note(c.r); Note(c.g); Note(c.b); Note(c.a);
            }
            Destroy(icon); Destroy(decoded);
        }
        End();
        complete = stage == sections.Length;
    }
}
