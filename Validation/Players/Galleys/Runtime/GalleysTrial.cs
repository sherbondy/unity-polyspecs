using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GalleysTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[3500];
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

    public UIDocument board, extra, overlay;
    VisualElement title, counter, first, second, layer, another;
    int tick, arrivals, departures, got, lost;
    void Got(FocusEvent e) => got++;
    void Lost(BlurEvent e) => lost++;
    void Attach(AttachToPanelEvent e) { if (e.destinationPanel == title.panel) arrivals++; }
    void Detach(DetachFromPanelEvent e) { if (e.originPanel == layer.panel) departures++; }
    VisualElement Card(string name)
    {
        var card = new VisualElement { name = name, focusable = true };
        card.style.position = Position.Absolute;
        card.style.left = 10; card.style.top = 10;
        card.style.width = 120; card.style.height = 60;
        card.style.backgroundColor = Color.green;
        return card;
    }
    void Start()
    {
        first = board.rootVisualElement;
        second = extra.rootVisualElement;
        layer = first.panel.visualTree;
        another = overlay.rootVisualElement.panel.visualTree;
        title = Card("play");
        counter = Card("score");
        title.RegisterCallback<AttachToPanelEvent>(Attach);
        title.RegisterCallback<DetachFromPanelEvent>(Detach);
        first.Add(title);
        counter.RegisterCallback<FocusEvent>(Got);
        counter.RegisterCallback<BlurEvent>(Lost);
        second.Add(counter);
    }
    void Measure()
    {
        var panel = first.panel;
        var a = panel.focusController;
        var b = overlay.rootVisualElement.panel.focusController;
        Note(a.focusedElement == counter); Note(a.focusedElement == title);
        Note(b.focusedElement == counter); Note(a.focusedElement == null);
        Note(b.focusedElement == null); Note(got); Note(lost);
        Note(title.hasFocusPseudoState); Note(counter.hasFocusPseudoState);
        Note(counter.panel == panel); Note(counter.panel == another.panel);
        Note(second.parent == another); Note(second.parent == layer);
        Check(first.panel == panel, "Attached");
        End();
    }
    void LateUpdate()
    {
        if (complete || ++tick < 3) return;
        Measure();
        switch(tick)
        {
            case 3: counter.Focus(); break;
            case 4: extra.panelSettings = overlay.panelSettings; break;
            case 5: extra.panelSettings = board.panelSettings; break;
            case 6: extra.panelSettings = overlay.panelSettings; break;
            case 7: counter.Focus(); break;
            case 8: title.Focus(); break;
            case 9: extra.panelSettings = board.panelSettings; break;
            case 10: counter.Focus(); break;
            case 11: counter.RemoveFromHierarchy(); break;
            case 12: second.Add(counter); break;
            case 13: counter.Focus(); break;
            case 14: extra.enabled = false; break;
            case 15: extra.enabled = true; break;
            case 16:
                counter.UnregisterCallback<FocusEvent>(Got);
                counter.UnregisterCallback<BlurEvent>(Lost);
                complete = true;
                break;
        }
    }
}
