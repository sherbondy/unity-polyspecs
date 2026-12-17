using System;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class CubeCaptureTrial : MonoBehaviour
{
    public Camera capture;
    public int checks;
    public int stage;
    public RenderTexture faces, copied;
    public Texture2D sample;
    int frame;

    void Check(bool condition)
    {
        if (!condition) throw new InvalidOperationException("Cube render check " + checks);
        checks++;
    }
    public void Draw()
    {
        var d = new RenderTextureDescriptor(64, 64, RenderTextureFormat.ARGB32, 16);
        d.dimension = TextureDimension.Cube;
        faces = new RenderTexture(d);
        Check(faces.Create());
        Check(capture.RenderToCubemap(faces));
        Check(capture.targetTexture == null && !capture.enabled);
        stage = 1;
    }
    public void ReplaceFace()
    {
        var mask = capture.cullingMask;
        var background = capture.backgroundColor;
        capture.cullingMask = 0;
        capture.backgroundColor = Color.cyan;
        Check(capture.RenderToCubemap(faces, 1 << (int)CubemapFace.PositiveX));
        capture.cullingMask = mask;
        capture.backgroundColor = background;
        stage = 2;
    }
    public void Read()
    {
        var old = RenderTexture.active;
        sample = new Texture2D(64, 64, TextureFormat.RGBA32, false, true);
        Graphics.SetRenderTarget(faces, 0, CubemapFace.PositiveX);
        Check(RenderTexture.active == faces);
        sample.ReadPixels(new Rect(0, 0, 64, 64), 0, 0);
        Check(sample.GetPixel(16, 32).g > .99f && sample.GetPixel(16, 32).r < .01f);
        Graphics.SetRenderTarget(faces, 0, CubemapFace.PositiveY);
        sample.ReadPixels(new Rect(0, 0, 64, 64), 0, 0);
        Check(sample.GetPixel(32, 32).b > .99f);
        Check(sample.GetPixel(32, 48).r > .47f && sample.GetPixel(32, 48).r < .53f);
        RenderTexture.active = old;
        copied = new RenderTexture(64, 64, 0, RenderTextureFormat.ARGB32);
        Check(copied.Create());
        Graphics.CopyTexture(faces, (int)CubemapFace.NegativeX, 0, copied, 0, 0);
        stage = 3;
    }
    void Start() => Draw();
    void Update()
    {
        frame++;
        if (frame == 25) ReplaceFace();
        if (frame == 43) Read();
    }
}
