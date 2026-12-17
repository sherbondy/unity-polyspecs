using System;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class VertexStreamTrial : MonoBehaviour
{
    public MeshRenderer painted, plain, dynamicPanel;
    public MeshFilter baseFilter, output;
    public ComputeShader shader;
    public int phase, checks, passes;
    Mesh paint, built, overlay;
    int applied = -1;

    struct Row
    {
        public Vector3 position;
        public Color32 color;
        public Row(float x, float y)
        {
            position = new Vector3(x, y, 0);
            color = new Color32(0, 255, 255, 255);
        }
    }

    void Require(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Vertex buffer check " + checks);
        checks++;
    }

    public void Initialize()
    {
        paint = painted.additionalVertexStreams;
        Require(paint && paint.vertexCount == 4 && paint.vertices.Length == 0);
        Require(paint.GetVertexBufferStride(0) == 4 && !paint.HasVertexAttribute(VertexAttribute.Position));
        Require(paint.GetVertexAttributeFormat(VertexAttribute.Color) == VertexAttributeFormat.UNorm8);
        Require(paint.colors32[3].g == 255 && baseFilter.sharedMesh.colors32[3].g == 0);
        Require(!plain.additionalVertexStreams && plain.GetComponent<MeshFilter>().sharedMesh == baseFilter.sharedMesh);

        built = new Mesh { name = "Painted card" };
        built.vertexBufferTarget |= GraphicsBuffer.Target.Raw;
        built.indexBufferTarget |= GraphicsBuffer.Target.Raw;
        var position = new VertexAttributeDescriptor(VertexAttribute.Position);
        var color = new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4);
        var uv = new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 2, 1);
        using (var layout = new NativeArray<VertexAttributeDescriptor>(new[] { position, color, uv }, Allocator.Temp))
            built.SetVertexBufferParams(4, layout);
        var rows = new List<Row> {
            new Row(-.22f, -.3f), new Row(-.22f, .3f), new Row(.22f, .3f), new Row(.22f, -.3f)
        };
        built.SetVertexBufferData(rows, 0, 0, 4);
        using (var uvs = new NativeArray<Vector2>(new[] { Vector2.zero, Vector2.up, Vector2.one, Vector2.right }, Allocator.Temp))
            built.SetVertexBufferData(uvs, 0, 0, 4, 1);
        built.SetIndexBufferParams(9, IndexFormat.UInt16);
        var indices = new ushort[] { 3, 3, 3, 0, 1, 2, 0, 2, 3 };
        built.SetIndexBufferData(indices, 0, 0, 9);
        var range = new SubMeshDescriptor(3, 6);
        built.SetSubMesh(0, range);
        built.RecalculateBounds();
        output.sharedMesh = built;
        Require(built.vertexCount == 4 && built.vertexBufferCount == 2 && built.vertexAttributeCount == 3);
        Require(built.GetVertexBufferStride(0) == 16 && built.GetVertexBufferStride(1) == 8);
        Require(built.GetVertexAttributeOffset(VertexAttribute.Color) == 12 && built.GetVertexAttributeStream(VertexAttribute.TexCoord0) == 1);
        Require(built.GetVertexAttributeDimension(VertexAttribute.Color) == 4 && built.GetVertexAttributeOffset(VertexAttribute.TexCoord0) == 0);
        Require(built.GetVertexAttribute(1).Equals(color) && built.GetVertexAttributes()[0].Equals(position));
        var attrs = new List<VertexAttributeDescriptor>();
        var arr = new VertexAttributeDescriptor[3];
        Require(built.GetVertexAttributes(attrs) == 3 && attrs[2].Equals(uv));
        Require(built.GetVertexAttributes(arr) == 3 && arr[1].format == VertexAttributeFormat.UNorm8);
        Require(built.GetIndexStart(0) == 3 && built.GetIndexCount(0) == 6 && built.triangles[5] == 3);
        var actual = built.GetSubMesh(0);
        Require(actual.firstVertex == 0 && actual.vertexCount == 4 && Mathf.Abs(actual.bounds.size.x - .44f) < .001f);
        Require(built.uv[2].x == 1 && built.colors32[2].b == 255 && built.vertices[0].y < -.29f);
        var clone = Instantiate(painted);
        Require(clone.additionalVertexStreams == paint && clone.GetComponent<MeshFilter>().sharedMesh == baseFilter.sharedMesh);
        clone.additionalVertexStreams = null;
        Require(painted.additionalVertexStreams == paint && !clone.additionalVertexStreams);
        clone.enabled = false;
        DestroyImmediate(clone.gameObject);
        overlay = Instantiate(paint);
        Require(overlay != paint && overlay.vertexCount == 4 && overlay.vertices.Length == 0);
    }

    public void Apply(int i)
    {
        if (i == 1)
        {
            var yellow = new Color32(255, 255, 0, 255);
            var colors = new[] { yellow, yellow, yellow };
            overlay.SetVertexBufferData(colors, 1, 0, 2);
            overlay.SetVertexBufferData(colors, 0, 2, 2);
            painted.additionalVertexStreams = dynamicPanel.additionalVertexStreams = overlay;
            Require(overlay.colors32[2].r == 255 && paint.colors32[2].r == 0);
            Require(dynamicPanel.additionalVertexStreams == overlay && output.sharedMesh == built);
        }
        if (i == 2)
        {
            var magenta = new Color32(255, 0, 255, 255);
            overlay.colors32 = new[] { magenta, magenta, magenta, magenta };
            plain.additionalVertexStreams = paint;
            Require(overlay.GetVertexBufferStride(0) == 4 && !overlay.HasVertexAttribute(VertexAttribute.Position));
            Require(output.sharedMesh.colors32[0].r == 0 && baseFilter.sharedMesh.colors32[0].r == 255);
        }
        if (i == 3)
        {
            painted.additionalVertexStreams = plain.additionalVertexStreams = dynamicPanel.additionalVertexStreams = null;
            var whole = new SubMeshDescriptor(3, 6, MeshTopology.Triangles);
            built.SetSubMeshes(new[] { whole });
            Require(built.GetSubMesh(0).indexStart == 3 && !plain.additionalVertexStreams);
            Require(!dynamicPanel.additionalVertexStreams && !painted.additionalVertexStreams);
            Require((built.vertexBufferTarget & GraphicsBuffer.Target.Raw) != 0 &&
                (built.indexBufferTarget & GraphicsBuffer.Target.Raw) != 0);
            built.UploadMeshData(false);
            using var vertex = built.GetVertexBuffer(0);
            using var index = built.GetIndexBuffer();
            Require(vertex.IsValid() && vertex.stride == 16 && vertex.count == 4 &&
                (vertex.target & GraphicsBuffer.Target.Vertex) != 0);
            Require(index.IsValid() && index.stride == 2 && index.count == 10 &&
                (index.target & GraphicsBuffer.Target.Index) != 0);
            var indices = new ushort[9];
            index.GetData(indices);
            Require(indices[0] == 3 && indices[4] == 1 && indices[8] == 3);
            int kernel = shader.FindKernel("Repaint");
            shader.SetBuffer(kernel, "_Card", vertex);
            shader.Dispatch(kernel, 1, 1, 1);
            uint[] result = new uint[16];
            using (var second = built.GetVertexBuffer(0))
            {
                Require(second.bufferHandle.Equals(vertex.bufferHandle));
                second.GetData(result);
            }
            Require(vertex.IsValid() && result[3] == 0xffffffffu && result[15] == 0xffffffffu);
            Require(built.colors32[0].r == 0 && built.colors32[3].r == 0);
        }
    }

    void Start() { Initialize(); }
    void Update()
    {
        if (phase != applied) Apply(applied = phase);
        passes++;
    }

    public void Restore()
    {
        painted.additionalVertexStreams = paint;
        plain.additionalVertexStreams = dynamicPanel.additionalVertexStreams = null;
        output.sharedMesh = null;
        if (overlay) DestroyImmediate(overlay);
        if (built) DestroyImmediate(built);
        checks = passes = phase = 0;
    }
}
