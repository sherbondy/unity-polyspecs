# Load local assets

Use a direct Inspector reference for an object you always need. Use Resources for a small data file or Addressables for a prefab that you create and release during play. PolySpecs includes reachable assets in the signed Lens, so these paths work offline.

## Save a setting

Use [PlayerPrefs](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/PlayerPrefs.html) for small values. Read each key with its original type. For example, `GetInt("score", 0)` returns zero when the key is missing or holds a string. Integer, float and string setters write to Lens storage immediately. `Save()` is safe to call at a checkpoint. Catch `PlayerPrefsException` if the host rejects a write.

Use `DeleteKey` to clear one value. `DeleteAll` resets game preferences without removing private files or the saved [anchor index](Tabletop.md#save-and-reload-a-location). To forget a physical location, erase the anchor before clearing your game's reference to it. Keep secrets out of preferences.

## Spawn a labeled crate

This example loads a destination from a file, gives a crate that name and releases the instance after three seconds. It uses [Unity Addressables 4.2](https://docs.unity3d.com/Packages/com.unity.addressables@4.2/manual/index.html). You can skip that package in projects that only use Resources.

1. Install `com.unity.addressables` in Unity Package Manager. The label example uses 4.2.0 in Unity 6.7. Open **Window / Asset Management / Addressables / Groups** and create settings if prompted.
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

## Load a group by label

Give three prefabs the addresses `supply/Apple`, `supply/Berry` and `supply/Cedar`. In the Groups window, assign the label `red` to Apple and Berry. Assign `blue` to Berry and Cedar. In the group Inspector keep **Include Labels in Catalog** on.

Pick a [merge mode](https://docs.unity3d.com/Packages/com.unity.addressables@4.2/api/UnityEngine.AddressableAssets.Addressables.MergeMode.html) for the keys `red` and `blue`.

| Mode | Result | When to use it |
| --- | --- | --- |
| `Union` | Apple, Berry, Cedar | Prepare every prop needed by either team. Berry appears once. |
| `Intersection` | Berry | Find props both teams can use. |
| `UseFirst` | Apple, Berry | Try red first and fall back to blue if red has no matches. |

Add this coroutine to a game script with the same imports as `CrateDelivery`. Start it with `StartCoroutine(ShowSupplies());`. Each prefab appears for three seconds. Set the prefab scale small enough to see all three at arm’s length.

```csharp
IEnumerator ShowSupplies()
{
    var group = Addressables.LoadAssetsAsync<GameObject>(
        new[] { "red", "blue" }, null, Addressables.MergeMode.Union, false);
    yield return group;
    if (group.Status == AsyncOperationStatus.Succeeded)
    {
        var props = new GameObject[group.Result.Count];
        for (int i = 0; i < props.Length; ++i)
        {
            props[i] = Instantiate(group.Result[i], transform);
            props[i].transform.localPosition = Vector3.right * (i - 1) * .08f;
        }
        yield return new WaitForSeconds(3);
        foreach (var prop in props) Destroy(prop);
        yield return null;
    }
    if (group.IsValid()) Addressables.Release(group);
}
```

[LoadAssetsAsync](https://docs.unity3d.com/Packages/com.unity.addressables@4.2/api/UnityEngine.AddressableAssets.Addressables.LoadAssetsAsync.html) accepts a callback for each asset. The example passes `null` and waits for the group. The last argument, `false`, keeps successful loads available after a partial failure. Release this handle on both success and failure. If your game can stop the coroutine early, keep the handle and clones on the component and clean them up in `OnDestroy`.

### Spawn a resident prefab

Hold a successful `LoadAssetAsync<GameObject>` handle while a level needs a prefab. Once the catalog is ready and that prefab is resident, `InstantiateAsync` can return a completed handle. Attaching a `Completed` handler at that point still defers the callback. Use one completion path per request to avoid spawning effects twice.

With tracking enabled, call `Addressables.ReleaseInstance(instance)` for each clone. With `trackHandle: false`, keep the instance handle and release that handle instead. Release your original load separately when the level ends. A live instance keeps its own reference.

### Resolve locations before loading

Use `LoadResourceLocationsAsync("red", typeof(GameObject))` to get prefab locations. A query with no matches succeeds with an empty list. Check the count before indexing it. Use `PrimaryKey` to identify each item. For a specific order, pass an ordered list of locations to `LoadAssetsAsync`. The default schema-driven builder orders catalog entries by internal ID. PolySpecs records the order at export, including when the public addresses differ from the asset paths. A merged group offers no portable ordering guarantee.

[Starlane](../Validation/simulator/starlane.json) runs the Addressables Space Shooter controller and collision scripts. The driver preloads the prefabs, checks the order of the four hazards, then lets the sample spawn the player and waves. It checks the score, active projectiles, travel and effects over 300 game steps. See [trigger timing](Physics.md#check-trigger-timing) if a projectile survives beyond the boundary.

In Unity’s Space Shooter bootstrap scene, `SceneLoader.Start` calls `Addressables.LoadSceneAsync`. A saved button still refers to a missing `LoadNextScene` method (PS218). The comparison follows the automatic load. To start with a button, move the load into a public handler and connect it in the Inspector so the scene loads only once.

A [single load](https://docs.unity3d.com/Packages/com.unity.addressables@4.2/manual/MemoryManagement.html) and a group can hold the same prefab. Release each handle once. Copies of a handle share one reference. Keep the load alive while any clones created with `Object.Instantiate` still use its data. For instances created with `Addressables.InstantiateAsync`, call `ReleaseInstance` instead.

In Addressables 4.2 you can yield the handle, await its `Task` and check `Status`, or use `await handle` or `handle.ToAwaitable()` to receive the result or catch an operation exception. Release your handle after use. Download size for embedded dependencies is zero. The data already counts toward the signed Lens size.

The [Shelf comparison](../Validation/simulator/shelf.json) exercises labels, locations, two text files from a folder, shared handles and async results. [Read the same C# client](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/ShelfTrial.cs) that ran in Unity and the Simulator.

## Load a sprite by name

A single sheet can hold every icon for a tool belt. Import it as **Sprite (2D and UI)**, set **Sprite Mode** to **Multiple** and slice it in the Sprite Editor. Name one sprite `Pick`. Give the sheet the local address `hud/tools`. Use the sprite name in brackets when you need only that icon.

Attach this script to a GameObject with a SpriteRenderer. Set the renderer’s sorting order so you can see the icon. Unload the scene and return to check that it loads again.

```csharp
using System.Collections;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;

[RequireComponent(typeof(SpriteRenderer))]
public sealed class ToolIcon : MonoBehaviour
{
    AsyncOperationHandle<Sprite> icon;

    IEnumerator Start()
    {
        icon = Addressables.LoadAssetAsync<Sprite>("hud/tools[Pick]");
        yield return icon;
        if (icon.Status == AsyncOperationStatus.Succeeded)
            GetComponent<SpriteRenderer>().sprite = icon.Result;
        else
            Debug.LogError(icon.OperationException);
    }

    void OnDestroy()
    {
        if (icon.IsValid()) Addressables.Release(icon);
    }
}
```

Keep the handle until the last renderer finishes. Use a unique name and match case. An unknown name or a type mismatch fails the operation. A named load can still bring the whole sheet into the package.

### Read an imported atlas

You can also address a local [SpriteAtlas](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/U2D.SpriteAtlas.html). Use the atlas address with `[Pick]`, select the sprite in an Inspector reference, or load the atlas and call `GetSprite("Pick")`. Each direct `GetSprite` call returns a clone. Reuse the clone across frames, detach it from the renderer and destroy it when finished. For a sprite loaded through Addressables, release the handle instead.

PolySpecs reads packable sprites, textures and folders from the project. Atlas variants use their master’s members. Choose by name when order matters. Check packing, variant scaling and draw calls in your build. For packing runtime textures, see [Pack an atlas](Sprites.md#pack-an-atlas).

## Load a local scene

Keep your HUD and progress in a small entry scene. Add a room when the player opens a door and unload it when the player leaves. An additive scene owns its roots and runs their scripts. An address that exists only in a local group has no Build Settings index.

1. Create `Assets/Quarry.unity` with one visible cube. Remove the extra camera and audio listener. Save the scene and add it to an included local Addressables group at `port/Quarry`.
2. Open your entry scene. Leave Quarry out of the Build Profiles scene list. Put `VisitQuarry.cs` on an active object in the entry scene.
3. Play the game. Check that the cube appears once, stays for three seconds and disappears. Export a **Standalone game** in Edit Mode and repeat in Lens Studio.

You can leave the room without a camera. [PS002](https://polyspecs.dev/diagnostics/#PS002) describes the default placement if the room becomes the active scene. An additive load keeps the entry scene active. Use `SceneManager.SetActiveScene` only if you want to change it.

```csharp
using System.Collections;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;
using UnityEngine.SceneManagement;

public sealed class VisitQuarry : MonoBehaviour
{
    IEnumerator Start()
    {
        var load = Addressables.LoadSceneAsync(
            "port/Quarry", LoadSceneMode.Additive, false);
        yield return load;
        if (load.Status != AsyncOperationStatus.Succeeded)
        {
            Debug.LogError(load.OperationException);
            Addressables.Release(load);
            yield break;
        }

        yield return load.Result.ActivateAsync();
        yield return new WaitForSeconds(3);
        yield return Addressables.UnloadSceneAsync(load);
    }
}
```

### Keep loading and activation separate

| At this point | What to expect |
| --- | --- |
| The load finishes with `activateOnLoad` set to false | The returned `SceneInstance` has a valid scene. Its objects are still hidden. |
| You yield `ActivateAsync()` | Roots appear and scripts start. A later queued load can proceed. |
| You unload the additive scene | The roots leave the hierarchy and the load handle is released. The entry scene stays active. |

Keep the load handle until you unload. Use `UnloadSceneAsync` with the instance or its handle. The default releases the unload operation automatically. If you set `autoReleaseHandle` to `false`, inspect the result and call `Addressables.Release` on the **unload** handle. When another scene unloads yours through `SceneManager`, the default policy releases the load handle. With `SceneReleaseMode.OnlyReleaseSceneOnHandleRelease`, release that retained handle yourself.

For an Inspector field, assign an `AssetReference`, load through `reference.LoadSceneAsync(LoadSceneMode.Additive)`, then call `reference.UnLoadScene()`. Use `LoadResourceLocationsAsync` with `typeof(SceneInstance)` to choose a level by label. Activate one held scene before waiting for a second one. Use an asynchronous flow for scene changes.

PolySpecs packs the selected levels into the Lens at build time. Unloading frees the active objects. All bundled levels and shared assets still count toward 25 MB. Save every selected scene before exporting. Use a maximum of 64 additional scenes in one Lens, including levels brought in by Addressables.

The [Landfall comparison](../Validation/simulator/landfall.json) visits two destinations nine times. It checks activation priority, two concurrent levels, serialized fields, callback order and release through a handle, a scene instance or an Inspector reference. A third level stays out of the export. See [Unity's Addressables scene guide](https://docs.unity3d.com/Packages/com.unity.addressables@4.2/manual/LoadingScenes.html).

## Choose what ships

See [Host large media separately](Build.md#host-large-media-separately) to put bulk media in verified downloads. The game still resolves Resources and Addressables keys from its exported catalog.

- **Literal keys and Inspector references.** The compiler follows constant strings, supported AssetReference fields and the assets they reference. The same prefab or texture can be reached through different keys without adding another copy.
- **Labels and folders.** Select a label on a local group or an Addressable folder. All matching main assets and their dependencies count toward the build size. Test the name of each location with the active group settings. An address, GUID or label excluded from the catalog cannot be used as a key.
- **Computed Addressables keys.** A key such as `"supply/" + itemName` can resolve to any entry. With no list, PolySpecs includes all eligible entries from groups marked **Include in Build** and reports PS486. Enumerating a locator’s keys or locations has the same effect. Review these entries before sharing a Lens.
- **Resources.** Use `Load`, `LoadAll` or `LoadAsync` with a path relative to a Resources folder. For example, `Resources.Load<TextAsset>("Quay/North")` includes one file. A folder query such as `Resources.LoadAll<TextAsset>("Quay")` can include up to 1,024 matching assets. Use forward slashes and omit file extensions.
- **Computed Resources paths.** If the exporter cannot narrow `Resources.Load<TextAsset>("Quay/" + destination)` to a known set of paths, it searches **all** player Resources folders for that type. This includes packages and can include files outside `Quay`. Review [PS325](https://polyspecs.dev/diagnostics/#PS325) and check the [signed package size](Build.md#verify-the-exact-artifact). Prefer a typed request and a short list of literal paths when space is tight.

To limit dynamic lookup, enter `supply/crate; supply/ink` under **Addressable keys**. This includes these two keys alongside any literal keys and Inspector references. Entries matching a label count individually. Verify that your script can still find every item it might request. In a scripted build use [BuildOptions.addressableKeys](https://polyspecs.dev/api/buildoptions/#addressableKeys) or pass `-polyAddressableKeys "supply/crate;supply/ink"`.

Compare [Shelf](../Validation/simulator/shelf.json) with [Stockroom](../Validation/simulator/stockroom.json). Both run against the same six local assets. Shelf asks for three prefabs and a folder of two text files. Stockroom also finds a fourth prefab by name at runtime. Check the export report and [verify the signed size](Build.md#verify-the-exact-artifact) after changing your keys.

A standalone Lens uses the local catalog baked at export. Rebuild it after changing entries. Releasing a handle ends its use and releasing a tracked instance removes the object. The bundled data stays in the package. Test loading and cleanup under [Unity’s ownership rules](https://docs.unity3d.com/Packages/com.unity.addressables@4.2/manual/MemoryManagement.html).

## Read text and binary data

Yield the [ResourceRequest](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ResourceRequest.html) before reading `asset`. The Lens delivers bundled requests on a following frame. Timing in Unity depends on the asset and cache. Test the result before using it.

[TextAsset](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/TextAsset.html) preserves the text Unity imported. Use `bytes` for binary data and `dataSize` for its byte count. Each `bytes` call returns a copy. Read it once and reuse it. Keep credentials and private data out of shipped files.

## Read a compressed save

Use `GZipStream` or `DeflateStream` for a single byte stream. For a group of data files, open a `ZipArchive`, find each known entry with `GetEntry`, then read it through `Open()`. Use a seekable stream for updates. Close the entry, then the archive, before reading the result. With `leaveOpen: true`, rewind the underlying memory stream yourself.

The [archive comparison](../Validation/Runtime/AccessorTrial.cs) creates, lists, edits and deletes entries, including UTF-8 names. Bound the bytes you read and the number of entries. Compressed size is a poor estimate of working memory. Keep save data separate from packaged scenes and assets.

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
| PS198 | Use an explicit entry in an included local group. Check for remote paths, excluded dependencies, unsupported asset types or a computed lookup that reaches one of those assets. Limit the catalog to the local keys your game uses. |
| PS199 | Check the spelling, catalog settings and active address. An asset load fails for a missing key. A location query can return an empty list. |
| PS486 | A computed key or catalog query includes every eligible entry. Review the list and set **Addressable keys** to narrow the export. |
| PS226 | Check the Resources path and requested type. A missing resource returns null or an empty array. |

Give each local prefab a unique address. Use a subobject name for an exported part such as a sprite. For UnityFS files and typed subassets, use the [AssetBundle APIs](AssetBundles.md). Remote Addressables catalogs and custom providers need a different delivery path. See the supported [Addressables calls](https://polyspecs.dev/bindings/unityengine-addressableassets/) and [operation handles](https://polyspecs.dev/bindings/unityengine-resourcemanagement-asyncoperations/).

The [validation results](https://polyspecs.dev/validation/) include two loads of a shared prefab, a separately loaded texture, release and reload, plus text and binary files. The checks compare Unity Play Mode with Lens Studio and offline replays.
