using System;
using UnityEngine;
public sealed class MeshSprayTrial : MonoBehaviour
{
    public int checks;
    public string summary;
    void Check(bool v)
    {
        if (!v)
            throw new InvalidOperationException("Surface check " + checks);
        checks++;
    }
    void Start()
    {
        var ps = gameObject.AddComponent<ParticleSystem>();
        ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        ps.useAutoRandomSeed = false;
        ps.randomSeed = 27;
        var main = ps.main;
        main.startSpeed = 1;
        main.startSize = .05f;
        main.startLifetime = 4;
        main.maxParticles = 128;
        main.startColor = new Color(.5f, .5f, .5f, .9f);
        var e = ps.emission;
        e.enabled = false;
        var shape = ps.shape;
        var mesh = new Mesh();
        var points = new[] { Vector3.zero, Vector3.right * 3, Vector3.up * 2, Vector3.left };
        var normals = new[] { Vector3.forward, Vector3.up, Vector3.right, Vector3.back };
        mesh.vertices = points;
        mesh.triangles = new[] { 0, 1, 2, 2, 3, 0 };
        mesh.colors = new[] { Color.red, Color.green, Color.blue, Color.white };
        mesh.uv = new[] { Vector2.zero, Vector2.right, Vector2.up, Vector2.one };
        mesh.normals = normals;
        shape.enabled = true;
        shape.shapeType = ParticleSystemShapeType.Mesh;
        shape.mesh = mesh;
        shape.meshShapeType = ParticleSystemMeshShapeType.Vertex;
        shape.meshSpawnMode = ParticleSystemShapeMultiModeValue.Loop;
        shape.useMeshColors = true;
        shape.normalOffset = .25f;
        Check(shape.mesh == mesh && shape.useMeshColors && shape.meshShapeType == ParticleSystemMeshShapeType.Vertex);
        ps.Clear();
        ps.Emit(4);
        points[0] = new Vector3(2, 3, 4);
        mesh.vertices = points;
        ps.Emit(2);
        var data = new ParticleSystem.Particle[128];
        Check(ps.GetParticles(data) == 6);
        for (int i = 0; i < 6; i++)
        {
            var dir = normals[i % 4];
            Check(Vector3.Distance(data[i].velocity, dir) < .001f);
            Check(Vector3.Distance(data[i].position, (i == 0 ? Vector3.zero : points[i % 4]) + dir * .25f) < .001f);
            Check(data[i].startColor.a >= 228 && data[i].startColor.a <= 231);
        }
        Check(data[0].startColor.g == 0 && data[0].startColor.r >= 126 && data[2].startColor.b >= 126);
        points[0] = Vector3.zero;
        mesh.vertices = points;
        shape.meshSpawnMode = ParticleSystemShapeMultiModeValue.Random;
        shape.meshShapeType = ParticleSystemMeshShapeType.Triangle;
        shape.normalOffset = 0;
        shape.useMeshColors = false;
        ps.Clear();
        ps.Emit(90);
        Check(ps.GetParticles(data) == 90);
        int left = 0, right = 0;
        for (int i = 0; i < 90; i++)
        {
            var p = data[i].position;
            Check(Mathf.Abs(p.z) < .002f && p.y >= -.001f && p.y <= 2.002f &&
                  p.x >= p.y * .5f - 1.002f && p.x <= 3.002f - p.y * 1.5f);
            if (p.x < 0)
                left++;
            else
                right++;
        }
        Check(left > 0 && right > 0);
        summary = "Ready";
    }
}
