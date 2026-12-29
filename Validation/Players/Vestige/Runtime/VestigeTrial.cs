using System;
using UnityEngine;
using System.Collections.Generic;
using EngineObject = UnityEngine.Object;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class VestigeTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[4096];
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

    GameObject owner, sibling, child;
    readonly List<EngineObject> handles = new List<EngineObject>();
    readonly Dictionary<EngineObject, int> items = new Dictionary<EngineObject, int>();
    readonly HashSet<EngineObject> seen = new HashSet<EngineObject>();
    readonly List<EntityId> keys = new List<EntityId>();
    readonly List<int> hashes = new List<int>();

    void Track(EngineObject obj)
    {
        Check(obj != null && seen.Add(obj), "Expected a new object");
        handles.Add(obj);
        items.Add(obj, handles.Count);
        hashes.Add(obj.GetHashCode());
        keys.Add(obj.GetEntityId());
    }

    void Record()
    {
        var comparer = EqualityComparer<EngineObject>.Default;
        Note(handles.Count); Note(items.Count); Note(seen.Count);
        for (int i = 0; i < handles.Count; i++)
        {
            EngineObject current = handles[i], other = handles[(i + 1) % handles.Count];
            object held = current;
            bool exists = current;
            Note(exists);
            Note(current == null); Note(null == current); Note(current != null);
            Note(current == handles[i]); Note(current == other); Note(current != other);
            Note(held == null); Note(ReferenceEquals(held, null));
            Note(current.Equals(null)); Note(held.Equals(null));
            Note(current.Equals(other)); Note(current.Equals("object"));
            Note(object.Equals(current, null)); Note(object.Equals(current, other));
            Note(comparer.Equals(current, null)); Note(comparer.Equals(current, other));
            Note(current.GetHashCode() == hashes[i]); Note(held.GetHashCode() == hashes[i]);
            Note(seen.Contains(current));
            Note(items.TryGetValue(current, out int index) ? index : 0);
            Note(Resources.EntityIdIsValid(keys[i]));
            Note(ReferenceEquals(Resources.EntityIdToObject(keys[i]), current));
        }
    }

    void Update()
    {
        if (complete) return;
        switch (stage)
        {
            case 0:
                owner = new GameObject("Parent");
                child = new GameObject("Link");
                child.transform.SetParent(owner.transform, false);
                sibling = new GameObject("Unrelated");
                Track(owner); Track(owner.transform); Track(child); Track(child.transform);
                Track(child.AddComponent<BoxCollider>());
                Track(child.AddComponent<SphereCollider>());
                Track(sibling); Track(sibling.transform);
                break;
            case 1:
                child.SetActive(false);
                DestroyImmediate(handles[4]);
                break;
            case 2:
                child.SetActive(true);
                Destroy(handles[5]);
                break;
            case 3:
                Check(handles[4] == null && handles[5] == null, "Collider survived deletion");
                Check(handles[4] != handles[5], "Two destroyed components compare equal");
                break;
            case 4:
                Destroy(owner);
                break;
            case 5:
                Check(!owner && !child && sibling, "Unexpected hierarchy lifetime");
                DestroyImmediate(sibling);
                break;
            case 6:
                var replacement = new GameObject("Parent");
                Track(replacement);
                Track(replacement.transform);
                for (int j = 0; j < 8; j += 2)
                {
                    Note(items.Remove(handles[j]));
                    Note(seen.Remove(handles[j]));
                }
                break;
            case 7:
                DestroyImmediate(handles[8]);
                for (int k = 0; k < handles.Count; ++k)
                    for (int l = 0; l < handles.Count; ++l)
                        Note(handles[k] == handles[l]);
                break;
        }
        Record(); End();
        complete = stage == sections.Length;
    }
}
