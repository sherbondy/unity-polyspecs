using UnityEngine;

// A camera and a pool of markers as used for crowds or a map overlay.
// Each sample is an integer so the comparison is exact on both hosts.
public sealed class LookoutTrial : MonoBehaviour
{
    public int checks, count, changes;
    public bool complete;
    [System.NonSerialized] public string failure;
    public float[] samples = new float[2048];

    CullingGroup group;
    Camera viewer;
    int[] original = new int[13];
    int[] results = new int[16];

    void Check(bool ok, string topic)
    {
        checks++;
        if (!ok && failure == null) failure = topic;
    }

    void Record(int value) => samples[count++] = value;

    int Reading(int i) => (group.IsVisible(i) ? 128 : 0) + group.GetDistance(i);

    void Changed(CullingGroupEvent change)
    {
        var i = change.index;
        var previous = (change.wasVisible ? 128 : 0) + change.previousDistance;
        var next = (change.isVisible ? 128 : 0) + change.currentDistance;
        Check(previous == original[i] && previous != next, "prior state");
        Check(change.hasBecomeVisible == (change.isVisible && !change.wasVisible), "enter");
        Check(change.hasBecomeInvisible == (!change.isVisible && change.wasVisible), "exit");
        changes++;
        original[i] = next;
        Record(i);
        Record(previous);
        Record(next);
    }

    void Observe(int size)
    {
        Record(changes);
        for (int i = 0; i < size; i++)
        {
            var reading = Reading(i);
            Check(reading == original[i], "state after culling");
            Record(reading);
        }
    }

    void Survey()
    {
        viewer.Render();
        Observe(13);
    }

    void Indices(int n)
    {
        Record(n);
        for (int i = 0; i < n; i++) Record(results[i]);
    }

    void Start()
    {
        var output = new RenderTexture(64, 64, 16);
        var anchor = new GameObject("Reference point").transform;
        viewer = new GameObject("Lookout camera").AddComponent<Camera>();
        viewer.enabled = false;
        viewer.targetTexture = output;
        viewer.orthographic = true;
        viewer.orthographicSize = 4;
        viewer.aspect = 1;
        viewer.nearClipPlane = .25f;
        viewer.farClipPlane = 30;
        group = new CullingGroup();
        try
        {
            Check(group.enabled && !group.targetCamera && group.onStateChanged == null, "defaults");
            group.targetCamera = viewer;
            group.onStateChanged += Changed;
            Check(group.targetCamera == viewer && group.onStateChanged != null, "camera");
            float[] depths = { .25f, 1, 1.001f, 1.5f, 2, 2.25f, 2.5f, 3, 3.5f, 4, 8, 31, -2 };
            var points = new BoundingSphere[depths.Length];
            for (int i = 0; i < points.Length; i++)
                points[i] = new BoundingSphere(new Vector3(0, 0, depths[i]), .5f);
            group.SetBoundingSpheres(points);
            Check(group.QueryIndices(false, results, 0) == points.Length, "initial count");
            group.SetBoundingSphereCount(points.Length);
            Observe(points.Length);
            Survey();
            Check(changes == 11 && !group.IsVisible(11) && !group.IsVisible(12), "frustum");
            Survey();
            Check(changes == 11, "unchanged");
            group.SetDistanceReferencePoint(Vector3.zero);
            float[] ranges = { .5f, 1.5f, 3.5f };
            group.SetBoundingDistances(ranges);
            Observe(points.Length);
            Survey();
            Check(group.GetDistance(1) == 0 && group.GetDistance(2) == 1, "edge of sphere");
            Check(!group.IsVisible(10) && group.GetDistance(10) == 3, "last band");
            var page = new int[4];
            int n = group.QueryIndices(true, page, 3);
            Check(n == 4 && page[0] == 3 && page[3] == 6, "page");
            Check(group.QueryIndices(3, page, 0) == 0 && page[0] == 3, "empty page");
            Check(group.QueryIndices(false, 3, page, 8) == 2 && page[0] == 10 && page[1] == 11, "sparse page");
            Check(group.QueryIndices(false, page, 7) == 1 && page[0] == 10, "last entry");
            Indices(group.QueryIndices(1, results, 0));
            Indices(group.QueryIndices(3, results, 0));
            Indices(group.QueryIndices(false, 3, results, 8));
            Indices(group.QueryIndices(true, 1, results, 3));
            ranges[0] = 1.4f;
            Survey();
            Check(group.GetDistance(2) == 1, "copied thresholds");
            points[2] = new BoundingSphere(new Vector4(0, 0, 8, .75f));
            Survey();
            Check(!group.IsVisible(2) && group.GetDistance(2) == 3 && points[2].radius == .75f, "shared spheres");
            group.enabled = false;
            viewer.transform.position = Vector3.right * 10;
            Survey();
            Check(group.IsVisible(0), "disabled");
            group.enabled = true;
            Survey();
            Check(!group.IsVisible(0), "moved camera");
            Indices(group.QueryIndices(1, results, 0));
            group.SetDistanceReferencePoint(anchor);
            anchor.position = Vector3.back;
            Survey();
            Check(group.GetDistance(0) == 1, "moving reference");
            viewer.transform.position = Vector3.zero;
            group.SetBoundingDistances(new[] { 1f, 2f, float.PositiveInfinity });
            Survey();
            Check(group.IsVisible(10), "infinite band");
            group.SetBoundingSphereCount(8);
            for (int j = 8; j < points.Length; j++) original[j] = 0;
            group.SetBoundingSphereCount(points.Length);
            Survey();
            group.EraseSwapBack(0);
            original[0] = original[12];
            int left = depths.Length;
            CullingGroup.EraseSwapBack(0, depths, ref left);
            Check(left == 12 && depths[0] == -2 && points[0].position.z == -2, "parallel arrays");
            Observe(left);
            viewer.orthographic = false;
            viewer.fieldOfView = 60;
            points[1].position = new Vector3(3, 0, 1);
            points[8].position = new Vector3(-1, 0, 3);
            viewer.Render();
            Observe(left);
            Check(!group.IsVisible(1) && group.IsVisible(8), "perspective");
            group.onStateChanged -= Changed;
            Check(group.onStateChanged == null, "remove callback");
        }
        finally
        {
            group.Dispose();
            viewer.targetTexture = null;
            output.Release();
            Destroy(output);
            Destroy(viewer.gameObject);
            Destroy(anchor.gameObject);
        }
        complete = true;
    }
}
