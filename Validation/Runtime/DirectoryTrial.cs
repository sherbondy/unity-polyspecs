using System;
using System.Collections.Generic;
using UnityEngine;
using Unity.Collections;
using Object = UnityEngine.Object;

public sealed class DirectoryTrial : MonoBehaviour
{
    public int checks, completions;
    public string summary;
    AsyncOperation release;
    void Check(bool condition)
    {
        if (!condition)
            throw new InvalidOperationException("Directory check " + checks);
        checks++;
    }
    void Start()
    {
        var go = new GameObject("Entry");
        var id = go.GetInstanceID();
        var entity = go.GetEntityId();
        var dead = go.transform.GetInstanceID();
        Check(entity.IsValid() && !EntityId.None.IsValid() && (int)entity == id && id != dead);
        Check(entity == go.GetEntityId() && !entity.Equals(EntityId.None));
        Check(Resources.EntityIdToObject(entity) == go && Resources.EntityIdIsValid(entity));
        Check(Resources.InstanceIDToObject(dead) == go.transform && Resources.InstanceIDIsValid(dead));
        Check(Resources.InstanceIDToObject(0) == null && !Resources.InstanceIDIsValid(0));
        go.SetActive(false);
        Check(Array.IndexOf(Resources.FindObjectsOfTypeAll<GameObject>(), go) >= 0);
        Check(Array.IndexOf(Resources.FindObjectsOfTypeAll(typeof(Transform)), go.transform) >= 0);
        var raw = new int[] { 0, id, dead, 0 };
        var flags = new bool[6];
        Resources.InstanceIDsToValidArray(new ReadOnlySpan<int>(raw), new Span<bool>(flags, 1, 4));
        Check(!flags[1] && flags[2] && flags[3] && !flags[4]);
        var keys = new[] { EntityId.None, entity };
        Resources.EntityIdsToValidArray(new ReadOnlySpan<EntityId>(keys), new Span<bool>(flags, 2, 2));
        Check(!flags[2] && flags[3]);
        var output = new List<Object> { gameObject };
        var native = new NativeArray<int>(raw, Allocator.Temp);
        var valid = new NativeArray<bool>(raw.Length, Allocator.Temp);
        var ids = new NativeArray<EntityId>(keys, Allocator.Temp);
        var marked = new NativeArray<bool>(keys.Length, Allocator.Temp);
        try
        {
            Resources.InstanceIDToObjectList(native, output);
            Check(output.Count == 4 && output[0] == null && output[1] == go && output[2] == go.transform && !output[3]);
            Resources.InstanceIDsToValidArray(native, valid);
            Check(!valid[0] && valid[1] && valid[2] && !valid[3]);
            Resources.EntityIdsToValidArray(ids, marked);
            Check(!marked[0] && marked[1]);
        }
        finally
        {
            marked.Dispose();
            ids.Dispose();
            valid.Dispose();
            native.Dispose();
        }
        DestroyImmediate(go);
        Check(!Resources.InstanceIDIsValid(dead) && !Resources.EntityIdIsValid(entity));
        Check(Resources.InstanceIDToObject(id) == null && Resources.EntityIdToObject(entity) == null);
        var t = Resources.Load<TextAsset>("BridgeCode");
        Check(t && t.text.StartsWith("ready"));
        var tid = t.GetInstanceID();
        Resources.UnloadAsset(t);
        Check(!t && !Resources.InstanceIDIsValid(tid));
        var after = Resources.Load<TextAsset>("BridgeCode");
        Check(after && after.GetInstanceID() != tid && after.text.StartsWith("ready"));
        release = new AsyncOperation();
        release = Resources.UnloadUnusedAssets();
        Check(release != null);
        release.completed += Completed;
    }
    void Completed(AsyncOperation op)
    {
        Check(op == release && op.isDone && op.progress == 1);
        ++completions;
    }
    void Update()
    {
        if (release == null || !release.isDone || completions == 0 || summary != null)
            return;
        Check(completions == 1 && Resources.Load<TextAsset>("BridgeCode").text.StartsWith("ready"));
        summary = "Ready";
    }
}
