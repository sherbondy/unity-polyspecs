using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GessoTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[37];
    public float[] samples = new float[4608];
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

    public UIDocument board, extra;
    VisualElement root, layer, content, second;
    int tick, draws;

    void Draw(MeshGenerationContext ctx) => draws++;

    void Status(VisualElement e)
    {
        if (e == null) { Note(false); return; }
        Note(true);
        Note(e.panel != null);
        Note(e.parent == null);
        Note(e.parent == layer);
        Note(e == layer);
        Note(e == root);
        Note(e == second);
        Note(e.hasRootPseudoState);
        Note(e.enabledSelf);
        Note(e.enabledInHierarchy);
        Note(e.IsMarkedForRepaint());
        Note(e.disablePlayModeTint);
        Note(e.contentContainer == e);
        Note(e.childCount);
        Note(e.hierarchy.childCount);
        Note(e.Contains(content));
        Note(e.Contains(root));
        Note(e.Contains(second));
        Note(e.Contains(e));
        Note(e.IndexOf(content));
        Note(e.IndexOf(root));
        Note(e.IndexOf(second));
    }
    void Capture()
    {
        Note(draws);
        Note(board.rootVisualElement == root);
        Note(extra.rootVisualElement == second);
        Note(root.panel == second.panel);
        Note(root.panel == layer.panel);
        Note(root.panel.visualTree == layer);
        Note(root.panel.isDirty);
        Note(root.panel.visualTree.Q("reading") == content);
        Status(layer); Status(root); Status(content); Status(second);
        Check(layer != null && layer.panel != null, "Root remains active");
        End();
    }
    void Start()
    {
        root = board.rootVisualElement;
        second = extra.rootVisualElement;
        layer = root.panel.visualTree;
        content = new VisualElement { name = "reading" };
        content.disablePlayModeTint = false;
        content.style.width = 120; content.style.height = 36;
        content.style.backgroundColor = Color.yellow;
        content.generateVisualContent += Draw;
        root.Add(content);
        Capture();
    }
    void LateUpdate()
    {
        if (complete) return;
        Capture();
        ++tick;
        switch(tick){
            case 4: content.MarkDirtyRepaint(); break;
            case 6: content.RemoveFromHierarchy(); break;
            case 9: root.Add(content); break;
            case 12: extra.enabled = false; break;
            case 16: extra.enabled = true; break;
            case 20: second = extra.rootVisualElement; break;
            case 21: extra.sortingOrder = -3; break;
            case 24: content.style.opacity = .85f; break;
            case 27: content.style.width = 147; break;
            case 30: content.style.display = DisplayStyle.None; break;
            case 33: content.style.display = DisplayStyle.Flex; break;
            case 36:
                content.generateVisualContent -= Draw;
                complete = true;
                break;
        }
    }
}
