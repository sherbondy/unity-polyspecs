using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FluoriteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[15];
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

    public UIDocument board;
    VisualElement root, card, badge;
    int tick;
    void Start()
    {
        root = board.rootVisualElement;
        card = new VisualElement { name = "Readout" };
        badge = new VisualElement { name = "Badge" };
        root.Add(card);
        card.Add(badge);
        var c = card.style;
        c.position = Position.Absolute;
        c.left = 5.25f; c.top = 2.75f; c.width = 280; c.height = 120;
        c.borderLeftWidth = 1.3f; c.borderTopWidth = .4f;
        var b = badge.style;
        b.position = Position.Absolute;
        b.left = Length.Percent(25); b.top = Length.Percent(50);
        b.width = Length.Percent(75); b.height = Length.Percent(50);
        SetScale();
    }
    void SetScale()
    {
        var ps = board.panelSettings;
        ps.scale = stage % 3 == 2 ? .75f : 1;
        if (stage < 6)
        {
            ps.scaleMode = PanelScaleMode.ConstantPhysicalSize;
            ps.fallbackDpi = 96;
            float density = Screen.dpi > 0 ? Screen.dpi : ps.fallbackDpi;
            // Keep the density ratio the same on displays with and without a reading.
            float ratio = new float[] { 1f, 96f / 255, .5f, 2f, 1.5f, 1.25f }[stage];
            ps.referenceDpi = density / ratio;
        }
        else if (stage < 9)
        {
            ps.scaleMode = PanelScaleMode.ConstantPixelSize;
            ps.scale = stage == 6 ? 1f : stage == 7 ? .75f : 1.5f;
        }
        else
        {
            ps.scaleMode = PanelScaleMode.ScaleWithScreenSize;
            ps.referenceResolution = new Vector2Int(288, 384);
            ps.screenMatchMode = (PanelScreenMatchMode)((stage - 9) % 3);
            ps.match = stage < 12 ? .25f : .875f;
        }
    }

    void Update()
    {
        if (complete || ++tick % 3 != 0) return;
        var ps = board.panelSettings;
        var panel = root.panel;
        Check(panel != null && panel == card.panel && panel == badge.panel, "Attached");
        Note((int)ps.scaleMode); Note(ps.scale);
        Note(root.layout); Note(card.layout); Note(badge.layout);
        Note(card.resolvedStyle.borderLeftWidth); Note(card.resolvedStyle.borderTopWidth);
        Note(badge.worldBound);
        foreach (var corner in new [] { Vector2.zero, new Vector2(192, 120), new Vector2(384, 240) })
        {
            Vector2 point = RuntimePanelUtils.ScreenToPanel(panel, corner);
            Note(point);
            var hit = panel.Pick(point);
            Note(hit == badge); Note(hit == card); Note(hit == root);
        }
        Check(root.layout.width > 0 && badge.layout.width > 0, "Positive extent");
        End();
        if (stage == sections.Length) complete = true;
        else SetScale();
    }
}
