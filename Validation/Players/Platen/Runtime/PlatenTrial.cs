#pragma warning disable CS0618
using System.Collections.Generic;
using UnityEngine;

// A skewed, nested panel and a low-level quad uploader. Only the test
// driver samples these values. The game uses ordinary Unity APIs.
[DefaultExecutionOrder(28000)]
public sealed class PlatenTrial : MonoBehaviour
{
    public Camera view;
    public Canvas canvas;
    public RectTransform panel;
    public CanvasRenderer target;
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    readonly Vector3[] corners = new Vector3[4];
    readonly List<Vector4> values = new List<Vector4>();

    void Check(bool success, string reason)
    {
        checks++;
        samples[count++] = success ? 1f : 0f;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Area(Rect r, bool project)
    {
        panel.GetWorldCorners(corners);
        Vector2 low = Vector2.positiveInfinity;
        Vector2 high = Vector2.negativeInfinity;
        for (int i = 0; i < 4; ++i)
        {
            Vector2 point = project ? view.WorldToScreenPoint(corners[i]) : corners[i];
            low = Vector2.Min(low, point);
            high = Vector2.Max(high, point);
        }
        Check(Vector2.Distance(low, r.min) < 0.002f && Vector2.Distance(high, r.max) < 0.002f,
            "Projected extent");
        float w = project ? Screen.width : 1f;
        float h = project ? Screen.height : 1f;
        samples[count++] = r.x / w;
        samples[count++] = r.y / h;
        samples[count++] = r.width / w;
        samples[count++] = r.height / h;
    }

    void Submit(int quads, bool useList)
    {
        int n = quads * 4;
        var vertices = new UIVertex[useList ? n : n + 4];
        for (int i = 0; i < vertices.Length; ++i)
        {
            var vertex = UIVertex.simpleVert;
            vertex.position = new Vector3((i >= 4 ? 25 : -25) + ((i % 4) < 2 ? -10 : 10),
                (i % 4 == 0 || i % 4 == 3) ? -12 : 12, 0);
            vertex.color = new Color32((byte)(88 + i), 170, 223, 255);
            vertex.uv0 = new Vector4(i, 2, 3, 4);
            vertex.uv1 = new Vector4(i + 1, 4, 5, 6);
            vertex.uv2 = new Vector4(i + 2, 6, 7, 8);
            vertex.uv3 = new Vector4(i + 3, 8, 9, 10);
            vertices[i] = vertex;
        }
        if (useList) target.SetVertices(new List<UIVertex>(vertices));
        else target.SetVertices(vertices, n);
        vertices[0] = default;
        Mesh result = target.GetMesh();
        Check(result && result.vertexCount == n, "Canvas mesh snapshot");
        if (!result || result.vertexCount != n) return;
        var colors = result.colors32;
        var positions = result.vertices;
        var indices = result.triangles;
        Check(indices.Length == 6 * quads, "Index count");
        Check(positions[0].x == -35 && positions[0].y == -12 && colors[0].r == 88, "Copied first vertex");
        Check(colors[n - 1].r == 87 + n, "Last color");
        for (int i = 0; i < indices.Length; ++i) samples[count++] = indices[i];
        for (int i = 0; i < 4; ++i)
        {
            values.Clear();
            result.GetUVs(i, values);
            Check(values.Count == n, "UV count");
            if (values.Count == n)
            {
                Check(values[0].x == i && values[n - 1].w == 4 + 2 * i, "Preserved UV components");
                for (int j = 0; j < n; ++j)
                {
                    samples[count++] = values[j].x;
                    samples[count++] = values[j].w;
                }
            }
        }
    }

    void Materials()
    {
        Material m = Canvas.GetDefaultCanvasTextMaterial();
        Check(m && m == Canvas.GetDefaultCanvasMaterial(), "Default UI identity");
        Check(m.name == "Default UI Material" && m.shader.name == "UI/Default", "Default UI surface");
        Check(m.renderQueue == 3000, "Default UI render queue");
        Check(m.shader == Shader.Find("UI/Default"), "Shader lookup");
    }

    void InvalidInputs()
    {
        bool missing = false, list = false, rect = false, shortBuffer = false;
        try { target.SetVertices(null, 4); }
        catch (System.NullReferenceException) { missing = true; }
        try { target.SetVertices(null); }
        catch (System.NullReferenceException) { list = true; }
        try { RectTransformUtility.GetScreenRect(null); }
        catch (System.NullReferenceException) { rect = true; }
        try { target.SetVertices(new UIVertex[3], 3); }
        catch (System.IndexOutOfRangeException) { shortBuffer = true; }
        Check(missing && list && rect && shortBuffer, "Typed input failures");
        target.SetVertices(new UIVertex[8], 5);
        Check(target.GetMesh().vertexCount == 8, "Complete partial quad");
        target.SetVertices(new UIVertex[4], -1);
        Check(target.GetMesh().vertexCount == 0, "Negative count");
        target.SetVertices(new UIVertex[0], 0);
        Check(target.GetMesh().vertexCount == 0, "Empty count");
        target.Clear();
    }

    void Update()
    {
        if (complete) return;
        if (stage < 4)
        {
            if (stage == 1) view.orthographic = true;
            if (stage == 2) view.enabled = false;
            if (stage == 3)
            {
                view.enabled = true;
                view.orthographic = false;
                panel.localRotation = Quaternion.Euler(10, -11, 33);
                panel.localScale = new Vector3(-1, .6f, 1);
            }
            Check(Camera.main == (stage == 2 ? null : view), "Main camera");
            Area(RectTransformUtility.GetScreenRect(panel, null), false);
            Area(RectTransformUtility.GetScreenRect(panel, view), true);
            Area(RectTransformUtility.GetScreenRect(panel), stage != 2);
        }
        else if (stage == 4) Submit(1, false);
        else if (stage == 5) Submit(2, true);
        else if (stage == 6) Submit(2, false);
        else if (stage == 7) Materials();
        else if (stage == 8) InvalidInputs();
        else
        {
            target.Clear();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var overlay = RectTransformUtility.GetScreenRect(panel, view);
            var plain = panel.GetWorldRect();
            Check(Vector2.Distance(overlay.min, plain.min) < .001f &&
                Vector2.Distance(overlay.max, plain.max) < .001f, "Overlay ignores camera");
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}
