using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR;
using Unity.Collections;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ChertTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[1024];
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

    public ARPointCloudManager manager;
    public ARPointCloud template, markers;
    int tick, observed;
    void Revised(ARPointCloudUpdatedEventArgs e) => observed++;
    void Start()
    {
        var key = new TrackableId(21, 308);
        var parent = new TrackableId(12, 88);
        var pose = new Pose(new Vector3(1, 2, 3), Quaternion.identity);
        var cloud = new XRPointCloud(key, pose, TrackingState.Tracking, IntPtr.Zero, parent);
        var legacy = new XRPointCloud(key, pose, TrackingState.Tracking, IntPtr.Zero);
        Note(cloud.pose.position);
        Note((int)cloud.trackingState);
        Note(cloud.parentId == parent);
        Note(legacy.parentId == TrackableId.invalidId);
        Note(legacy == cloud);
        Note(legacy.GetHashCode() == cloud.GetHashCode());
        Check(legacy.Equals((object)cloud), "point identity");
        End();
        var empty = XRPointCloud.defaultValue;
        Note(empty.pose.rotation);
        Note(empty.trackableId == TrackableId.invalidId);
        Note(empty.nativePtr == IntPtr.Zero);
        Note(empty != cloud);
        Check(empty.trackingState == TrackingState.None, "default point cloud");
        End();
        var changes = new TrackableChanges<XRPointCloud>(1, 2, 0, Allocator.Temp);
        var add = changes.added;
        add[0] = cloud;
        var update = changes.updated;
        update[1] = legacy;
        Note(changes.isCreated);
        Note(changes.added.Length); Note(changes.updated.Length); Note(changes.removed.Length);
        Note(changes.added[0].pose.position);
        Note(changes.updated[1] == legacy);
        Check(changes.added[0].parentId == parent, "native record");
        changes.Dispose();
        End();

        var data = new XRPointCloudData {
            positions = new NativeArray<Vector3>(new[] { Vector3.right, Vector3.up }, Allocator.Persistent),
            identifiers = new NativeArray<ulong>(new[] { 0x7F00000FFul, 88ul }, Allocator.Persistent),
            confidenceValues = new NativeArray<float>(new[] { .75f, .5f }, Allocator.Persistent)
        };
        var other = data;
        var ids = data.identifiers;
        ids[1] = 128ul;
        Note(data.positions[1]);
        Note(data.confidenceValues[0]);
        Note((int)(data.identifiers[0] >> 32));
        Note((int)other.identifiers[1]);
        Note(data == other);
        Note(data.Equals((object)other));
        Note(data.ToString().Length);
        Check(other.positions.Length == 2 && data != default(XRPointCloudData), "point data");
        data.Dispose();
        Note(data.positions.IsCreated); Note(data.identifiers.IsCreated); Note(data.confidenceValues.IsCreated);
        End();

        Note(manager.pointCloudPrefab == template.gameObject);
        Note(template.positions.HasValue);
        Note(template.identifiers.HasValue);
        Note(template.confidenceValues.HasValue);
        template.updated += Revised;
        template.updated -= Revised;
        Note(observed);
        Check(!template.positions.HasValue, "no provider sample");
        End();

        var dots = template.GetComponent<ARPointCloudMeshVisualizer>();
        var render = template.GetComponent<MeshRenderer>();
        Note(dots.mesh != null);
        Note(dots.mesh.vertexCount);
        Note(render.enabled);
        Check(dots.mesh.vertexCount == 0 && !render.enabled, "empty point mesh");
        var field = markers.GetComponent<ARPointCloudParticleVisualizer>();
        var otherRender = markers.GetComponent<ParticleSystemRenderer>();
        Note(field.enabled);
        Note(otherRender.enabled);
        field.enabled = false;
        field.enabled = true;
        Note(otherRender.enabled);
        Check(field.enabled && !otherRender.enabled, "untracked markers");
        manager.pointCloudPrefab = markers.gameObject;
        Note(manager.pointCloudPrefab == markers.gameObject);
        manager.pointCloudPrefab = template.gameObject;
        Check(manager.pointCloudPrefab == template.gameObject, "template roundtrip");
        End();

        var missing = new List<ARPointCloud>();
        var fresh = new List<ARPointCloud> { template };
        var args = new ARPointCloudChangedEventArgs(fresh, missing, missing);
        var later = new ARPointCloudChangedEventArgs(fresh, missing, missing);
        Note(args.added.Count); Note(args.updated.Count); Note(args.removed.Count);
        Note(args.added[0] == template);
        Note(args == later); Note(args.GetHashCode() == later.GetHashCode());
        Check(args.Equals((object)later), "event identity");
        End();

        var ray = new Ray(Vector3.zero, Vector3.forward);
        using var filtered = manager.Raycast(ray, TrackableType.Planes, Allocator.Temp);
        Note(filtered.IsCreated);
        Note(filtered.Length);
        Check(filtered.Length == 0, "mask");
        End();
        manager.enabled = true;
    }

    void Update()
    {
        if (complete || ++tick < 12) return;
        bool valid = true;
        foreach (var cloud in manager.trackables)
        {
            if (cloud.positions.HasValue)
            {
                int n = cloud.positions.Value.Length;
                if (cloud.identifiers.HasValue && cloud.identifiers.Value.Length != n) valid = false;
                if (cloud.confidenceValues.HasValue && cloud.confidenceValues.Value.Length != n) valid = false;
            }
        }
        Check(valid, "point count");
        Note(valid);
        manager.enabled = false;
        Note(manager.enabled);
        Note(manager.pointCloudPrefab == template.gameObject);
        End();
        complete = true;
    }
}
