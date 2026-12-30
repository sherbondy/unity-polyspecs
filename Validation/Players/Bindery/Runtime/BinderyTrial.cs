using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BinderyTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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
    int tick, arrivals, departures;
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
        second.Add(counter);
    }
    void Measure()
    {
        var panel = first.panel;
        var point = new Vector2(40, 30);
        Note(panel == second.panel);
        Note(panel == board.runtimePanel);
        Note(panel == layer.panel);
        Note(panel == overlay.rootVisualElement.panel);
        Note(panel.focusController == second.focusController);
        Note(first.focusController == panel.focusController);
        Note(first.focusController.focusedElement == title);
        Note(second.focusController.focusedElement == counter);
        Note(first == board.rootVisualElement);
        Note(second == extra.rootVisualElement);
        Note(layer.childCount); Note(another.childCount);
        Note(first.parent == layer); Note(second.parent == layer); Note(second.parent == another);
        Note(layer.IndexOf(first)); Note(layer.IndexOf(second));
        Note(layer.Contains(title)); Note(another.Contains(counter));
        Note(arrivals); Note(departures);
        var hit = panel.Pick(point);
        Note(hit == null); Note(hit == title); Note(hit == counter);
        var stack = new System.Collections.Generic.List<VisualElement>();
        panel.PickAll(point, stack);
        Note(stack.Count); Note(stack.IndexOf(title)); Note(stack.IndexOf(counter));
        Note(stack.IndexOf(layer)); Note(stack.IndexOf(first)); Note(stack.IndexOf(second));
        Check(first.panel != null && panel==layer.panel, "Root panel");
        End();
    }
    void LateUpdate()
    {
        if (complete || ++tick < 3) return;
        Measure();
        switch(tick)
        {
            case 3: title.Focus(); break;
            case 4: counter.Focus(); break;
            case 5: extra.sortingOrder = -10; break;
            case 6: extra.panelSettings = overlay.panelSettings; break;
            case 7: extra.panelSettings = board.panelSettings; break;
            case 8: title.RemoveFromHierarchy(); break;
            case 9: first.Add(title); break;
            case 10:
                title.UnregisterCallback<AttachToPanelEvent>(Attach);
                title.UnregisterCallback<DetachFromPanelEvent>(Detach);
                complete = true;
                break;
        }
    }
}
