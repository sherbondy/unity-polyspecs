using System;
using UnityEngine;
using UnityEngine.UI;

public sealed class HudSizingTrial : MonoBehaviour
{
    public Camera title;
    public Camera secondary;
    public Canvas display;
    public Canvas spatial;
    public Button control;
    public int clicks;
    public int checks;
    public string summary;

    void Check(bool value)
    {
        if (!value) throw new InvalidOperationException("HudSizing step " + checks);
        ++checks;
    }

    void Near(float a, float b) => Check(Mathf.Abs(a - b) < .0003f);
    void PixelRatio(float ratio, float reference)
    {
        Canvas.ForceUpdateCanvases();
        Near(display.scaleFactor, ratio);
        Near(display.referencePixelsPerUnit, reference);
    }

    public void Evaluate()
    {
        var cfg = display.GetComponent<CanvasScaler>();
        Check(cfg && cfg.enabled && display.isRootCanvas);
        Check(cfg.uiScaleMode == CanvasScaler.ScaleMode.ConstantPixelSize);
        PixelRatio(1.5f, 96);
        cfg.referenceResolution = new Vector2(Screen.width / 2f, Screen.height / 4f);
        cfg.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        cfg.matchWidthOrHeight = .5f;
        cfg.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
        PixelRatio(Mathf.Sqrt(8), 96);
        cfg.screenMatchMode = CanvasScaler.ScreenMatchMode.Expand;
        PixelRatio(2, 96);
        cfg.screenMatchMode = CanvasScaler.ScreenMatchMode.Shrink;
        PixelRatio(4, 96);
        cfg.uiScaleMode = CanvasScaler.ScaleMode.ConstantPhysicalSize;
        cfg.referencePixelsPerUnit = 80;
        cfg.fallbackScreenDPI = 144;
        cfg.defaultSpriteDPI = 120;
        float dpi = Screen.dpi == 0 ? cfg.fallbackScreenDPI : Screen.dpi;
        var units = new float[] { 2.54f, 25.4f, 1, 72, 6 };
        for (int j = 0; j < units.Length; ++j)
        {
            cfg.physicalUnit = (CanvasScaler.Unit)j;
            PixelRatio(dpi / units[j], 80 * units[j] / 120);
        }
        cfg.enabled = false;
        PixelRatio(1, 100);
        cfg.uiScaleMode = CanvasScaler.ScaleMode.ConstantPixelSize;
        cfg.scaleFactor = 2.5f;
        cfg.enabled = true;
        PixelRatio(2.5f, 80);
        cfg.defaultSpriteDPI = 0;
        Near(cfg.defaultSpriteDPI, 1);
        cfg.referenceResolution = Vector2.zero;
        Near(cfg.referenceResolution.x * 100000, 1);
        Near(cfg.referenceResolution.y * 100000, 1);
        cfg.scaleFactor = -2;
        Near(cfg.scaleFactor * 100, 1);
        cfg.scaleFactor = 1;
        PixelRatio(1, 80);
        var world = spatial.GetComponent<CanvasScaler>();
        Check(spatial.renderMode == RenderMode.WorldSpace);
        Near(spatial.scaleFactor, 2);
        Near(spatial.referencePixelsPerUnit, 70);
        world.dynamicPixelsPerUnit = 3.25f;
        Canvas.ForceUpdateCanvases();
        Near(spatial.scaleFactor, 3.25f);
        world.enabled = false;
        Canvas.ForceUpdateCanvases();
        Near(spatial.scaleFactor, 1);
        world.enabled = true;
        Canvas.ForceUpdateCanvases();
        Near(spatial.scaleFactor, 3.25f);
        title.enabled = false;
        secondary.enabled = true;
        Check(Camera.main == secondary);
        summary = "HudSizing PASS";
    }

    void Selected()
    {
        ++clicks;
        control.image.color = clicks == 1 ? Color.green : Color.red;
    }

    void Start()
    {
        control.onClick.AddListener(Selected);
        Evaluate();
    }
}
