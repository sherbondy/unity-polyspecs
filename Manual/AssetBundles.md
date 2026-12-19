# Load AssetBundles

Use a Unity AssetBundle to load content after startup. PolySpecs reads the UnityFS archive, resolves its object references and creates objects in the same runtime that draws your exported scene. Your C# code can load assets from a file, a stream, a byte array or a web response.

## Prepare a bundle

1. In Unity, create a text file called `Readme.txt` and a static mesh prefab called `Lantern.prefab`. Assign both assets to a bundle called `journey` in the Inspector.
2. Build with [BuildPipeline.BuildAssetBundles](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/BuildPipeline.BuildAssetBundles.html). Check the archive format first. The reader accepts UnityFS 6–8 with serialized format 22. Unity 6.7 produces UnityFS 9 with format 26 on macOS, which this build cannot load. For a new Unity 6.7 game, include assets directly in the scene or use [Resources](LocalAssets.md). For a compatible archive, use embedded type trees and `ChunkBasedCompression`. Keep the build output outside `Assets`.
3. Copy the `journey` file into `Assets/StreamingAssets`. For delivery over HTTPS, upload it to your own service instead and [allow the origin](Requests.md#allow-a-destination).
4. In **Tools / PolySpecs / Build and Preview**, choose **Standalone game** and enable **Include native module**. Build and check `report.json` for **PS355**, the native library size and the final package size.

A local bundle counts toward the [25 MB Lens limit](Build.md). Downloading data during play uses network and runtime memory. It does not make new C# assemblies or native libraries executable. Keep all game code in the Unity player build.

## Load and release a prefab

Save this as `Journey.cs` and attach it to an active GameObject. Enter Play Mode and check the Console for the text. In the Simulator, confirm that the clone appears under the same parent with its mesh attached.

```csharp
using System.Collections;
using System.IO;
using UnityEngine;

public sealed class Journey : MonoBehaviour
{
    IEnumerator Start()
    {
        string file = Path.Combine(Application.streamingAssetsPath, "journey");
        var load = AssetBundle.LoadFromFileAsync(file);
        yield return load;
        var bundle = load.assetBundle;
        if (!bundle)
        {
            Debug.LogError("Cannot load journey");
            yield break;
        }

        try
        {
            var note = bundle.LoadAsset<TextAsset>("Readme");
            if (note) Debug.Log(note.text);

            var request = bundle.LoadAssetAsync<GameObject>("Lantern");
            yield return request;
            var prefab = request.asset as GameObject;
            if (prefab) Instantiate(prefab, transform, false);
        }
        finally
        {
            bundle.Unload(false);
        }
    }
}
```

[Unload(false)](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AssetBundle.Unload.html) releases the archive and keeps loaded assets alive. Pass `true` when every user of those objects has finished. Reloading a detached bundle can create a second copy of its assets. Unload dependent bundles before the assets they reference.

## Download a version

Pass a content version to [UnityWebRequestAssetBundle.GetAssetBundle](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Networking.UnityWebRequestAssetBundle.GetAssetBundle.html) to reuse the same bundle across requests. Obtain the version hash from the build manifest and the CRC from `BuildPipeline.GetCRCForAssetBundle`. A version identifies a cache entry. Supply a nonzero CRC to check the uncompressed content. Serve both the bundle and trusted version information over HTTPS.

```csharp
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;

public sealed class JourneyDownload : MonoBehaviour
{
    public IEnumerator Read(string url, Hash128 version, uint crc)
    {
        var id = new CachedAssetBundle("journey", version);
        using var request = UnityWebRequestAssetBundle.GetAssetBundle(url, id, crc);
        request.timeout = 15;
        yield return request.SendWebRequest();

        if (request.result != UnityWebRequest.Result.Success)
        {
            Debug.LogError(request.error);
            yield break;
        }

        var bundle = DownloadHandlerAssetBundle.GetContent(request);
        if (!bundle) yield break;
        try
        {
            var note = bundle.LoadAsset<TextAsset>("Readme");
            if (note) Debug.Log(note.text);
        }
        finally
        {
            bundle.Unload(true);
        }
    }
}
```

The default cache lasts for one game session. Use distinct names when different services reuse the same filename. For persistence, create a small dedicated directory under `Application.persistentDataPath`, add it with `Caching.AddCache` and set `Caching.currentCacheForWriting`. Restore the previous cache when you finish. `GetCachedVersions` appends to its output list. Clear that list before each fresh query. The [memory budget](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AssetBundle-memoryBudgetKB.html) uses Unity’s block rounding. Raising the value cannot raise the Lens allocation limits below. Persistent cache records share the Lens storage quota with game saves. Keep a fallback for a full store.

## Choose content and compression

| Content | Runtime behavior |
| --- | --- |
| UnityFS versions 6–8 | The reader accepts uncompressed, LZMA, LZ4 and LZ4HC blocks. The comparison uses Unity 6 files with serialized format 22. |
| [Runtime recompression](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AssetBundle.RecompressAssetBundleAsync.html) | Use `BuildCompression.UncompressedRuntime` or `BuildCompression.LZ4Runtime` and a writable destination. |
| Text and binary assets | `TextAsset.text` decodes text. `TextAsset.bytes` preserves binary content. |
| Textures and sprites | The comparison checks RGBA32 mip levels, sprite bounds, pivot, source texture identity and typed subasset selection. Sprite atlases and other platform texture formats need separate validation. |
| Meshes and prefabs | The comparison checks a static mesh, normals, UVs, indices, bounds, a box collider, an inactive child and a cloned prefab. Test your materials separately. |
| Dependencies | Load the manifest and dependencies first. Use the full asset path when filenames repeat. |
| Stripped type trees | Use embedded trees for portability. A stripped record needs a matching class ID and exact schema hash. The SDK includes schemas from a Unity 6000.2 test build. Unity Editor requires embedded trees. |
| Content outside this comparison | Streamed scene loading, arbitrary bundled behaviours, skinned and compressed meshes, shader bytecode, remote Addressables catalogs and downloaded code have no general runtime mapping. |

## Diagnose a load

- **Missing bundle**. Check the URL, the approved origin or the exact file path. A file offset must point at the UnityFS header. A checksum mismatch rejects the bundle.
- **Missing asset**. Call `GetAllAssetNames()` and use the full returned path. For a sprite stored with a texture, request `LoadAssetWithSubAssets<Sprite>`.
- **Missing schema**. Rebuild with type trees enabled. For a custom SDK build, [the schema generator](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/asset-schemas.mjs) extracts built-in class layouts from uncompressed or chunk-compressed reference bundles. Include every required schema when generating a replacement table.
- **Memory pressure**. The runtime caps an archive and total mounted content at 32 MiB, with a separate 32 MiB version cache. Downloads, decompression, objects and uploaded textures also need memory. The CPU texture pool is 16 MiB. Measure on hardware. Splitting a level into smaller bundles reduces peak allocation and the work done in a frame.

## Check the evidence

The [bundle comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/bundle.json) compares 110 checks and 589 measurements in Unity Play Mode, the Metal player and Lens Studio. The player and Lens use a stripped file where the Editor uses the corresponding file with embedded types. The [download comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/downloads.json) records calls to all ten factory overloads and all ten public handler declarations for file URLs. The [loopback HTTP comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/freight.json) checks that custom and authorization headers survive a same-origin 307 redirect on both transports. It also reuses a cached bundle when its source is absent. The [cache comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/versions.json) checks 88 values across loading methods, version lists, cache reordering, quota settings and cleanup. These runs cover the listed fixtures. Repeat them with the assets and network conditions of your game.
