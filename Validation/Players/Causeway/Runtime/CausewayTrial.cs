using System;
using UnityEngine;
using UnityEngine.AI;
using Unity.AI.Navigation.LowLevel;
using Unity.Collections;
using System.Collections.Generic;
using Old = UnityEngine.Experimental.AI;

#pragma warning disable 0618, 0612

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CausewayTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[1500];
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

    void Compare(Vector3 a, Vector3 b, int agent, int mask)
    {
        var extents = Vector3.one * .5f;
        using var world = NavWorld.GetDefaultWorld();
        var p = world.MapLocation(a, extents, agent, mask);
        var q = world.MapLocation(b, extents, agent, mask);
        using var search = new NavQueryBuffer(world, Allocator.TempJob, 64);
        var modern = world.BeginFindPath(search, p, q, mask);
        int steps = 0;
        while ((modern & NavQueryStatus.InProgress) != 0 && steps++ < 64)
        {
            modern = world.ContinueFindPath(search, 1, out _);
        }
        Check((modern & NavQueryStatus.Success) != 0, "Modern search terminates");
        var done = world.EndFindPath(search, out int count);
        Check(count == 3 && (done & NavQueryStatus.PartialResult) == 0, "Surface, span and destination");
        using var nodes = new NativeArray<NavNode>(8, Allocator.Temp);
        int found = world.GetResultFromFindPath(search, nodes.Slice(1, count));
        Check(found == count, "Polygon slice length");
        Note(count);
        for (int j = 1; j <= count; j++)
        {
            Note(world.IsValid(nodes[j]));
            if (j == count) break;
            bool pair = world.GetPortalPoints(nodes[j], nodes[j + 1], out var left, out var right);
            Note(pair); Note(left); Note(right);
            bool back = world.GetPortalPoints(nodes[j + 1], nodes[j], out left, out right);
            Note(back); Note(left); Note(right);
        }

        using var legacy = new Old.NavMeshQuery(Old.NavMeshWorld.GetDefaultWorld(), Allocator.TempJob, 64);
        var start = legacy.MapLocation(a, extents, agent, mask);
        var end = legacy.MapLocation(b, extents, agent, mask);
        var operation = legacy.BeginFindPath(start, end, mask);
        steps = 0;
        while ((operation & Old.PathQueryStatus.InProgress) != 0 && steps++ < 64)
        {
            operation = legacy.UpdateFindPath(1, out _);
        }
        Check((operation & Old.PathQueryStatus.Success) != 0, "Legacy search terminates");
        var result = legacy.EndFindPath(out count);
        Check(count == 3 && (result & Old.PathQueryStatus.PartialResult) == 0, "Legacy polygon path");
        using var polygons = new NativeArray<Old.PolygonId>(8, Allocator.Temp);
        int fetched = legacy.GetPathResult(polygons.Slice(2, count));
        Check(fetched == count, "Legacy polygon slice length");
        Note(count);
        for (int j = 2; j < count + 2; j++)
        {
            Note(legacy.IsValid(polygons[j]));
            if (j == count + 1) break;
            bool pair = legacy.GetPortalPoints(polygons[j], polygons[j + 1], out var left, out var right);
            Note(pair); Note(left); Note(right);
            bool back = legacy.GetPortalPoints(polygons[j + 1], polygons[j], out left, out right);
            Note(back); Note(left); Note(right);
        }
        End();
    }

    void Start()
    {
        var settings = NavMesh.GetSettingsByIndex(0);
        settings.agentRadius = .1f;
        settings.overrideVoxelSize = true;
        settings.voxelSize = .05f;
        settings.minRegionArea = 0;
        settings.overrideTileSize = true;
        settings.tileSize = 512;
        var shapes = new List<NavMeshBuildSource>();
        var offset = new Vector3(8, 0, 8);
        var ledges = new [] {
            new Vector3(-4, 1.75f, -1.125f), new Vector3(-4, 1.75f, 1.125f), new Vector3(4, 4, 0)
        };
        foreach (var axis in ledges)
        {
            shapes.Add(new NavMeshBuildSource {
                shape = NavMeshBuildSourceShape.Box, area = 0,
                transform = Matrix4x4.Translate(offset + new Vector3(axis.x, -.1f, axis.z)),
                size = new Vector3(4, .2f, axis.y)
            });
        }
        var surface = NavMeshBuilder.BuildNavMeshData(settings, shapes,
            new Bounds(offset, new Vector3(14, 8, 6)), Vector3.zero, Quaternion.identity);
        Check(surface != null, "Built three ledges");
        var handle = NavMesh.AddNavMeshData(surface);
        var points = new[] { new Vector3(-4, 0, -1), new Vector3(-4, 0, 1), new Vector3(4, 0, 1) };
        try
        {
            foreach (int dir in new[] { 1, -1 })
            {
                var link = NavMesh.AddLink(new NavMeshLinkData {
                    startPosition = offset + Vector3.left * 3 * dir,
                    endPosition = offset + Vector3.right * 3 * dir,
                    width = 4, area = 2, agentTypeID = settings.agentTypeID,
                    costModifier = -1, bidirectional = true
                });
                Check(link.valid, "Added a bidirectional link");
                try
                {
                    for (int i = 0; i < points.Length; ++i)
                        for (int j = 0; j < points.Length; ++j)
                            if (i != j) Compare(offset + points[i], offset + points[j], settings.agentTypeID, NavMesh.AllAreas);
                }
                finally { link.Remove(); }
            }
        }
        finally
        {
            handle.Remove();
            Destroy(surface);
        }
        complete = true;
    }
}
