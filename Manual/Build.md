# Build a Lens under 25 MB

A standalone package contains a Lens scene, translated methods, reachable assets and optional native modules. Unity’s desktop renderer, managed runtime and game assemblies stay on the authoring machine. Size reduction starts with the exported scene and ends with a check of the signed SPK.

## Choose a budget

Use the default **23 MB** to leave 2 MB below the **25,000,000-byte** ceiling. The exporter uses decimal megabytes. Raising the configuration above the ceiling cannot bypass the hard limit. Oversized content can fail a build. No setting can fit every scene without losing content.

Open **Tools / PolySpecs / Build and Preview**. Set **Runtime** to **Standalone game**, use your own lowercase package ID and enter a three-part version. Start with a 512 pixel texture limit. Leave **Retry smaller textures** enabled for the first build.

![Build and Preview panel in Unity](../docs/public/images/polyspecs-build.png)

On macOS, if Lens Studio stalls when opening a preview, save and close older preview windows. Under **Advanced settings**, select the Lens Studio executable inside the app and turn on **Separate preview temp**. The next **Open Lens Studio** starts a new instance with a separate temporary folder. This setting applies to that process and its children. It leaves existing temporary files in place. Turn it off to reuse the default application.

## Analyze the scene

Click **Analyze**. Select each diagnostic to inspect the affected object. Look for unsupported C# methods, missing references, large meshes and materials that fall back to a simpler shader. Before signing, the exporter checks each generated material and screen-texture input for one matching scene slot and resource. A missing or repeated input stops the build. If this check fails, verify the Lens Studio templates and reinstall matching packages before retrying.

The size of source assets differs from the final compressed size. **Export project** is useful for debugging and carries no size certification.

![Asset contributions in the Diagnostics tab](../docs/public/images/polyspecs-audit.png)

## Choose a player profile

The exporter compiles scripts for the active Unity player target. It reads the reachable method bodies from that build, including [managed dependencies](Packages.md). Code guarded by `UNITY_EDITOR` stays in the Editor.

**Player profile** controls the value returned by `Application.platform` in the Lens. **Mobile** reports Android for games that branch on touch input and soft keyboards. **Embedded** reports EmbeddedLinuxArm64. A profile changes runtime branching only. It cannot change compile-time platform defines, load Android services or select a native plugin ABI. For batch builds, pass `-polyPlayerProfile Mobile` or `-polyPlayerProfile Embedded`.

### Include package source and launch arguments

