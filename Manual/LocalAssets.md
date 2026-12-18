# Load local assets

Use a direct Inspector reference for an object you always need. Use Resources for a small data file or Addressables for a prefab that you create and release during play. PolySpecs includes reachable assets in the signed Lens, so these paths work offline.

## Save a setting

Use [PlayerPrefs](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/PlayerPrefs.html) for small values. Read each key with its original type. For example, `GetInt("score", 0)` returns zero when the key is missing or holds a string. Integer, float and string setters write to Lens storage immediately. `Save()` is safe to call at a checkpoint. Catch `PlayerPrefsException` if the host rejects a write.

Use `DeleteKey` to clear one value. `DeleteAll` resets game preferences without removing private files or the saved [anchor index](Tabletop.md#save-and-reload-a-location). To forget a physical location, erase the anchor before clearing your game's reference to it. Keep secrets out of preferences.

## Spawn a labeled crate

This example loads a destination from a file, gives a crate that name and releases the instance after three seconds. It uses [Unity Addressables 2.7](https://docs.unity3d.com/Packages/com.unity.addressables@2.7/manual/index.html). You can skip that package in projects that only use Resources.

1. Install `com.unity.addressables` in Unity Package Manager. The test project uses 2.7.6. Open **Window / Asset Management / Addressables / Groups** and create settings if prompted.
2. Save a small cube as a prefab. Add the prefab to the default local group with the address `supply/crate`. Remove the original cube from the scene.
3. Create `Assets/Resources/Quay/North.txt` with a short name such as `North pier`. The load path omits the Resources directory and extension.
4. Create an empty object in view of the camera and attach `CrateDelivery.cs`. In Play Mode check the name in the Hierarchy. The crate should appear once and disappear after three seconds.

```csharp
using System.Collections;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;

public sealed class CrateDelivery : MonoBehaviour
{
    AsyncOperationHandle<GameObject> delivery;

    IEnumerator Start()
    {
        var entry = Resources.LoadAsync<TextAsset>("Quay/North");
        yield return entry;
        var label = entry.asset as TextAsset;
        if (label == null) yield break;

        delivery = Addressables.InstantiateAsync(
            "supply/crate", transform.position, transform.rotation, transform);
        yield return delivery;
        if (delivery.Status != AsyncOperationStatus.Succeeded)
        {
            Addressables.Release(delivery);
            delivery = default;
            yield break;
        }

        delivery.Result.name = label.text.Trim();
        yield return new WaitForSeconds(3);
        Unload();
    }

    void OnDestroy() => Unload();

    void Unload()
    {
        if (delivery.IsValid()) Addressables.ReleaseInstance(delivery);
        delivery = default;
    }
}
```

Choose **Tools / PolySpecs / Build and Preview** and **Standalone game**. Run **Analyze**, then **Build SPK**. Open the generated project in Lens Studio and check the same appearance and release in Simulator.

## Choose what ships

See [Host large media separately](Build.md#host-large-media-separately) to put bulk media in verified downloads. The game still resolves Resources and Addressables keys from its exported catalog.

- **Literal keys and Inspector references.** The compiler follows constant strings, supported AssetReference fields and the assets they reference. The same prefab or texture can be reached through different keys without adding another copy.
- **Computed keys.** For `"supply/" + itemName`, enter each possible key under **Addressable keys**. For example, `supply/crate; supply/ink` includes those two entries. In a scripted build, set [BuildOptions.addressableKeys](https://polyspecs.dev/api/buildoptions/#addressableKeys) or pass `-polyAddressableKeys "supply/crate;supply/ink"`.
- **Resources.** Use literal paths with `Load`, `LoadAll` or `LoadAsync`. Generic and inline `typeof(T)` calls select the exported type. Loading a folder includes all matching items, up to 1,024. Keep folders small and check the [signed package size](Build.md#verify-the-exact-artifact).

A standalone Lens uses the local catalog baked at export. Rebuild it after changing entries. Releasing a handle ends its use and releasing a tracked instance removes the object. The bundled data stays in the package. Test loading and cleanup under [Unity’s ownership rules](https://docs.unity3d.com/Packages/com.unity.addressables@2.7/manual/MemoryManagement.html).

## Read text and binary data

Yield the [ResourceRequest](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ResourceRequest.html) before reading `asset`. The Lens delivers bundled requests on a following frame. Timing in Unity depends on the asset and cache. Test the result before using it.

[TextAsset](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/TextAsset.html) preserves the text Unity imported. Use `bytes` for binary data and `dataSize` for its byte count. Each `bytes` call returns a copy. Read it once and reuse it. Keep credentials and private data out of shipped files.

## Save and read files

Use Unity’s application paths. They point to a private game filesystem in a Lens. Portable filenames work in both the Unity player and Lens Studio. Build paths with `Path.Combine` and keep names free of directory traversal or drive letters.

| Root | Lifetime | Typical use |
| --- | --- | --- |
| `Application.streamingAssetsPath` | Read-only SPK content | A packaged configuration file or small bundle. Files add to the signed download size. |
| `Application.persistentDataPath` | Lens storage | A small save, settings or a versioned cache. Handle quota errors and keep a recoverable previous version. |
| `Application.temporaryCachePath` | Current session | A disposable download or intermediate result. Recreate it on the next launch. |

For a save slot, create its directory first. This method can run in a game script with `using System.IO;`, `using System.Threading.Tasks;` and `using UnityEngine;`.

```csharp
public async Task<string> SaveRound(string content)
{
    var directory = Path.Combine(Application.persistentDataPath, "rounds");
    Directory.CreateDirectory(directory);
    var file = Path.Combine(directory, "current.json");
    await File.WriteAllTextAsync(file, content);
    return await File.ReadAllTextAsync(file);
}
```

Compare the returned string, relaunch the Lens and load the file again. A successful write to the session cache does not establish persistence. Test a missing file, a quota failure and recovery from a bad save before shipping. An open game file is limited to 16 MiB. Encoded data, directory records and other stored values also consume the Lens quota, which can be much smaller.

The [file replay](../Validation/simulator/fileio.json) checks append, seek, sharing and async text operations. The [directory replay](../Validation/simulator/folders.json) checks traversal, patterns, moves and removal. Use [web requests](Requests.md) for a remote source. A `file:` URI in the Lens cannot read the development machine.

## Resolve a missing asset

| Message | What to check |
| --- | --- |
| PS198 | Use an explicit entry in an included local group. Check for duplicate keys, a label that matches multiple assets, an excluded dependency or a missing list of computed keys. |
| PS199 | Check the spelling, catalog settings and active address. A missing entry produces a failed handle. |
| PS226 | Check the Resources path and requested type. A missing resource returns null or an empty array. |

The local loader covers single main assets, unique keys, coroutines, selected callbacks and reference counting. For UnityFS files and typed subassets, use the [AssetBundle APIs](AssetBundles.md). Remote Addressables catalogs, Addressables subobjects and multi-asset labels require separate support. See the supported [Addressables calls](https://polyspecs.dev/bindings/unityengine-addressableassets/) and [operation handles](https://polyspecs.dev/bindings/unityengine-resourcemanagement-asyncoperations/).

The [validation results](https://polyspecs.dev/validation/) include two loads of a shared prefab, a separately loaded texture, release and reload, plus text and binary files. The checks compare Unity Play Mode with Lens Studio and offline replays.
