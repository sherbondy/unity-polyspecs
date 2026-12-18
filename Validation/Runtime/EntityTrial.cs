using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.Collections;
using Object = UnityEngine.Object;

public sealed class EntityTrial : MonoBehaviour
{
    public int checks;
    public string summary;
    public int objectHash, keyHash, alternateHash;
    public string written, hexadecimal, formatted;

    void Check(bool condition)
    {
        if (!condition)
            throw new InvalidOperationException("Entity check " + checks);
        checks++;
    }

    void Start()
    {
        var go = new GameObject("Entry");
        var id = go.GetEntityId();
        var transformId = go.transform.GetEntityId();
        var raw = EntityId.ToULong(id);
        objectHash = go.GetHashCode();
        keyHash = id.GetHashCode();
        Check(objectHash == keyHash && ((object)go).GetHashCode() == keyHash);
        Check(go.transform.GetHashCode() == transformId.GetHashCode());
        Check(((object)id).GetHashCode() == keyHash && ((object)id).Equals(id));
        Check(id.IsValid() && !EntityId.None.IsValid() && id != transformId);
        Check(raw != 0 && EntityId.FromULong(raw) == id && id == go.GetEntityId());
        Check(Resources.EntityIdToObject(id) == go && Resources.EntityIdIsValid(id));
        Check(Resources.EntityIdToObject(transformId) == go.transform && Resources.EntityIdIsValid(transformId));
        Check(Resources.EntityIdToObject(EntityId.None) == null && !Resources.EntityIdIsValid(EntityId.None));
        const ulong bits = 0xFEDCBA9876543210UL;
        var high = EntityId.FromULong(bits);
#pragma warning disable CS0618 // Exercise the legacy accessor alongside ToULong.
        Check(high.GetRawData() == bits && id.GetRawData() == raw);
#pragma warning restore CS0618
        var low = EntityId.FromULong(bits & 0xFFFFFFFFUL);
        var stale = EntityId.FromULong(raw ^ (1UL << 60));
        Check(EntityId.ToULong(high) == bits && high.IsValid());
        Check(high != low && high > low && low <= high && high >= low && low < high);
        Check(high.CompareTo(low) > 0 && low.CompareTo(high) < 0 && low.CompareTo(low) == 0);
        Check(!high.Equals(low) && high.Equals((object)high) && !high.Equals(null));
        Check(stale != id && stale.IsValid() && !Resources.EntityIdIsValid(stale) && !Resources.EntityIdToObject(stale));
        var map = new Dictionary<EntityId,int>();
        map.Add(high, 4);
        map.Add(low, 5);
        map.Add(id, 6);
        Check(map[EntityId.FromULong(bits)] == 4 && map[low] == 5 && map[go.GetEntityId()] == 6);
        alternateHash = high.GetHashCode();
        written = high.ToString();
        hexadecimal = high.ToString("X8");
        formatted = high.ToString("X8", null);
        Check(alternateHash == 1429507002 && ((object)high).GetHashCode() == alternateHash);
        Check(written == "1985229328:-19088744" && hexadecimal == "76543210:-19088744" && formatted == "76543210:FEDCBA98");
        var next = EntityId.FromULong(bits + 1);
        var max = EntityId.FromULong(ulong.MaxValue);
        var sign = EntityId.FromULong(1UL << 63);
        Check(next != high && next.GetHashCode() != alternateHash && EntityId.ToULong(next) == bits + 1);
        Check(sign > low && sign < high && max > high && EntityId.ToULong(max) == ulong.MaxValue);
        var sorted = new[] { high, low, next, max, sign, EntityId.None };
        Array.Sort(sorted);
        Check(sorted[0] == EntityId.None && sorted[1] == low && sorted[2] == sign &&
              sorted[3] == high && sorted[4] == next && sorted[5] == max);
        var boxed = new Dictionary<object, int>();
        boxed.Add(high, 4);
        boxed.Add(low, 5);
        boxed.Add(next, 7);
        Check(boxed.Count == 3 && boxed[EntityId.FromULong(bits + 1)] == 7);
        Check(boxed[EntityId.FromULong(bits)] == 4 && boxed[low] == 5);
        go.SetActive(false);
        var keys = new[] {EntityId.None, id, transformId, stale, id};
        var flags = new bool[keys.Length + 2];
        Resources.EntityIdsToValidArray(new ReadOnlySpan<EntityId>(keys), new Span<bool>(flags, 1, keys.Length));
        Check(!flags[0] && !flags[1] && flags[2] && flags[3] && !flags[4] && flags[5] && !flags[6]);
        var output = new List<Object> { gameObject };
        var ids = new NativeArray<EntityId>(keys, Allocator.Temp);
        var marked = new NativeArray<bool>(keys.Length, Allocator.Temp);
        try
        {
            Resources.EntityIdsToObjectList(ids, output);
            Check(output.Count == 5 && !output[0] && output[1] == go && output[2] == go.transform && !output[3] && output[4] == go);
            Resources.EntityIdsToValidArray(ids, marked);
            Check(!marked[0] && marked[1] && marked[2] && !marked[3] && marked[4]);
            Object.DestroyImmediate(go);
            Check(id.IsValid() && !Resources.EntityIdIsValid(id) && !Resources.EntityIdIsValid(transformId));
            Check(Resources.EntityIdToObject(id) == null && Resources.EntityIdToObject(transformId) == null);
            Resources.EntityIdsToObjectList(ids, output);
            Check(output.Count == 5 && !output[1] && !output[2] && !output[4]);
        }
        finally
        {
            marked.Dispose();
            ids.Dispose();
        }
        var mesh = new Mesh();
        var text = new TextAsset("data");
        var meshId = mesh.GetEntityId();
        var textId = text.GetEntityId();
        Check(meshId != textId && Resources.EntityIdToObject(meshId) == mesh && Resources.EntityIdToObject(textId) == text);
        Check(mesh.GetHashCode() == meshId.GetHashCode());
        Check(text.GetHashCode() == textId.GetHashCode());
        Object.DestroyImmediate(mesh);
        Object.DestroyImmediate(text);
        Check(!Resources.EntityIdIsValid(meshId) && !Resources.EntityIdIsValid(textId));
        Check(!go && go.GetEntityId() == id && go.GetHashCode() == keyHash);
        var replacement = new GameObject("Entry");
        Check(replacement.GetEntityId() != id && !Resources.EntityIdIsValid(id));
        Object.DestroyImmediate(replacement);
        summary = "Ready";
    }
}