Use **Additional source packages** for [Unity package player code](Packages.md#choose-additional-source-packages). Use **Launch arguments** for public game settings, one argument per line. `System.Environment.GetCommandLineArgs()` returns the package ID at index zero, followed by those strings. Anyone with the Lens can read the values. Keep keys and credentials out of the export.

```csharp
var options = new PolySpecs.Editor.BuildOptions
{
    managedPackages = new[] { "com.unity.cinemachine", "com.unity.splines" },
    launchArguments = new[] { "-stage", "The Bay" }
};
var analysis = PolySpecs.Editor.LensBuild.Analyze(options);
```

For [batch exports](#automate-an-export), pass each list as a JSON array. On macOS, quote the whole array to keep spaces within one argument.

```sh
-polyManagedPackages '["com.unity.cinemachine","com.unity.splines"]' \
-polyArguments '["-stage","The Bay"]'
```

### Use Unity build callbacks

Turn on **Unity build callbacks** for projects that generate assets during a build or depend on serialized registration order. Save all open scenes, select an installed desktop target and export from Edit Mode. For batch builds use `-polyRunUnityBuild true`. In C# set `BuildOptions.runUnityBuild = true`. Unity builds a temporary player and runs the project's build processors. Allow time and disk space for that build. PolySpecs removes the temporary player after capture.

Check `playerPrepared`, `playerRankedScripts` and `playerRankedPhysics` in the report. The counts identify how many components could be matched to the player's serialized scenes. PS350 means some ordering information was unavailable. Resolve duplicate root names and check whether a build callback changes the hierarchy. For unmatched components and builds without this step, physics uses hierarchy order. Scripts at equal priority use Editor instance order. Set **Script Execution Order** when one script must run first.

## Reduce the largest contributions

1. Exclude tooling, disabled alternatives and debug art you do not need. Use PolyIgnore on an entire branch. Check references from retained scripts.
2. Share meshes and textures. The exporter deduplicates identical data, uses quantized vertex attributes and limits texture dimensions. Reduce triangles at the source if geometry dominates.
3. Inspect the [audio settings](Audio.md#fit-a-soundtrack). Try Balanced to keep stereo or Compact to mix down to mono. Check sound levels and cue timing.
4. Use **Build SPK**. If a signed attempt exceeds the budget, Adaptive can try smaller audio files. Automatic texture fitting can reduce the texture limit down to 64 pixels for normal Editor profiles. The source assets in Unity stay intact. Check the final limit in the report. Strict mode treats warnings as errors and skips retries.

### Local assets

Use [local Addressables or Resources](LocalAssets.md) for data and prefabs loaded by script. Keep **Addressable keys** limited to the dynamic keys your game can request. Literal keys are detected automatically. Review each Resources.LoadAll folder for assets that add size without affecting play.

### Navigation size

A scene with a baked surface stores walkable triangles and omits the runtime builder. A project that calls a runtime build method also includes the Recast module. The current ARM64 navigation library is 72,992 bytes before packaging. Reading meshes for source collection can add more than the library itself. Compare the final SPK after replacing dense decorative renderers with simple collider proxies. See [runtime navigation](Navigation.md#build-at-runtime).

### Audio and internet access

Use **Track encoding** to choose Adaptive, Balanced, Compact or Pcm. For batch exports, set `-polyAudioEncoding Adaptive`. Inspect `sizeChecks` in the report to see what each signed attempt cost. See [Fit a soundtrack](Audio.md#fit-a-soundtrack) for rate, channel and quality settings.

Turn off **Include audio clips** for a silent test that keeps [source timing](Audio.md#keep-timing-in-a-silent-build). For a game that uses [UnityWebRequest](Requests.md), set **Web origins** to the exact destinations the game contacts, including any custom ports. Leave the list empty for local files. Configure [redirects and additional HTTP methods](Requests.md#handle-additional-methods) for each server you operate.

## Verify the exact artifact

If Lens Studio exits cleanly with only its network manager’s GOAWAY error, the exporter tries signing once more in a fresh directory. Check `build.retry.log` for that first attempt. Other export errors and a repeated disconnect stop the build.

A successful report has **accepted** and **signatureVerified** set, a nonzero package byte count within budget, and a SHA-256 digest of those bytes. In **Advanced settings**, choose **Verify existing SPK** to repeat the check with the current package ID, version and budget. The inspector validates the embedded signature and payload, manifest and required native library. Check the signing identity separately.

Keep `Licenses.txt` with the export. A standalone build includes notices for the runtime modules it selected. The PhysX library is about 2.35 MB uncompressed on ARM64. The macOS Simulator library stays in the project. Use the signed package size for the actual cost on glasses.

The Lens Studio exporter creates a development-signed package. Follow Snap’s current publication and signing requirements. Recheck the release artifact after rebuilding, modifying or signing. A passing artifact can still exceed runtime memory or frame budgets. Profile on the target device.

## Automate an export

Run this from an Editor script in an assembly that references PolySpecs.Editor. Choose an empty path for each build. The scene must already be open in Edit Mode.

```csharp
using System;
using PolySpecs.Editor;

public static class LensRelease
{
    public static void Build()
    {
        var options = new PolySpecs.Editor.BuildOptions {
            packageId = "dev.example.orbits",
            version = "1.0.0",
            budgetBytes = 23000000,
            textureLimit = 512,
            fitTextures = true
        };
        var output = "Builds/Lens-" + Guid.NewGuid().ToString("N");
        var report = LensBuild.Build(output, options);
        if (!report.accepted || !report.signatureVerified)
            throw new InvalidOperationException(report.ToJson());
    }
}
```

The batch entry point is `PolySpecs.Editor.LensBuild.Batch`. On a macOS build machine, set `UNITY_EDITOR` to the installed Editor executable and run the following from the project directory with the Editor closed. Use a fresh output folder.

```sh
"$UNITY_EDITOR" -batchmode -quit -projectPath "$PWD" \
  -executeMethod PolySpecs.Editor.LensBuild.Batch \
  -polyScene "Assets/PolySpecs Arcade/Orbit Foundry/Orbit Foundry.unity" \
  -polyMode Standalone -polyId dev.example.orbits -polyVersion 1.0.0 \
  -polyBudget 23000000 -polyTexture 512 -polyFit true \
  -polyPhysics3D Adaptive -polyPhysics2D Adaptive \
  -polyNative true -polyPackage true -polyOutput Builds/Orbits-1
```

Add `-polyStrict` for a warning-free gate. In a linear project, use `-polyLinearTransparency true` to [composite selected translucent surfaces in linear light](Rendering.md#blend-transparent-layers). Set `-polyStudio` to override the Lens Studio executable and `-polyExtension` for an interop script. Keep paired hosts outside every release job.

For 3D, pass `-polyPhysics3D` with `Adaptive`, `PhysX` or `Compact`. Check `report.physX` after a standalone build. Leave `-polyNative true` for dynamic bodies and joints. For a 2D project, set `-polyPhysics2D` to `Adaptive`, `Box2D` or `Compact`. [Solver selection](Physics.md) controls the code included in the SPK. Configure a [touchable panel](Panels.md#put-the-panel-within-reach) with `-polyScreenDistance 0.5 -polyScreenWidth 0 -polyScreenPoke true`. Distance accepts 0.25–5 m and width accepts 0.1–3 m. Zero requests automatic sizing or placement. Values outside these ranges fail with PS314.

To check which APIs a scene uses, [record one run](Usage.md#record-calls-in-a-running-lens) with `-polyApiUsageFrame 600`. Leave the setting at its default of `0` for a release.

## Platform resources

[Snap project settings](https://docs.lensstudio.com/publish/project-settings-and-store-listing/configuring-project-info) · [Specs NDK first build](https://docs.lensstudio.com/develop/specs-ndk/get-started/first-build)
