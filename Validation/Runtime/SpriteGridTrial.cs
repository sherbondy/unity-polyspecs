using System;
using UnityEngine;
using UnityEngine.Rendering.Universal;

public sealed class SpriteGridTrial : MonoBehaviour
{
    public Camera pixelCamera;
    public ParticleSystem stars;
    public int checks;
    public string summary;

    void Check(bool value)
    {
        if (!value) throw new InvalidOperationException("Sprite grid " + checks);
        ++checks;
    }

    public void Evaluate()
    {
        var p = pixelCamera.GetComponent<PixelPerfectCamera>();
        var screen = new RenderTexture(510, 254, 16);
        pixelCamera.targetTexture = screen;
        try
        {
            for (int c = 0; c < 5; ++c)
                for (int g = 0; g < 3; ++g)
                {
                    p.cropFrame = (PixelPerfectCamera.CropFrame)c;
                    p.gridSnapping = (PixelPerfectCamera.GridSnapping)g;
                    pixelCamera.Render();
                    int h = c >= 2 ? 216 : g == 2 ? 252 : 254;
                    float width = c == 4 ? 254f * 16 / 9 : c == 1 || c == 3 ? 384 : 510;
                    float actual = c == 4 ? 254 : h;
                    Check(Mathf.Abs(p.orthographicSize - h / 144f) < .0001f);
                    Check(Mathf.Abs(pixelCamera.rect.width - width / 510) < .0001f);
                    Check(Mathf.Abs(pixelCamera.rect.height - actual / 254) < .0001f);
                    Check(p.requiresUpscalePass == (c == 4));
                    Check(Mathf.Abs(p.RoundToPixel(new Vector3(.38f, .49f, .21f)).x - .375f) < .0001f);
                    float ideal = g == 2 ? h / 144f : h / 48f;
                    int z = Mathf.Max(1, Mathf.RoundToInt(ideal / 1.1f));
                    Check(Mathf.Abs(p.CorrectCinemachineOrthoSize(1.1f) - ideal / z) < .0001f);
                    Check(p.pixelRatio == (g == 2 ? z * 3 : z));
                }
        }
        finally
        {
            pixelCamera.targetTexture = null;
            screen.Release();
        }
        stars.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        var main = stars.main;
        Check(main.startLifetime.constant == float.PositiveInfinity);
        Check(main.startLifetimeMultiplier == float.PositiveInfinity);
        stars.Emit(4);
        var group = new ParticleSystem.Particle[4];
        stars.Simulate(3, false, false, false);
        Check(stars.GetParticles(group) == 4);
        for (int i = 0; i < 4; ++i)
        {
            Check(group[i].startLifetime == float.PositiveInfinity);
            Check(group[i].remainingLifetime == float.PositiveInfinity);
            Check(group[i].GetCurrentSize(stars) == 1);
        }
        summary = "SpriteGrid PASS";
    }
    void Start() => Evaluate();
}
