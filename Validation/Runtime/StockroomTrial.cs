using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;
using UnityEngine.ResourceManagement.ResourceLocations;

// Exercises run-time lookup without a supplied key list. The same four
// prefabs serve Shelf, where only a smaller set of keys is reachable.
public sealed class StockroomTrial : MonoBehaviour
{
    public int checks, count;
    public float[] samples = new float[40];
    [System.NonSerialized] public string failure;
    public bool complete;
    public string itemName = "Unused";

    void Check(bool ok, string what)
    {
        if (!ok && failure == null) failure = what;
        checks++;
        samples[count++] = ok ? 1 : 0;
    }

    void Record(int n) => samples[count++] = n;

    int Mark(string key)
    {
        if (key == "supply/Apple") return 1;
        if (key == "supply/Berry") return 2;
        if (key == "supply/Cedar") return 4;
        if (key == "supply/Unused") return 8;
        return 0;
    }

    IEnumerator Start()
    {
        var init = Addressables.InitializeAsync(false);
        yield return init;
        Check(init.Status == AsyncOperationStatus.Succeeded, "Initialize");

        string address = "supply/" + itemName;
        var names = 0;
        var matches = 0;
        IResourceLocation location = null;
        foreach (var source in Addressables.ResourceLocators)
        {
            foreach (var key in source.Keys)
                names |= Mark(key as string);
            if (source.Locate(address, typeof(GameObject), out var items))
            {
                matches += items.Count;
                location = items[0];
            }
        }
        Check(names == 15, "Four primary keys");
        Record(names);
        Check(matches == 1, "Dynamic match");
        Record(matches);
        Check(location != null && location.PrimaryKey == address && location.ResourceType == typeof(GameObject), "Selected location");
        Addressables.Release(init);

        var first = Addressables.LoadAssetAsync<GameObject>(address);
        var second = Addressables.LoadAssetAsync<GameObject>(location);
        yield return second;
        yield return first;
        Check(first.Status == AsyncOperationStatus.Succeeded && first.Result.name == itemName, "Address");
        Check(second.Result == first.Result, "Shared prefab");
        Addressables.Release(first);
        Check(second.IsValid() && second.Result.name == itemName, "Remaining reference");

        string[] keys = { "blue", address, "red", address };
        var merged = Addressables.LoadResourceLocationsAsync(keys, Addressables.MergeMode.Union, typeof(GameObject));
        yield return merged;
        Check(merged.Status == AsyncOperationStatus.Succeeded && merged.Result.Count == 4, "Dynamic list");
        Record(merged.Result.Count);
        var mask = 0;
        foreach (var item in merged.Result) mask |= Mark(item.PrimaryKey);
        Check(mask == 15, "Unique entries");
        Record(mask);
        var stock = Addressables.LoadAssetsAsync<GameObject>(merged.Result, null);
        yield return stock;
        Check(stock.Result.Count == 4 && stock.Result.Contains(second.Result), "Load all");
        Addressables.Release(merged);
        Addressables.Release(second);
        Check(stock.IsValid() && stock.Result[0] != null, "Group ownership");
        Addressables.Release(stock);

        var size = Addressables.GetDownloadSizeAsync(keys);
        yield return size;
        Check(size.Status == AsyncOperationStatus.Succeeded && size.Result == 0, "Embedded size");
        Record((int)size.Result);
        Addressables.Release(size);
        var ready = Addressables.DownloadDependenciesAsync(keys, Addressables.MergeMode.Union, false);
        yield return ready;
        Check(ready.Status == AsyncOperationStatus.Succeeded, "Local dependencies");
        Addressables.Release(ready);

        var placed = Addressables.InstantiateAsync(address, Vector3.up, Quaternion.identity);
        yield return placed;
        Check(placed.Status == AsyncOperationStatus.Succeeded && placed.Result.transform.position == Vector3.up, "Place");
        var copy = placed.Result;
        Check(Addressables.ReleaseInstance(copy), "Release by instance");
        yield return null;
        Check(!copy, "No remaining instance");
        complete = true;
    }
}
