using System;
using UnityEngine;
using UnityEngine.Rendering;
using SH = UnityEngine.Rendering.SphericalHarmonicsL2;

public sealed class AmbientTrial : MonoBehaviour
{
    public SH reference;
    public int checks, hash;
    public int frame;
    public bool done;
    // Leave enough frames for the Simulator to sample every shader state.
    void Update()
    {
        if (!done)
            return;
        ++frame;
        if (frame == 12)
        {
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(.4f, .7f, .9f);
        }
        if (frame == 32)
        {
            RenderSettings.ambientMode = AmbientMode.Custom;
            var p = new SH();
            for (int c = 0; c < 3; c++)
                for (int i = 0; i < 9; i++)
                    p[c, i] = (i + 1 + c * 9) * .125f;
            RenderSettings.ambientProbe = p;
            p.Clear();
        }
        if (frame == 52)
            RenderSettings.reflectionIntensity = 1.75f;
        if (frame == 72)
        {
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.fog = false;
        }
    }
    public string failed;
    void Check(bool ok, string step)
    {
        checks++;
        if (!ok)
            failed += step + " ";
    }
    void Near(float actual, float value, string step) => Check(Mathf.Abs(actual - value) < .000004f, step);
    void Start()
    {
        var a = new SH();
        a.AddDirectionalLight(Vector3.right, Color.red, 1);
        hash = a.GetHashCode();
        Near(a[0, 0], 8f / 17, "low");
        Near(a[0, 3], 16f / 17, "axis");
        Near(a[0, 8], 7.5f / 17, "edge");
        var dirs = new[] { Vector3.right, Vector3.left, Vector3.up, new Vector3(1, 1, 1).normalized };
        var colors = new Color[4];
        a.Evaluate(dirs, colors);
        Near(colors[0].r, 2, "right");
        Near(colors[1].r, 2f / 17, "left");
        Near(colors[3].r, 1.01397669f, "diagonal");
        Check(colors[3].a == 1 && colors[3].g == 0, "rgba");
        var b = a;
        b[1, 1] = .125f;
        Check(a != b && a[1, 1] == 0, "copy");
        SH c = 2 * a + b * .5f;
        Near(c[0, 3], 40f / 17, "add");
        Near(c[1, 1], .0625f, "mul");
        c.Clear();
        Check(c.Equals(default(SH)) && b == b * 1, "equal");
        object box = a;
        Check(a.Equals(box) && box.Equals(a) && box.GetHashCode() == hash && !a.Equals((object)2), "box");
        c.AddAmbientLight(new Color(.2f, .4f, .6f));
        c.AddDirectionalLight(Vector3.up, Color.green, .75f);
        c.Evaluate(dirs, colors);
        Near(colors[2].g, 1.9f, "green");
        Near(colors[1].b, .6f, "ambient");
        float previous = c[1, 0];
        reference = c;
        reference[1, 0] = .5f;
        Check(reference != c && c[1, 0] == previous, "field");
        bool caught = false;
        try
        {
            c[3, 0] = 0;
        }
        catch (IndexOutOfRangeException) { caught = true; }
        Check(caught, "range");
        caught = false;
        try
        {
            c.Evaluate(null, colors);
        }
        catch (ArgumentNullException) { caught = true; }
        Check(caught, "null");
        caught = false;
        try
        {
            c.Evaluate(dirs, new Color[3]);
        }
        catch (ArgumentException) { caught = true; }
        Check(caught, "sizes");
        var sun = RenderSettings.sun;
        Check(sun != null && sun.type == LightType.Directional, "sun");
        RenderSettings.sun = null;
        Check(RenderSettings.sun == sun, "auto");
        var other = new GameObject("Fill").AddComponent<Light>();
        other.type = LightType.Directional;
        other.color = Color.green;
        other.intensity = 2;
        Check(RenderSettings.sun == other, "bright");
        other.color = Color.red;
        Check(RenderSettings.sun == sun, "color");
        sun.enabled = false;
        Check(RenderSettings.sun == other, "off");
        other.gameObject.SetActive(false);
        Check(RenderSettings.sun == null, "none");
        RenderSettings.sun = other;
        Check(RenderSettings.sun == other, "explicit");
        sun.enabled = true;
        RenderSettings.sun = sun;
        Check(RenderSettings.sun == sun, "restore");
        RenderSettings.ambientMode = AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(.4f, .3f, .2f, .8f);
        RenderSettings.ambientIntensity = 1.5f;
        Near(RenderSettings.ambientSkyColor.a, .8f, "alias");
        Near(RenderSettings.ambientProbe[0, 0], .132868335f, "flat");
        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(.9f, .7f, .1f, .3f);
        RenderSettings.ambientGroundColor = new Color(.3f, .6f, .8f, .21f);
        RenderSettings.ambientEquatorColor = new Color(.5f, .4f, .7f, .22f);
        Near(RenderSettings.ambientProbe[0, 0], .286136f, "tricolor");
        Near(RenderSettings.ambientProbe[0, 1], .194373354f, "tri axis");
        Near(RenderSettings.ambientProbe[0, 6], -.011264828f, "tri quadratic");
        Near(RenderSettings.ambientProbe[0, 8], -.0337944478f, "tri diff");
        RenderSettings.ambientProbe = c;
        Check(RenderSettings.ambientProbe != c, "store");
        RenderSettings.ambientMode = AmbientMode.Custom;
        Check(RenderSettings.ambientProbe == c, "custom");
        var p = RenderSettings.ambientProbe;
        p.Clear();
        Check(RenderSettings.ambientProbe != p, "clone");
        RenderSettings.ambientMode = AmbientMode.Skybox;
        Near(RenderSettings.ambientProbe[0, 0], .2f * 2.44006157f, "sky gain");
        RenderSettings.reflectionIntensity = .2f;
        RenderSettings.reflectionBounces = 8;
        RenderSettings.defaultReflectionResolution = 96;
        Check(RenderSettings.reflectionBounces == 5 && RenderSettings.defaultReflectionResolution == 128, "reflection");
        RenderSettings.fogColor = Color.cyan;
        RenderSettings.fog = true;
        Check(RenderSettings.fog && RenderSettings.fogColor == Color.cyan, "haze");
        done = true;
    }
}
