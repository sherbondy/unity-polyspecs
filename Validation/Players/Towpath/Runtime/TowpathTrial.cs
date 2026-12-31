using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TowpathTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
    public float[] samples = new float[6000];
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

    public NavMeshAgent courier;
    Mesh bank;
    NavMeshData surface;
    NavMeshDataInstance floor;
    NavMeshLinkInstance ferry;
    NavMeshLinkData crossing;
    NavMeshPath route;
    readonly Vector3[] corners = new Vector3[12];
    readonly Vector3 west = new Vector3(-9, 0, 0);
    readonly Vector3 east = new Vector3(9, 0, 0);

    void Start()
    {
        route = new NavMeshPath();
        var setup = NavMesh.GetSettingsByIndex(0);
        setup.agentTypeID = courier.agentTypeID;
        setup.overrideVoxelSize = true;
        setup.voxelSize = .125f;
        setup.overrideTileSize = true;
        setup.tileSize = 64;
        setup.minRegionArea = 0;
        var empty = new NavMeshData();
        Note(empty.sourceBounds.center);
        Note(empty.sourceBounds.size);
        Destroy(empty);

        bank = new Mesh { name = "Landing" };
        bank.vertices = new[] { new Vector3(-1,0,-1), new Vector3(-1,0,1), new Vector3(1,0,1), new Vector3(1,0,-1) };
        bank.triangles = new[] { 0,1,2, 0,2,3 };
        bank.RecalculateBounds();
        var geometry = new List<NavMeshBuildSource>();
        for (int i = 0; i != 2; i++)
        {
            var pad = new NavMeshBuildSource
            {
                shape = NavMeshBuildSourceShape.Mesh, sourceObject = bank, area = 0,
                transform = Matrix4x4.TRS(new Vector3(i == 0 ? -7 : 7, 0, 0), Quaternion.identity, new Vector3(5,1,4))
            };
            Check(pad.sourceObject == bank, "Lost bank mesh");
            geometry.Add(pad);
        }
        surface = new NavMeshData(setup.agentTypeID);
        bool built = NavMeshBuilder.UpdateNavMeshData(surface, setup, geometry,
            new Bounds(new Vector3(0,1,0), new Vector3(26,6,10)));
        Check(built, "Failed to build landing surfaces");
        Note(surface.sourceBounds.center);
        Note(surface.sourceBounds.size);
        floor = NavMesh.AddNavMeshData(surface);
        floor.owner = this;
        Check(floor.valid && floor.owner == this, "Missing crossing");
        courier.transform.position = west;
        courier.enabled = true;
        courier.autoRepath = false;
        Check(courier.Warp(west), "No west landing");
        crossing = new NavMeshLinkData
        {
            area = NavMesh.GetAreaFromName("Jump"), agentTypeID = setup.agentTypeID, costModifier = 1.25f,
            startPosition = new Vector3(-4,0,0), endPosition = new Vector3(4,0,0), bidirectional = false
        };
        Note(crossing.area);
        Check(crossing.area > 0, "Jump area missing");
        End();
    }

    void Deliver(Vector3 target, bool reachable)
    {
        bool ok = courier.CalculatePath(target, route);
        var count = route.GetCornersNonAlloc(corners);
        Note(courier.isOnNavMesh);
        Note(courier.isStopped);
        Note(ok);
        Note((int)route.status);
        Note(count);
        for (int i = 0; i < count; i++) Note(corners[i]);
        Check(ok && (route.status == NavMeshPathStatus.PathComplete) == reachable, "Unexpected route at stop " + stage);
        Check(count > 0 && count == route.corners.Length, "Incomplete path buffer");
        route.ClearCorners();
    }

#pragma warning disable CS0618 // Compare the instance and static APIs used by different Unity packages.
    void Update()
    {
        if (complete) return;
        var target = east;
        var reachable = true;
        switch (stage)
        {
            case 1:
                reachable = false;
                break;
            case 2:
                ferry = NavMesh.AddLink(crossing);
                ferry.owner = this;
                Check(ferry.valid && NavMesh.GetLinkOwner(ferry) == this, "Ferry registration");
                break;
            case 3:
                courier.Stop();
                Check(courier.isStopped, "Ignored stop");
                break;
            case 4:
                courier.Resume();
                Check(!courier.isStopped, "Ignored resume");
                break;
            case 5:
                NavMesh.SetLinkActive(ferry, false);
                reachable = false;
                break;
            case 6:
                NavMesh.SetLinkActive(ferry, true);
                courier.areaMask = 1;
                reachable = false;
                break;
            case 7:
                courier.areaMask = NavMesh.AllAreas;
                break;
            case 8:
                Check(courier.Warp(east), "East crossing");
                target = west;
                reachable = false;
                break;
            case 9:
                ferry.Remove();
                Check(!ferry.valid && !NavMesh.IsLinkValid(ferry), "First ferry removal");
                crossing.bidirectional = true;
                ferry = NavMesh.AddLink(crossing);
                NavMesh.SetLinkOwner(ferry, courier);
                Check(ferry.valid && ferry.owner == courier, "Return ferry");
                target = west;
                break;
            case 10:
                courier.Stop(true);
                Check(courier.isStopped, "Ignored immediate stop");
                target = west;
                break;
            case 11:
                courier.Resume();
                courier.SetAreaCost(crossing.area, 3.25f);
                Note(courier.GetAreaCost(crossing.area));
                target = west;
                break;
            case 12:
                NavMesh.RemoveLink(ferry);
                Check(!ferry.valid, "Return ferry removal");
                target = west;
                reachable = false;
                break;
            case 13:
                Check(courier.Warp(west), "West crossing");
                ferry = NavMesh.AddLink(crossing);
                break;
            case 14:
                courier.isStopped = true;
                target = west + Vector3.forward;
                break;
            case 15:
                courier.isStopped = false;
                ferry.Remove();
                reachable = false;
                break;
        }
        Deliver(target, reachable);
        End();
        if (stage == sections.Length)
        {
            courier.enabled = false;
            floor.Remove();
            Check(!floor.valid, "Landing cleanup");
            Destroy(surface);
            Destroy(bank);
            complete = true;
        }
    }
#pragma warning restore CS0618
}
