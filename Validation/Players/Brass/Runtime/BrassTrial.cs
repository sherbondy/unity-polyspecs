using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.VectorGraphics;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BrassTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[12800];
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

    static List<VectorUtils.Geometry> Shapes(bool rounded)
    {
        var shape = new Shape { Fill = new SolidFill { Color = Color.red } };
        var circle = new Shape { Fill = new SolidFill { Color = Color.blue } };
        var area = new Rect(2f, 3f, 16f, 8f);
        if (rounded)
        {
            var a = new Vector2(4f, 3f);
            var b = new Vector2(2f, 1f);
            VectorUtils.MakeRectangleShape(shape, area, a, b, a, b);
            VectorUtils.MakeEllipseShape(circle, new Vector2(6f,12f), 3f, 4f);
        }
        else
        {
            VectorUtils.MakeRectangleShape(shape, area);
            VectorUtils.MakeCircleShape(circle, new Vector2(6f, 12f), 4f);
        }
        var quality = new VectorUtils.TessellationOptions {
            StepDistance = 1f, MaxCordDeviation = 0.25f, MaxTanAngleDeviation = 0.3f, SamplingStepSize = 0.02f
        };
        var scene = new Scene { Root = new SceneNode { Shapes = new List<Shape> { shape, circle } } };
        return VectorUtils.TessellateScene(scene, quality, null);
    }

    void Curves()
    {
        var a = Matrix2D.Translate(new Vector2(2f,-1f)) * Matrix2D.Scale(new Vector2(2f,3f));
        var b = new BezierSegment {
            P0 = new Vector2(1f, 2f), P1 = new Vector2(10f, 8f),
            P2 = new Vector2(2f, 5f), P3 = new Vector2(4f, 6f)
        };
        var line = VectorUtils.MakeLine(b.P0, b.P3);
        Note(VectorUtils.SegmentLength(b, .01f));
        Note(VectorUtils.SegmentLength(line, .01f));
        for (int i = 0; i <= 16; ++i)
        {
            float t = i / 16f;
            Vector2 tangent, normal;
            var point = VectorUtils.EvalFull(b, t, out tangent, out normal);
            Note(point); Note(tangent); Note(normal);
            Note(a * point); Note(VectorUtils.Eval(line, t));
        }
        Vector2[] vertices;
        ushort[] indices;
        VectorUtils.TessellateRect(new Rect(1f, 2f, 3f, 4f), out vertices, out indices);
        Check(vertices.Length == 4 && indices.Length == 6, "Rectangle");
        foreach (var v in vertices) Note(v);
        foreach (var index in indices) Note(index);
    }

    void Geometry(bool rounded)
    {
        var shapes = Shapes(rounded);
        Check(shapes.Count == 2, "Two fills");
        foreach (var g in shapes)
        {
            Note(g.Vertices.Length); Note(g.Indices.Length);
            Check(g.Vertices.Length > 2 && g.Indices.Length % 3 == 0, "Invalid contour");
            foreach (var v in g.Vertices) Note(v);
            foreach (var i in g.Indices) Note(i);
        }
        var image = VectorUtils.BuildVectorImage(shapes, 64u);
        Check(image && image.width > 0 && image.height > 0, "Missing vector image");
        Note(image.width); Note(image.height);
        Destroy(image);
    }

    void MeshData(bool flip)
    {
        var mesh = new Mesh();
        VectorUtils.FillMesh(mesh, Shapes(flip), 8f, flip);
        var triangles = mesh.triangles;
        var colors = mesh.colors32;
        Check(mesh.vertexCount > 0 && triangles.Length > 0 && colors.Length == mesh.vertexCount, "Mesh layout");
        Note(mesh.vertexCount); Note(triangles.Length); Note(mesh.bounds.center); Note(mesh.bounds.size);
        foreach (var point in mesh.vertices) Note(point);
        foreach (var i in triangles) Note(i);
        foreach (var c in colors) { Note(c.r); Note(c.g); Note(c.b); Note(c.a); }
        Destroy(mesh);
    }

    void SpriteData(bool flip)
    {
        var alignment = flip ? VectorUtils.Alignment.Center : VectorUtils.Alignment.Custom;
        var icon = VectorUtils.BuildSprite(Shapes(!flip), 8f, alignment, new Vector2(.125f, .75f), 64, flip);
        var points = icon.vertices;
        var triangles = icon.triangles;
        var uv = icon.uv;
        Check(points.Length > 0 && triangles.Length > 0, "Sprite geometry");
        Note(icon.rect); Note(icon.pivot); Note(icon.pixelsPerUnit); Note(icon.texture != null);
        Note(icon.bounds.center); Note(icon.bounds.size);
        Note(points.Length); Note(triangles.Length); Note(uv.Length);
        foreach (var v in points) Note(v);
        foreach (var i in triangles) Note(i);
        foreach (var v in uv) Note(v);
        Destroy(icon);
    }

    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        switch (stage)
        {
            case 0: Curves(); break;
            case 1: case 2: Geometry(stage == 2); break;
            case 3: case 4: MeshData(stage == 4); break;
            case 5: case 6: SpriteData(stage == 6); break;
        }
        End();
        complete = stage == sections.Length;
    }
}
