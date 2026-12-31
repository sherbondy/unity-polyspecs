using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR;
using Unity.XR.CoreUtils.Collections;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using UnityEngine.XR.Management;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TuffTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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

    public ARMeshManager manager;
    public MeshFilter template;
    int tick, observed;
    MeshFilter seen;
    TrackableId seenId;
    void Inspect(ARMeshInfosChangedEventArgs args)
    {
        if (args.added.Count != 0)
        {
            seen = args.added[0].meshFilter;
            seenId = args.added[0].id;
        }
        observed++;
    }

    void Options()
    {
        Note(manager.normals); Note(manager.tangents); Note(manager.colors);
        Note(manager.textureCoordinates); Note(manager.density); Note(manager.concurrentQueueSize);
        Note(manager.submeshClassificationEnabled);
    }

    void Start()
    {
        Check(manager != null && manager.meshPrefab == template, "filter reference");
        Note(manager.enabled);
        Options();
        Note(manager.meshes.Count);
        Check(manager.meshes.Count == 0 && !manager.enabled, "empty scene");
        End();
        int n = 0;
        foreach (float f in new[] { -1f, 0f, .875f, 1f, 1.125f })
        {
            try { manager.density = f; }
            catch (ArgumentOutOfRangeException) { n++; }
            Note(manager.density);
            Note(n);
        }
        Check(n == 2 && manager.density == 1, "density bounds");
        End();
        manager.density = .75f;
        manager.textureCoordinates = true;
        manager.tangents = true;
        manager.normals = false;
        manager.colors = true;
        manager.submeshClassificationEnabled = true;
        manager.concurrentQueueSize = 9;
        Options();
        manager.normals = true;
        manager.submeshClassificationEnabled = false;
        manager.concurrentQueueSize = 2;
        End();

        var added = new List<MeshUpdateInfo>();
        var first = new TrackableId(4482ul, 1982ul);
        added.Add(new MeshUpdateInfo(first, template));
        var empty = new ReadOnlyList<MeshUpdateInfo>(new List<MeshUpdateInfo>());
        var batch = new ARMeshInfosChangedEventArgs(new ReadOnlyList<MeshUpdateInfo>(added), empty, empty);
        manager.meshInfosChanged.AddListener(Inspect);
        manager.meshInfosChanged.Invoke(batch);
        manager.meshInfosChanged.RemoveListener(Inspect);
        manager.meshInfosChanged.Invoke(batch);
        Note(observed);
        Note(seen == template);
        Note((int)seenId.subId1); Note((int)seenId.subId2);
        Note(batch.updated.Count); Note(batch.removed.Count);
        Check(observed == 1 && seenId == first && seen == template, "mesh listener");
        End();

        var list = new List<MeshFilter> { template };
        var removed = new List<MeshFilter>();
        var prior = new ARMeshesChangedEventArgs(list, removed, removed);
        var other = new ARMeshesChangedEventArgs(list, removed, removed);
        Note(prior.added.Count);
        Note(prior.added[0] == template);
        Note(prior != other); Note(prior.GetHashCode() == other.GetHashCode());
        Check(prior.Equals((object)other) && prior == other, "legacy lists");
        End();

        var providers = new List<XRMeshSubsystem>();
        SubsystemManager.GetSubsystems(providers);
        var loader = XRGeneralSettings.Instance?.Manager?.activeLoader;
        var active = loader?.GetLoadedSubsystem<XRMeshSubsystem>();
        // Hardware capability varies. The subsystem manager, platform loader
        // and AR Foundation must agree even on a host without reconstruction.
        Check(providers.Count == 0 ? active == null : providers.Contains(active), "provider discovery");
        Note(providers.Count == 0 || active != null);
        manager.enabled = true;
        Check(manager.subsystem == active, "loader handoff");
        Note(manager.subsystem == active);
        End();
    }

    void Update()
    {
        if (complete || ++tick < 18) return;
        bool readable = true;
        foreach (var filter in manager.meshes)
        {
            if (filter.gameObject.activeSelf && (filter.sharedMesh == null || filter.sharedMesh.vertexCount == 0))
                readable = false;
        }
        Note(readable);
        Check(readable, "active meshes readable");
        manager.enabled = false;
        Note(manager.enabled);
        Check(manager.subsystem == null || !manager.subsystem.running, "provider stopped");
        End();
        manager.DestroyAllMeshes();
        Note(manager.meshes.Count);
        Check(manager.meshes.Count == 0, "destroy all");
        Note(manager.meshPrefab == template);
        End();
        complete = true;
    }
}
