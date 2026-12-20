using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;
using UnityEngine.ResourceManagement.ResourceLocations;

// Uses Unity's installed Addressables package. Both hosts run this class.
// Merge operations have no cross-platform ordering guarantee, so compare
// the contents as sets and check explicit location lists by index.
public sealed class ShelfTrial : MonoBehaviour
{
    public int checks, count, seen, callbacks, retired, asynchronous;
    public bool complete;
    [System.NonSerialized] public string failure;
    public float[] samples = new float[512];

    void Check(bool ok, string name)
    {
        if (!ok && failure == null) failure = name;
        checks++;
        samples[count++] = ok ? 1 : 0;
    }

    void Record(int value) => samples[count++] = value;

    int Key(string name)
    {
        if (name == "Apple" || name == "supply/Apple") return 1;
        if (name == "Berry" || name == "supply/Berry") return 2;
        if (name == "Cedar" || name == "supply/Cedar") return 4;
        return 0;
    }

    int Mask(IList<GameObject> items)
    {
        int bits = 0;
        foreach (var item in items) bits |= Key(item.name);
        return bits;
    }

    void Item(GameObject value)
    {
        callbacks++;
        seen |= Key(value.name);
    }

    void Released(AsyncOperationHandle handle) => retired++;

    async Awaitable Resolve()
    {
        var single = Addressables.LoadAssetAsync<GameObject>("supply/Berry");
        var task = single.Task;
        var berry = await task;
        Check(berry && berry.name == "Berry" && berry == single.Result, "Task result");
        Record(Key(berry.name));
        asynchronous++;
        var cached = await single;
        Check(cached == berry, "Completed awaiter");
        Addressables.Release(single);
        asynchronous++;
        var other = Addressables.LoadAssetAsync<GameObject>("supply/Cedar");
        var cedar = await other.ToAwaitable();
        Check(cedar && cedar.name == "Cedar", "Awaitable result");
        Record(Key(cedar.name));
        Addressables.Release(other);
        asynchronous++;
    }

    IEnumerator Start()
    {
        var init = Addressables.InitializeAsync(false);
        yield return init;
        Check(init.IsValid() && init.Status == AsyncOperationStatus.Succeeded, "Initialize");
        Check(init.Result != null && !string.IsNullOrEmpty(init.Result.LocatorId), "Locator");
        Addressables.Release(init);

        var query = Addressables.LoadResourceLocationsAsync("red", typeof(GameObject));
        yield return query;
        Check(query.Status == AsyncOperationStatus.Succeeded && query.Result.Count == 2, "Red locations");
        int keys = 0;
        foreach (var location in query.Result)
        {
            keys |= Key(location.PrimaryKey);
            Check(location.ResourceType == typeof(GameObject), "Type");
            Check(!string.IsNullOrEmpty(location.InternalId) && !string.IsNullOrEmpty(location.ProviderId), "Location identity");
        }
        Check(keys == 3, "Primary keys");
        Record(keys);
        var empty = Addressables.LoadResourceLocationsAsync("red", typeof(TextAsset));
        yield return empty;
        Check(empty.Status == AsyncOperationStatus.Succeeded && empty.Result.Count == 0, "Type filter");
        Record(empty.Result.Count);
        Addressables.Release(empty);

        var common = Addressables.LoadResourceLocationsAsync(new[] { "red", "blue" },
            Addressables.MergeMode.Intersection, typeof(GameObject));
        yield return common;
        Check(common.Result.Count == 1, "Intersection");
        IResourceLocation target = common.Result[0];
        Check(target.PrimaryKey == "supply/Berry", "Intersection location");
        Record(Key(target.PrimaryKey));
        var shared = Addressables.LoadAssetAsync<GameObject>(target);
        yield return shared;
        Check(shared.Result.name == "Berry", "Location load");
        Record(Key(shared.Result.name));
        var placed = Addressables.InstantiateAsync(target, new Vector3(.1f, 0, 1), Quaternion.identity);
        yield return placed;
        Check(placed.Result && placed.Result != shared.Result, "Live instance");
        Check(Vector3.Distance(placed.Result.transform.position, new Vector3(.1f, 0, 1)) < .0001f, "Instance position");
        Check(Addressables.ReleaseInstance(placed), "Release instance");
        Addressables.Release(common);

        var union = Addressables.LoadAssetsAsync<GameObject>(new object[] { "red", "blue", "supply/Berry" },
            Item, Addressables.MergeMode.Union, true);
        union.Destroyed += Released;
        yield return union;
        Check(union.Status == AsyncOperationStatus.Succeeded && union.Result.Count == 3, "Union");
        Check(Mask(union.Result) == 7 && callbacks == 3 && seen == 7, "Per-item callbacks");
        Record(Mask(union.Result));
        Record(seen);
        Record(callbacks);
        Check(union.Result.Contains(shared.Result), "Shared asset");
        var single = Addressables.LoadAssetsAsync<GameObject>("blue", false);
        yield return single;
        Check(single.Result.Count == 2 && Mask(single.Result) == 6, "Single label");
        Record(Mask(single.Result));
        Addressables.Release(single);
        var first = Addressables.LoadAssetsAsync<GameObject>(new[] { "red", "blue" }, null,
            Addressables.MergeMode.UseFirst);
        yield return first;
        Check(first.Result.Count == 2 && Mask(first.Result) == 3, "UseFirst");
        Record(Mask(first.Result));
        Addressables.Release(first);
        var subset = Addressables.LoadAssetsAsync<GameObject>(query.Result, null, true);
        yield return subset;
        Check(subset.Result.Count == 2 && Mask(subset.Result) == 3, "Location list");
        for (int i = 0; i < subset.Result.Count; i++)
            Check(Key(subset.Result[i].name) == Key(query.Result[i].PrimaryKey), "Location order");
        Addressables.Release(query);
        Addressables.Release(subset);
        Addressables.Release(union);
        yield return null;
        Check(retired == 1, "Group lifetime");
        Check(shared.IsValid() && shared.Result.name == "Berry", "Independent single lease");
        Record(retired);
        Addressables.Release(shared);

        var files = Addressables.LoadAssetsAsync<TextAsset>("routes");
        yield return files;
        Check(files.Status == AsyncOperationStatus.Succeeded && files.Result.Count == 2, "Folder entries");
        int routes = 0;
        foreach (var text in files.Result) routes += text.text.Length;
        Check(routes == 12, "Text payload");
        Record(routes);
        Addressables.Release(files);

        var size = Addressables.GetDownloadSizeAsync("blue");
        yield return size;
        Check(size.Status == AsyncOperationStatus.Succeeded && size.Result == 0, "Local size");
        Check(size.GetDownloadStatus().Percent == 1f, "Download progress");
        Record((int)size.Result);
        Addressables.Release(size);
        var downloaded = Addressables.DownloadDependenciesAsync("red");
        yield return downloaded;
        Check(downloaded.Status == AsyncOperationStatus.Succeeded, "Local dependencies");
        Addressables.Release(downloaded);

        var work = Resolve();
        while (!work.IsCompleted) yield return null;
        work.GetAwaiter().GetResult();
        Check(asynchronous == 3, "Awaiters finished");
        Record(asynchronous);
        complete = true;
    }
}
