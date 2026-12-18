using System;
using System.Collections.Generic;
using UnityEngine;

public sealed class PackedGridTrial : MonoBehaviour
{
    public MeshFilter first;
    public MeshFilter second;
    public Mesh independent;
    public uint expected, other;
    public int checks;
    public string summary;
    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("PackedGrid step " + checks);
        ++checks;
    }

    static uint Mix(uint hash, int word) => unchecked((hash ^ (uint)word) * 16777619u);
    static uint Float(uint hash, float f) => Mix(hash, BitConverter.SingleToInt32Bits(f));

    public static uint Scan(Mesh mesh)
    {
        uint code = 2166136261;
        foreach (var v in mesh.vertices) code = Float(Float(Float(code, v.x), v.y), v.z);
        foreach (var v in mesh.normals) code = Float(Float(Float(code, v.x), v.y), v.z);
        foreach (var v in mesh.tangents) code = Float(Float(Float(Float(code, v.x), v.y), v.z), v.w);
        foreach (var c in mesh.colors) code = Float(Float(Float(Float(code, c.r), c.g), c.b), c.a);
        var channels = new List<Vector4>();
        for (int k = 0; k < 8; k++)
        {
            mesh.GetUVs(k, channels);
            foreach (var t in channels) code = Float(Float(Float(Float(code, t.x), t.y), t.z), t.w);
        }
        foreach (int i in mesh.triangles) code = Mix(code, i);
        return code;
    }

    void Ray(MeshFilter target, int x, int y, float dx, float dy)
    {
        var xy = new Vector3((x + dx) / 31f - .5f, (y + dy) / 31f - .5f, -1);
        Check(Physics.Raycast(target.transform.position + xy, Vector3.forward, out var hit, 1.5f));
        Check(hit.collider == target.GetComponent<MeshCollider>());
        Check(hit.triangleIndex == (y * 31 + x) * 2 + (dx + dy > 1 ? 1 : 0));
        Check(Mathf.Abs(hit.textureCoord.x - ((x + dx) / 23f - 1)) < .00002f);
        Check(Mathf.Abs(hit.textureCoord.y - (y + dy) / 27f) < .00002f);
        Check(hit.normal.z < -.8f);
    }

    public void Evaluate()
    {
        var src = first.sharedMesh;
        Check(src == second.sharedMesh);
        Check(src != independent);
        Check(src.vertexCount == 1024 && independent.vertexCount == 1024);
        Check(src.subMeshCount == 1 && independent.subMeshCount == 2);
        Check(src.triangles.Length == 5766);
        Check(Scan(src) == expected);
        Check(Scan(independent) == other);
        Ray(first, 8, 13, .14f, .21f);
        Ray(second, 29, 3, .91f, .48f);
        var copy = first.mesh;
        Check(copy != src && copy == first.sharedMesh && src == second.sharedMesh);
        var points = copy.vertices;
        float was = points[42].y;
        points[42].y = 7;
        copy.vertices = points;
        Check(copy.vertices[42].y == 7);
        Check(src.vertices[42].y == was);
        Check(second.sharedMesh.vertices[42].y == was);
        Check(independent.vertices[42].y != 7);
        Ray(first, 10, 1, .23f, .41f);
        summary = "PackedGrid PASS";
    }
    void Start() => Evaluate();
}
