using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.Collections;
using UnityEngine.Experimental.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class EmulsionTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    const int width = 8, height = 8;
    void Update()
    {
        if (complete) return;
        bool hdr = stage >= 4;
        var source = new Texture2D(width, height, hdr ? TextureFormat.RGBAFloat : TextureFormat.RGBA32, false, true);
        var color = new Color[width * height];
        var pixels = new Color32[color.Length];
        for (int i = 0; i < pixels.Length; i++)
        {
            int x = i % width, y = i / width;
            pixels[i] = new Color32((byte)(x * 35), (byte)(y * 33), (byte)(x * y * 5), (byte)(255 - i * 4));
            color[i] = new Color((x - 3) * .25f, y * 1.5f, (x * y - 10) * .125f, i * .015625f);
        }
        byte[] file;
        if (hdr)
        {
            source.SetPixels(color); source.Apply();
            var options = stage % 2 == 0 ? Texture2D.EXRFlags.None : Texture2D.EXRFlags.OutputAsFloat;
            if (stage / 2 == 3) options |= Texture2D.EXRFlags.CompressZIP;
            if (stage / 2 == 4) options |= Texture2D.EXRFlags.CompressRLE;
            if (stage / 2 == 5) options |= Texture2D.EXRFlags.CompressPIZ;
            file = source.EncodeToEXR(options);
            Check(file.Length > 4 && file[0] == 118 && file[1] == 47 && file[2] == 49 && file[3] == 1, "EXR signature");
        }
        else
        {
            source.SetPixels32(pixels); source.Apply();
            if (stage == 0) file = source.EncodeToPNG();
            else if (stage == 1) file = ImageConversion.EncodeArrayToPNG(pixels,
                GraphicsFormat.R8G8B8A8_UNorm, width, height, width * 4);
            else
            {
                var raw = source.GetRawTextureData<byte>();
                using (var coded = ImageConversion.EncodeNativeArrayToPNG(raw, GraphicsFormat.R8G8B8A8_UNorm,
                    width, height, stage == 2 ? 0u : (uint)width * 4))
                    file = coded.ToArray();
            }
            Check(file.Length > 8 && file[0] == 137 && file[1] == 80 && file[2] == 78 && file[3] == 71, "PNG signature");
        }
        var copy = new Texture2D(1, 2, TextureFormat.RGBA32, false, true);
        bool read = copy.LoadImage(file, false);
        Check(read && copy.width == width && copy.height == height, "LoadImage");
        Note(copy.width); Note(copy.height); Note((int)copy.format); Note(copy.mipmapCount);
        if (hdr)
        {
            foreach (var c in copy.GetPixels()) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
        }
        else
        {
            foreach (var c in copy.GetPixels32()) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
        }
        Destroy(copy); Destroy(source);
        End();
        complete = stage == sections.Length;
    }
}
