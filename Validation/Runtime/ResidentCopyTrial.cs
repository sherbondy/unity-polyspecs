using System;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

public sealed class ResidentCopyTrial : MonoBehaviour
{
    public int checks;
    public string summary;
    public int textureCPU;
    public int cubeCPU;

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("ResidentCopy step " + checks);
        ++checks;
    }

    void Pixel(Color actual, Color expected)
    {
        Check(Mathf.Abs(actual.r - expected.r) < .01f &&
            Mathf.Abs(actual.g - expected.g) < .01f &&
            Mathf.Abs(actual.b - expected.b) < .01f);
    }

    static int ColorCode(Color c)
    {
        return (c.r > .9f ? 4 : 0) | (c.g > .9f ? 2 : 0) | (c.b > .9f ? 1 : 0);
    }

    void Read(Texture texture, int mip, int layer, int x, int y, Color expected)
    {
        var result = AsyncGPUReadback.Request(texture, mip);
        result.WaitForCompletion();
        Check(result.done && !result.hasError);
        var bytes = result.GetData<byte>(layer);
        int at = (y * (texture.width >> mip) + x) * 4;
        Pixel(new Color(bytes[at] / 255f, bytes[at + 1] / 255f, bytes[at + 2] / 255f), expected);
    }

    public void Evaluate()
    {
        var a = new Texture2D(4, 4, TextureFormat.RGBA32, true, true);
        var b = new Texture2D(4, 4, TextureFormat.RGBA32, true, true);
        var source = new Cubemap(4, TextureFormat.RGBA32, true);
        var dest = new Cubemap(4, TextureFormat.RGBA32, true);
        try
        {
            for (int y = 0; y < 4; ++y)
            for (int x = 0; x < 4; ++x)
            {
                a.SetPixel(x, y, Color.red);
                b.SetPixel(x, y, Color.blue);
                for (int j = 0; j < 6; ++j)
                {
                    source.SetPixel((CubemapFace)j, x, y, Color.green);
                    dest.SetPixel((CubemapFace)j, x, y, Color.black);
                }
            }
            a.Apply(); b.Apply(); source.Apply(); dest.Apply();

            // The CPU copies have pending edits. Check both the copied region
            // and an uncommitted edit outside the region in the destination.
            a.SetPixel(1, 0, Color.yellow);
            b.SetPixel(0, 0, Color.white);
            Graphics.CopyTexture(a, 0, 0, 1, 0, 1, 1, b, 0, 0, 2, 2);
            Pixel(b.GetPixel(2, 2), Color.yellow);
            Pixel(b.GetPixel(0, 0), Color.white);
            Read(b, 0, 0, 2, 2, Color.red);
            Read(b, 0, 0, 0, 0, Color.blue);
            Read(b, 1, 0, 0, 0, Color.blue);
            b.Apply(false);
            Read(b, 0, 0, 2, 2, Color.yellow);

            source.SetPixel(CubemapFace.PositiveX, 0, 0, Color.red, 1);
            dest.SetPixel(CubemapFace.NegativeY, 0, 0, Color.cyan, 1);
            Graphics.CopyTexture(source, 0, 1, dest, 5, 1);
            Pixel(dest.GetPixel(CubemapFace.NegativeZ, 0, 0, 1), Color.red);
            Pixel(dest.GetPixel(CubemapFace.NegativeY, 0, 0, 1), Color.cyan);
            Read(dest, 1, 5, 0, 0, Color.green);
            Read(dest, 1, 3, 0, 0, Color.black);
            dest.Apply(false);
            Read(dest, 1, 5, 0, 0, Color.red);
            Read(dest, 1, 3, 0, 0, Color.cyan);

            a.Apply(false, true);
            Graphics.CopyTexture(a, b);
            textureCPU = ColorCode(b.GetPixel(0, 0));
            Check(!a.isReadable && b.isReadable);
            Read(b, 0, 0, 0, 0, Color.red);
            Read(b, 0, 0, 1, 0, Color.yellow);
            Read(b, 1, 0, 0, 0, Color.red);
            source.Apply(false, true);
            Graphics.CopyTexture(source, dest);
            cubeCPU = ColorCode(dest.GetPixel(CubemapFace.NegativeY, 0, 0, 1));
            Check(!source.isReadable && dest.isReadable);
            for (int i = 0; i < 6; ++i)
                Read(dest, 1, i, 0, 0, i == 0 ? Color.red : Color.green);
            summary = "ResidentCopy PASS";
        }
        finally
        {
            Object.DestroyImmediate(a); Object.DestroyImmediate(b);
            Object.DestroyImmediate(source); Object.DestroyImmediate(dest);
        }
    }

    void Start() => Evaluate();
}
