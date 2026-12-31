using System;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class JasperTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[1800];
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

    // A mirrored, paged inventory. The same custom cell draws a marker
    // through uGUI, receives a routed scroll and participates in clipping.
    public sealed class Cell : MaskableGraphic, IScrollHandler
    {
        public int slot, draws;
        public float travel;
        public void OnScroll(PointerEventData value)
        {
            travel += value.scrollDelta.y;
            slot = Mathf.Clamp(Mathf.RoundToInt(travel), 0, 7);
            SetVerticesDirty();
            value.Use();
        }
        protected override void OnPopulateMesh(VertexHelper helper)
        {
            draws++;
            helper.Clear();
            float x = 8 * slot - 28;
            for (int i = 0; i < 4; ++i)
            {
                var point = UIVertex.simpleVert;
                point.color = color;
                point.uv0 = new Vector4(i >= 2 ? 1f : 0f, i == 1 || i == 2 ? 1f : 0f, 0, 0);
                point.position = new Vector3(x + point.uv0.x * 7, point.uv0.y * 22 - 11, 0);
                helper.AddVert(point);
            }
            helper.AddTriangle(0, 1, 2);
            helper.AddTriangle(2, 3, 0);
        }
    }

    Canvas canvas;
    Cell item;
    EventSystem events;
    RectTransform panel, shelf;
    int changed;
    RectTransform Make(string label, Transform parent, Vector2 size)
    {
        var node = new GameObject(label, typeof(RectTransform));
        var t = (RectTransform)node.transform;
        if (parent) t.SetParent(parent, false);
        t.sizeDelta = size;
        return t;
    }

    void Record(RectTransform t)
    {
        Note(t.pivot); Note(t.anchorMin); Note(t.anchorMax);
        Note(t.anchoredPosition); Note(t.sizeDelta); Note(t.rect);
    }

    void Changed(bool hidden) { changed += hidden ? 1 : 16; }

    void Start()
    {
        var controls = new GameObject("Controls");
        events = controls.AddComponent<EventSystem>();
        var input = controls.AddComponent<BaseInput>();
        var cursor = input.compositionCursorPos;
        var ime = input.imeCompositionMode;
        try
        {
            input.compositionCursorPos = new Vector2(188, 64);
            input.imeCompositionMode = IMECompositionMode.Off;
            Note(input.compositionCursorPos);
            Note(input.imeCompositionMode == Input.imeCompositionMode);
            Note(input.touchSupported == Input.touchSupported);
        }
        finally
        {
            input.compositionCursorPos = cursor;
            input.imeCompositionMode = ime;
        }
        var root = Make("Canvas", null, new Vector2(800, 600));
        canvas = root.gameObject.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        panel = Make("Panel", root, new Vector2(260, 140));
        shelf = Make("Inventory", panel, new Vector2(90, 30));
        shelf.anchorMin = new Vector2(.125f, .25f);
        shelf.anchorMax = new Vector2(.5f, .75f);
        shelf.pivot = new Vector2(.75f, .25f);
        shelf.anchoredPosition = new Vector2(-24, 6);
        item = shelf.gameObject.AddComponent<Cell>();
        item.color = new Color32(68, 210, 165, 255);
        item.onCullStateChanged.AddListener(Changed);
        CanvasUpdateRegistry.RegisterCanvasElementForLayoutRebuild(item);
        Canvas.ForceUpdateCanvases();
        var output = Display.displays[canvas.targetDisplay];
        Note(output.renderingHeight == Screen.height); Note(canvas.targetDisplay);
        Note(item.material != null); Note(item.material == item.defaultMaterial);
        Check(item.draws > 0, "Inventory did not draw");
        Record(shelf);
        End();
    }

    void Scroll(float dy)
    {
        var ev = new Event { type = EventType.ScrollWheel, button = 1, delta = new Vector2(0, dy) };
        Note((int)ev.rawType); Note(ev.button); Note(string.IsNullOrEmpty(ev.commandName));
        var data = new PointerEventData(events) { scrollDelta = ev.delta };
        int before = item.draws;
        ((IScrollHandler)item).OnScroll(data);
        Canvas.ForceUpdateCanvases();
        Note(data.used); Note(item.slot); Note(item.travel); Note(item.draws > before);
        var mesh = item.canvasRenderer.GetMesh();
        Check(mesh && mesh.vertexCount == 4, "Expected four uGUI vertices");
        if (mesh)
        {
            Note(mesh.vertexCount); Note(mesh.triangles.Length);
            Note(mesh.bounds.center); Note(mesh.bounds.size);
            var vertices = mesh.vertices;
            for (int j = 0; j < vertices.Length; ++j) Note(vertices[j]);
        }
    }

    void Flip(int axis, bool keep)
    {
        RectTransformUtility.FlipLayoutOnAxis(panel, axis, keep, true);
        Canvas.ForceUpdateCanvases();
        Record(panel); Record(shelf);
        var point = RectTransformUtility.WorldToScreenPoint(null, shelf.TransformPoint(shelf.rect.center));
        Note(RectTransformUtility.RectangleContainsScreenPoint(shelf, point, null));
        Note(RectTransformUtility.RectangleContainsScreenPoint(shelf, point + Vector2.right * 500, null));
    }

    void Clip(bool valid, bool maskable)
    {
        item.maskable = maskable;
        item.Cull(new Rect(-4096, -4096, 8192, 8192), valid);
        Note(item.maskable); Note(item.canvasRenderer.cull); Note(changed);
    }

    void Update()
    {
        if (complete) return;
        switch (stage)
        {
            case 1: Scroll(2.25f); break;
            case 2: Flip(0, false); break;
            case 3: Scroll(5.5f); break;
            case 4: Flip(1, true); break;
            case 5: Clip(false, true); break;
            case 6: Clip(true, true); break;
            case 7: Clip(false, false); break;
            case 8: Clip(true, false); break;
            case 9:
                Scroll(-12);
                item.onCullStateChanged.RemoveListener(Changed);
                Check(item.slot == 0, "Inventory did not scroll back");
                complete = true;
                break;
            default: failure = "Unexpected screen state"; complete = true; break;
        }
        End();
    }
}
