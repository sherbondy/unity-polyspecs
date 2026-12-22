# Load AssetBundles

Use a Unity AssetBundle to load content after startup. PolySpecs reads the UnityFS archive, resolves its object references and creates objects in the same runtime that draws your exported scene. Your C# code can load assets from a file, a stream, a byte array or a web response.

## Prepare a bundle

1. In Unity, create a text file called `Readme.txt` and a static mesh prefab called `Lantern.prefab`. Assign both assets to a bundle called `journey` in the Inspector.
2. Create a folder such as `Builds/Bundles` outside `Assets`. Run [BuildPipeline.BuildAssetBundles](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/BuildPipeline.BuildAssetBundles.html) for the active desktop target with `BuildAssetBundleOptions.ChunkBasedCompression`. Keep embedded type trees. The Unity 6.7 tests use StandaloneOSX.
3. Copy the `journey` file into `Assets/StreamingAssets`. For delivery over HTTPS, upload it to your own service instead and [allow the origin](Requests.md#allow-a-destination).
4. In **Tools / PolySpecs / Build and Preview**, choose **Standalone game** and enable **Include native module**. Build and check `report.json` for **PS355**, the native library size and the final package size.

A local bundle counts toward the [25 MB Lens limit](Build.md). Downloading data during play uses network and runtime memory. It does not make new C# assemblies or native libraries executable. Keep all game code in the Unity player build.

## Keep scripts and physics in the player

Build the bundles in the same Unity project and player profile as the game. For a folder named `Builds/Bundles`, Unity writes three kinds of files.

| File | Use |
| --- | --- |
| `Bundles.manifest` and `journey.manifest` | Keep these text files together on the Mac. The top-level file lists the bundles. Each member describes the classes it uses. |
| `Bundles` | Load this binary at runtime if your game reads an `AssetBundleManifest` for dependencies and hashes. |
| `journey` | Load this binary to read the actual assets. Ship or host the dependency bundles as well. |

Open **Tools / PolySpecs / Build and Preview → Scenes and code → AssetBundle manifest**. Select `Builds/Bundles/Bundles.manifest`, the top-level text file. This lets PolySpecs include scripts that only appear on a bundled prefab, even when your game loads it as a `GameObject` and sends a message by name. It also lets Adaptive physics see bodies in bundles. Leave the field empty for a scene with no bundles.

The equivalent [Unity build option](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/BuildPlayerOptions-assetBundleManifestPath.html) uses the same path. In the [command line build](Build.md#automate-an-export), pass `-polyAssetBundleManifest Builds/Bundles/Bundles.manifest`. To run the check from an Editor script, use the following settings.

```csharp
var options = new PolySpecs.Editor.BuildOptions
{
    mode = PolySpecs.Editor.BuildMode.Standalone,
    native = true,
    assetBundleManifestPath = "Builds/Bundles/Bundles.manifest"
};
var report = PolySpecs.Editor.LensBuild.Analyze(options);
```

Use the same options for the export. If **Unity build callbacks** is enabled, the desktop player build also receives the manifest path. The manifest stays on the Mac. It does not copy content to the Lens.

PolySpecs can also identify a class through a typed load, a component lookup, a class-level `[Preserve]` attribute or [type entries in a project link.xml](https://docs.unity3d.com/6000.7/Documentation/Manual/managed-code-stripping-xml-formatting.html). For example, to keep two script types for a remote catalog, save this as `Assets/link.xml`, substituting your player assembly and full class names.

```xml
<linker>
  <assembly fullname="Assembly-CSharp">
    <type fullname="Game.Gate" preserve="all" />
    <type fullname="Game.Route" preserve="all" />
  </assembly>
</linker>
```

Use the narrowest declaration that covers your game. An assembly-wide declaration or a namespace wildcard can add code. PolySpecs uses these declarations to select classes for bundle loading. They do not implement general reflection or every rule in Unity's linker. Keep embedded type trees for user scripts. Rebuild the SDK export whenever the class layout, assembly name, code or supported callbacks change.

## Follow a prefab through a load

The [Gantry example](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/GantryTrial.cs) stores a station and a sign in one prefab. Each object has a relay. Both relays point at each other, the same box collider and the sign's sprite renderer. A [data asset](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/GantryHub.cs) also points directly at the child.

1. **Load** the data asset and prefab. The component references on the data asset resolve to the same objects as `GetComponent`. The prefab stays inactive as a template.
2. **Instantiate** the prefab. Unity invokes `Awake` and `OnEnable` on the active copy. The clone's relays, collider and sign reference one another. Meshes, sprites and other external assets stay shared.
3. **Deliver seven units** to the clone. Its sign moves 0.875 units, the sprite stops flipping and its collider turns off. The source keeps its initial state. A second clone starts at zero.
4. **Release** the bundle when finished. Use `Unload(false)` to keep loaded objects alive. If you use `Unload(true)`, first finish using the assets shared with live clones.

To check listener wiring, [Crane](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/CraneTrial.cs) invokes Inspector events on two levers. A constant object argument and a `SetActive` target must both refer to the lamp on the cloned lever. Changing a listener's state on one lever leaves the other one alone.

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
| UnityFS versions 6–9 | Read raw, LZMA, LZ4 and LZ4HC blocks. The reader handles serialized files 22 and 26, including Unity 6.7 shared type trees and explicit storage offsets. |
| [Runtime recompression](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AssetBundle.RecompressAssetBundleAsync.html) | Use `BuildCompression.UncompressedRuntime` or `BuildCompression.LZ4Runtime` and a writable destination. |
| Text and binary assets | `TextAsset.text` decodes text. `TextAsset.bytes` preserves binary content. |
| Textures and sprites | The comparison checks RGBA32 mip levels, sprite bounds, pivot, source texture identity and typed subasset selection. Sprite atlases and other platform texture formats need separate validation. |
| Meshes and prefabs | Static meshes, transforms, mesh filters, mesh and sprite renderers, child links, active state and common material properties. Check shaders and textures visually. |
| Physics | Rigid bodies, shared physics materials, box, sphere and capsule colliders in 3D. Box, circle, capsule, polygon and edge colliders in 2D. When bundles are the only source of bodies, supply the text manifest or choose PhysX and Box2D explicitly. |
| Script assets | Linked `ScriptableObject` and `MonoBehaviour` types, supported serializable fields, arrays and lists, former field names, 64-bit values, curves, gradients, matrices, object links and managed references. Keep namespaces, assemblies and declared types consistent with the player. |
| Inspector events | Persistent calls on linked scripts and supported built-in targets, including constant and dynamic arguments. Use public, non-generic, void methods with matching signatures. A remote asset cannot add new methods. |
| Dependencies | Load the manifest and dependencies first. Use the full asset path when filenames repeat. |
| Stripped type trees | A stripped record needs a matching class ID and exact schema hash. The SDK includes selected built-in layouts from Unity 6.2 and 6.7. Use embedded trees for Editor tests and custom classes. |
| Check before using | Streamed scenes, composite shapes, bundled joints, arbitrary components, skinned or compressed meshes, shader bytecode and remote Addressables catalogs lack general support. Export these through the normal scene or asset pipeline where supported. Downloaded assemblies cannot run. |

## Diagnose a load

- **PS478**. Select the text file named after the bundle directory. Keep every referenced member manifest beside it, including subfolders. Check the script GUIDs, local file IDs and project linker XML.
- **Unlinked script or listener**. Rebuild both the bundle and Lens with the same classes. Check the manifest, assembly name, event parameter types and enabled state. Review the build report for unsupported calls in the receiver.
- **Missing bundle**. Check the URL, the approved origin or the exact file path. A file offset must point at the UnityFS header. A checksum mismatch rejects the bundle.
- **Missing asset**. Call `GetAllAssetNames()` and use the full returned path. For a sprite stored with a texture, request `LoadAssetWithSubAssets<Sprite>`.
- **Missing schema**. Rebuild with type trees enabled. For a custom SDK build, [the schema generator](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/asset-schemas.mjs) extracts built-in class layouts from uncompressed or chunk-compressed reference bundles. Use `--extend` to keep the existing layouts. A conflicting layout for an existing hash fails the merge.
- **Memory pressure**. The runtime caps an archive and total mounted content at 32 MiB, with a separate 32 MiB version cache. Downloads, decompression, objects and uploaded textures also need memory. The CPU texture pool is 16 MiB. Measure on hardware. Splitting a level into smaller bundles reduces peak allocation and the work done in a frame.

## Check the evidence

The seven Unity 6.7 tests compare **278 checks and 1,249 measurements** in Play Mode, a macOS Metal player and signed builds in the Lens Studio Simulator. The measurements compare behavior and values. Rendering quality, frame rate, remote server behavior and performance on the glasses need separate checks.

| Test | Measurements | What to repeat in your project |
| --- | ---: | --- |
| [Bundle](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/bundle67.json) | 589 | Read raw, LZ4, LZMA and stripped assets. The Editor uses the equivalent embedded layout for the stripped case. |
| [Depot](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/depot.json) | 96 | Load direct and transitive dependencies, circular references, a 64-bit ID and a clone. Detach and reopen the bundle. |
| [Transit](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/transit.json) | 148 | Follow shared and cyclic managed references through arrays, lists and dispatch to derived types. Compare curves and gradients. |
| [Gantry](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/gantry.json) | 72 | Clone a scripted prefab, follow child references, check lifecycle callbacks and deliver cargo. |
| [Yard](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/yard.json) | 56 | Load that prefab by name and call `SendMessage` without a typed reference to either script. |
| [Pulley](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/pulley.json) | 132 | Compare collider shapes, shared physics materials, eight 2D and 3D steps and queries at the new positions. |
| [Crane](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/crane.json) | 156 | Check event targets, overloaded methods, per-clone listener state, layer masks, hashes and curve wrap modes. |

The [archive readback](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/asset-unity67.json) checks that repacking five input files in two modes preserves their decompressed content. Unity 6.7 reopened the six embedded content outputs with CRC checks and read back their text, mesh, texture and prefab data.

The [download comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/downloads.json) records calls to all ten factory overloads and all ten public handler declarations for file URLs. The [loopback HTTP comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/replay-freight.json) checks that custom and authorization headers survive a same-origin 307 redirect on both transports. It also reuses a cached bundle when its source is absent. The [cache comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/versions.json) checks 88 values across loading methods, version lists, cache reordering, quota settings and cleanup. These runs cover the listed fixtures. Repeat them with the assets and network conditions of your game.
