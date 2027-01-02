# Build a Lens under 25 MB

A standalone package contains a Lens scene, translated methods, reachable assets and optional native modules. Unity’s desktop renderer, managed runtime and game assemblies stay on the authoring machine. Size reduction starts with the exported scene and ends with a check of the signed SPK.

## Choose a budget

Use the default **23 MB** to leave 2 MB below the **25,000,000-byte** ceiling. The exporter uses decimal megabytes. Raising the configuration above the ceiling cannot bypass the hard limit. Oversized content can fail a build. No setting can fit every scene without losing content.

Open **Tools / PolySpecs / Build and Preview**. Set **Runtime** to **Standalone game**, use your own lowercase package ID and enter a three-part **Lens version**. This version identifies your game. You can update it independently of the SDK. Start with a 512 pixel texture limit. Leave **Retry smaller textures** enabled for the first build.

![Build and Preview panel in Unity](../docs/public/images/polyspecs-build.png)

On macOS, if Lens Studio stalls when opening a preview, save and close older preview windows. Under **Advanced settings**, select the Lens Studio executable inside the app and turn on **Separate preview temp**. The next **Open Lens Studio** starts a new instance with a separate temporary folder. This setting applies to that process and its children. It leaves existing temporary files in place. Turn it off to reuse the default application.

### Find a setting

**Analyze**, **Export project** and **Build SPK** stay at the bottom of the window while you scroll. The most recent result appears under the scene name. If you change settings, run the check again before sending the package.

| Open this section | Use it to |
| --- | --- |
| Runtime and physics | Select a player profile and the 2D and 3D physics engines. |
| Screen and input | Set the game camera’s screen size, hand controls, keyboard shortcuts, gamepad input and language access. |
| Content and networking | Bundle local keys, host media separately or allow requests to specific servers. |
| Scenes and code | Choose a C# compilation target, include additional scenes, run build callbacks, bake effects or supply [fallback fonts](Text.md#supply-a-fallback-font), package IDs and launch arguments. |
| Development | Measure frame times, [trace script errors](Packages.md#trace-a-script-error), draw gizmos or log the APIs your game uses. |
| Advanced settings | Set the output folder, choose Lens Studio and verify an existing package. |

## Analyze the scene

Click **Analyze**. Select each diagnostic to inspect the affected object. Look for unsupported C# methods, missing references, large meshes and materials that fall back to a simpler shader. Before signing, the exporter checks each generated material and screen-texture input for one matching scene slot and resource. A missing or repeated input stops the build. If this check fails, verify the Lens Studio templates and reinstall matching packages before retrying.

The size of source assets differs from the final compressed size. **Export project** is useful for debugging and carries no size certification.

![Asset contributions in the Diagnostics tab](../docs/public/images/polyspecs-audit.png)

## Choose a player profile

Open **Scenes and code → Script target**. Choose the player assemblies that contain the code you want to run. The same choice applies to [managed dependencies](Packages.md). Code inside `UNITY_EDITOR` stays in the Editor.

| Script target | When to use it |
| --- | --- |
| Active | Start with the target already selected in Unity. |
| Android | Select code behind `UNITY_ANDROID`, such as mobile keyboard handling. Install Android Build Support for this Editor in Unity Hub first. |
| Linux64 | Select code behind `UNITY_STANDALONE_LINUX`, for example when a package offers a portable managed path there. |

For engine calls with different Editor and player behavior, the compiler can read simple managed method bodies from the installed playback module. For example, a layout tracker can skip Editor-only bookkeeping in the player. Install the matching target in Unity Hub and check the exported Lens against a Unity player. The build report identifies remaining unsupported calls.

For batch builds, pass `-polyScriptTarget Active`, `-polyScriptTarget Android` or `-polyScriptTarget Linux64`. Check `playerTarget` in the report. Unity asset preparation and build callbacks still use the active project target. If they differ, check platform-specific asset selection (PS463) and test the package on the Simulator.

**Player profile** controls the value returned by `Application.platform` in the Lens. **Mobile** reports Android for games that branch on touch input and soft keyboards. **Embedded** reports EmbeddedLinuxArm64. A profile changes runtime branching only. It cannot change compile-time platform defines, load Android services or select a native plugin ABI. For batch builds, pass `-polyPlayerProfile Mobile` or `-polyPlayerProfile Embedded`.

### Enable a feature for one build

In **Scenes and code**, enter `COOP;PHOTO_MODE` in **Extra defines**, or pass `-polyDefines "COOP;PHOTO_MODE"` in batch mode. In C#, set `options.extraScriptingDefines = new[] { "COOP", "PHOTO_MODE" };` before preparing or exporting the player. The symbols go to the [Unity build callbacks](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/BuildPlayerOptions-extraScriptingDefines.html) and the [player script compiler](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Build.Player.ScriptCompilationSettings-extraScriptingDefines.html). Unity keeps the project's saved symbols and Editor assemblies.

Use one C# identifier per array entry. Changing the set invalidates a prepared player. To select a platform, use **Script target**. Defining `UNITY_ANDROID` by hand would leave the compiler on the wrong platform. Keep scene components and their serialized fields visible in the Editor so the exporter can read them.

### Use a mobile keyboard branch

Choose **Android** for **Script target** and **Mobile** for **Player profile** if your input field uses both `#if UNITY_ANDROID` and a runtime platform check. For a batch build, combine `-polyScriptTarget Android -polyPlayerProfile Mobile`. This asks Unity to [compile the player scripts](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Build.Player.PlayerBuildInterface.CompilePlayerScripts.html) for Android. The output is still a Lens.

1. Check that `report.json` says `"playerTarget": "Android"`. If the build stops before compilation, check the Android Build Support module for this exact Editor version.
2. If you see PS463, check the font assets and other platform overrides in the exported scene. Asset callbacks still use the active build target.
3. Edit a value in the Lens. Submit it once, edit again and cancel. Check the restored value as well as the change, end-edit and submit events. [Palmtop](../Validation/Players/Palmtop/Runtime/PalmtopTrial.cs) shows a TextMesh Pro test for both paths.

### Trace a keyboard edit

Compare [two edits in one field](../Validation/simulator/palmtop.json). The Unity macOS player receives keystrokes. The signed Lens uses the Android code path and [scripted keyboard input](../Validation/Players/Palmtop/Interop/Keyboard.js) in the Simulator. The test records the text length at each change and the total callback counts after each edit.

1. Prefill `Luna` with `SetTextWithoutNotify`. Type `ción` and submit. The field saves `Lunación`. Check for four changes, one end edit and one submit.
2. Append `ción` again, then cancel. The field returns to `Lunación`. The four letters and the rollback bring the total to nine changes. The second edit ends without another submit.

If you save a name in `onEndEdit`, check `wasCanceled` first. A canceled edit can invoke both `onValueChanged` and `onEndEdit`. Test the system keyboard, composition and focus on glasses with the languages your game supports.

### Check display settings and language

Set **Screen and input → Viewport width (px)** when a game depends on a specific logical resolution. For a portrait game designed at 900 × 1600, enter **900** and set **Screen aspect** to **0.5625**. In batch mode use `-polyViewportWidth 900 -polyAspect 0.5625`. Check the corners of a button with both hands. A ray and a direct poke should agree on which panel pixel you touched.

Leave the width at **0** for automatic sizing. The exporter uses the canvas width first. Otherwise, when the active top-level UI Toolkit screen panels agree, it uses their measured reference width. The fallback is **1280**. Offscreen render targets, world-space panels and templates do not set the screen width. An explicit width can be 1–32,768 pixels. The height follows the aspect ratio. Use **Screen width (m)** to change the physical size of the game in the room.

Code that uses [UnityEngine.Device](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/UnityEngine.Device.html) can read the same application, display and feature settings as code using `UnityEngine.Application`, `Screen` and `SystemInfo`. Work in the logical game display’s coordinates. Use its safe area for controls and query the graphics format before allocating a target. Screen dimensions describe the game surface. Use physical measurements on the glasses to check fit. Quality, memory and device values can be estimates or conservative defaults.

The [Gauge comparison](../Validation/simulator/gauge.json) runs 129 checks in a Unity player and a standalone Lens. Each runtime checks its own answers for consistency. A Mac and a pair of glasses can legitimately report different capabilities.

**Device language** is off by default. In a standalone build, `Application.systemLanguage` returns `SystemLanguage.Unknown` unless you turn it on under **Screen and input**. You can also enable `deviceLanguage` in [BuildOptions](https://polyspecs.dev/api/buildoptions/) or pass `-polyDeviceLanguage true`. Only builds that request the property and opt in include the [Snap localization call](https://docs.lensstudio.com/api/lens-scripting/LocalizationSystem). Snap labels this call as exposing user data. Review the permissions and network destinations for your Lens. **PS493** reports which behavior you selected.

Always include a fallback language in your game. If a user chooses a language in the game, save that choice separately and prefer it on the next launch.

### Set the display density

Leave **Viewport DPI** at **0** for automatic density. Enter a positive value if you need to reproduce a particular touch display. For example, `-polyViewportDpi 255` sets the logical density used by `Screen.dpi`, physical UI units and touch gestures. Test a drag at two densities. A gesture defined in inches needs more pixels to start at higher DPI. **Screen width (m)** still controls how wide the panel looks in the room.

### Choose camera and microphone access

Both inputs are off by default. In a **Standalone** build, open **Screen and input** and enable only the input your game uses.

| For this feature | Enable | BuildOptions field | Batch argument |
| --- | --- | --- | --- |
| [Read world camera pixels](Tabletop.md#read-the-world-camera) | Camera Frames | `cameraFrames` | `-polyCameraFrames true` |
| [Record a short clip](Audio.md#record-a-short-clip) | Microphone Input | `microphoneInput` | `-polyMicrophoneInput true` |

Room passthrough and ordinary audio playback need neither switch. With a switch off, the corresponding device list is empty. Check **PS526** through **PS530** in the build report. If the Lens also has network access, review [Snap’s Transparent Permission requirements](https://developers.snap.com/spectacles/permission-privacy/transparent-permission) before distribution.

`Application.RequestUserAuthorization` completes asynchronously and rechecks provider access. SnapOS controls permission prompts. Check `Application.HasUserAuthorization` and the actual device or stream before using it. A completed request alone does not mean that a frame or audio sample is available. Provide a way to continue if access is unavailable.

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

### Omit a URP feature deliberately

Leave **Exclude URP features** empty to include the features configured in your renderer. To test a standalone scene without a specific effect, enter its fully qualified type name, one per line. For command-line builds, pass the names in one quoted argument to `-polyExcludeRendererFeatures`, separated by semicolons.

Every instance of that type is omitted on every camera. The Unity renderer assets stay unchanged. Check **PS191** in the build report. An exclusion that matches no feature fails the build. Compare the Lens with the effect disabled in a copy of your Unity project, including any gameplay that reads the pass output.

### Include types used by AssetBundles

Choose the top-level text file in **Scenes and code → AssetBundle manifest**. For a folder named `Bundles`, choose `Bundles.manifest`. Leave the member manifests next to it. The compiler reads the scripts and physics classes used by prefabs outside the build scenes. In code set `BuildOptions.assetBundleManifestPath`. The batch option is `-polyAssetBundleManifest Builds/Bundles/Bundles.manifest`. [Set up a bundle and check the loaded prefab](AssetBundles.md#keep-scripts-and-physics-in-the-player).

### Use Unity build callbacks

Turn on **Unity build callbacks** for projects that generate assets during a build or depend on serialized registration order. Save all open scenes, select an installed desktop target and export from Edit Mode. For batch builds use `-polyRunUnityBuild true`. In C# set `BuildOptions.runUnityBuild = true`. This setting is off by default.

Unity reuses unchanged scenes in an incremental player build and can [skip their scene callbacks](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Build.IProcessSceneWithReport.html). To capture generated assets consistently, this option requests a [clean build](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/BuildOptions.CleanBuildCache.html). Unity recompiles the player scripts and rebuilds cached player data. Allow time and disk space for that step. Installed build processors can change project assets. PolySpecs checks that Unity processed every requested scene and removes the temporary player after capture. Leave **Unity build callbacks** off for quick exports that only need the current Editor state.

Check `playerPrepared`, `playerRankedScripts` and `playerRankedPhysics` in the build report. The reader supports uncompressed desktop scenes in serialized formats 22 and 26, including the tested Unity 6.2 and 6.7 macOS players. A Lens uses the registration order extracted from that build. The desktop player stays on the build machine.

If the report includes PS350, check the scene path, duplicate roots and any hierarchy changes made by build processors. Components that cannot be identified keep their default order. A partial match in a 2D physics scene keeps the [whole scene’s 2D registration order](Physics.md#match-a-desktop-player) together.

### Check the saved scene order

Save your scene and prefab changes before exporting. In Unity 6.7, PolySpecs uses the saved object identities to order scene roots, scripts and physics components. Two instances of the same prefab get separate ranks. Explicit script priorities come first. Use `sceneRankedScripts` and `sceneRankedPhysics` in the build report to check how many registrations came from saved identities. Prepared player matches take precedence and have separate counts.

For 2D physics, the bodies, colliders and joints of a scene need one consistent order. If the exporter cannot identify all of them, it retains the Editor order for that scene. Unsaved objects and ambiguous identities can trigger this fallback. [Compare the same initial pose](Physics.md#match-a-desktop-player) before testing a joint chain or a stack. Set [Script Execution Order](https://docs.unity3d.com/6000.7/Documentation/Manual/script-execution-order.html) for dependencies between script types. Keep shared random draws and initialization in a single owner if the order of two instances matters to gameplay.

### Reuse a desktop player across exports

Use `LensBuild.PreparePlayer` when several Lenses come from the same game. For example, a font atlas may depend on text in another level. Prepare the scenes in the same order as the desktop game so Unity runs the build processors with that context. Each Lens includes the active scene plus the additional scenes and assets you select.

This Editor script exports two texture budgets from the same saved scene. Each gets its own size and signature checks. Keep **Include build scenes** off for single-level packages.

```csharp
using System;
using PolySpecs.Editor;
using UnityEngine.SceneManagement;

public static class TextureVariants
{
    public static void Build()
    {
        var scene = SceneManager.GetActiveScene().path;
        var options = new PolySpecs.Editor.BuildOptions {
            packageId = "dev.example.islands",
            version = "1.0.0",
            fitTextures = false
        };
        using var player = LensBuild.PreparePlayer(new[] { scene }, options);
        options.preparedPlayer = player;
        foreach (int side in new[] { 256, 512 }) {
            options.textureLimit = side;
            var output = $"Builds/Islands-{side}-{Guid.NewGuid():N}";
            var report = LensBuild.Build(output, options);
            if (!report.accepted || !report.signatureVerified)
                throw new InvalidOperationException(report.ToJson());
        }
    }
}
```

For a multi-level game, replace the array with all saved scene paths under `Assets/` in player order. Open each level in turn inside the same synchronous Editor operation. Check `preparedSceneCount` to verify how many scenes Unity processed. This count describes the desktop build, so it can exceed the number of scenes in the Lens.

Use a fresh preparation after editing a scene, changing a dependency, switching targets or altering build settings. PS480 means the snapshot cannot be used for this export. The `using` scope releases retained assets even when an export fails. Never store a prepared player across Editor sessions.

## Reduce the largest contributions

1. Exclude tooling, disabled alternatives and debug art you do not need. Use PolyIgnore on an entire branch. Check references from retained scripts.
2. Share meshes and textures. The exporter deduplicates identical data, uses quantized vertex attributes and limits texture dimensions. Reduce triangles at the source if geometry dominates.
3. Inspect the [audio settings](Audio.md#fit-a-soundtrack). Try Balanced to keep stereo or Compact to mix down to mono. Check sound levels and cue timing.
4. Use **Build SPK**. If a signed attempt exceeds the budget, Adaptive can try smaller audio files. Automatic texture fitting can reduce the texture limit down to 64 pixels for normal Editor profiles. The source assets in Unity stay intact. Check the final limit in the report. Strict mode treats warnings as errors and skips retries.

### Local assets

Use [local Addressables or Resources](LocalAssets.md) for data and prefabs loaded by script. Literal keys are detected automatically. If you compute keys or enumerate the catalog, use **Addressable keys** to narrow the [set of assets that ships](LocalAssets.md#choose-what-ships). Leaving the list empty includes every eligible entry for those lookups. Review each Resources.LoadAll folder for assets that add size without affecting play.

### Scene data and memory

For [runtime images](Sprites.md), keep **Include native module** enabled. Only scenes reaching image conversion, atlas packing or compression need the image library. Count the decoded texture and mip levels in the runtime memory budget.

Keep the generated project together. For a large scene, `Assets/PolyScene.json` contains the same data as the export folder’s `scene.json`. The Lens reads it once from the signed package. Small scenes can store this data in `Bridge.js`. You do not need a server for either layout.

The 25 MB cap applies to the packaged Lens. A compressed file can expand to many times its size during play. Check transitions on the glasses with both levels at their busiest. Unload additive scenes you no longer need and reserve `DontDestroyOnLoad` for objects you need in the next scene.

### Navigation size

A scene with a baked surface stores walkable triangles and omits the runtime builder. A project that calls a runtime build method also includes the Recast module. The current ARM64 navigation library is 72,992 bytes before packaging. Reading meshes for source collection can add more than the library itself. Compare the final SPK after replacing dense decorative renderers with simple collider proxies. See [runtime navigation](Navigation.md#build-at-runtime).

### Audio and internet access

Use **Track encoding** to choose Adaptive, Balanced, Compact or Pcm. For batch exports, set `-polyAudioEncoding Adaptive`. Inspect `sizeChecks` in the report to see what each signed attempt cost. See [Fit a soundtrack](Audio.md#fit-a-soundtrack) for rate, channel and quality settings.

Turn off **Include audio clips** for a silent test that keeps [source timing](Audio.md#keep-timing-in-a-silent-build). For a game that uses [UnityWebRequest](Requests.md), set **Web origins** to the exact destinations the game contacts, including any custom ports. Leave the list empty for local files. Configure [redirects and additional HTTP methods](Requests.md#handle-additional-methods) for each server you operate.

## Host large media separately

Leave **Content URL** blank for a self-contained build. For a game that can require internet access at launch, set it to an HTTPS directory you control. This moves eligible mesh, collider, texture and audio data into binary files. The signed SPK retains the game code, scene structure, native modules, video, small fields and an index with the size and SHA-256 of each download.

| Cost | Read this in `report.json` |
| --- | --- |
| Signed Lens, subject to the package cap | `packageBytes` |
| Download per launch, before retries and protocol overhead | `contentBytes` |
| Distinct files to host | `contentFiles` |
| SHA-256 of the corresponding `content.json` | `contentSha256` |

1. In **Standalone game**, enter a URL such as `https://cdn.example.org/orbit/v1/`. Use a lowercase host with no credentials, query or fragment. In C# use `BuildOptions.contentBaseUrl`. The batch flag is `-polyContentBaseUrl`.
2. Choose **Build SPK**. If the report has no external files, no upload is needed. Otherwise run the first command below from your Unity project with Node.js 20 or newer. Substitute your build folder and actual URL.
3. Upload **only the files inside `Content/`** to that directory. Keep each hash and `.bin` extension intact. Serve a direct HTTP 200 response with the original bytes. The server must allow the Lens to read these files without credentials. Use only assets you have permission to distribute this way.
4. Run the second command. It checks each unique remote file, rejecting redirects and incorrect sizes or digests. Keep pages for published builds available as long as those builds are in use.

```sh
tool=Packages/com.polyspecs.bridge/Tools~/content.mjs
node "$tool" Builds/Orbit
node "$tool" Builds/Orbit --check-url https://cdn.example.org/orbit/v1/
```

For a cached package, use its resolved path in place of `Packages/com.polyspecs.bridge`. The tool checks the local files against the build report. [Verify the signed SPK](#verify-the-exact-artifact) separately. The exporter does not upload files.

### Try a connected build in Simulator

For a local test, set **Content URL** to `http://127.0.0.1:19866/media/`, enable **Experimental HTTP** and rebuild. Start the server before opening the generated project in Lens Studio.

```sh
node Packages/com.polyspecs.bridge/Tools~/content.mjs Builds/Orbit --serve
```

Wait for **Ready**. The server binds to loopback and serves only listed files. Stop it with Control-C after closing the preview. A loopback build refuses to start on SPECS. Rebuild with the HTTPS address and disable experimental HTTP for device use.

The Lens fetches up to 2 MiB per request and verifies each page before applying it. Gameplay starts when all pages are ready. A missing or corrupt page gets three attempts, then **Tap to retry** resumes at that page. If it keeps failing, check the page number, response and digest in the logs. A decoding failure requires a restart. Plan for startup latency, peak memory and a fresh download on each launch. Reducing the signed file size alone cannot solve those costs.

## Verify the exact artifact

If Lens Studio returns exit code zero and reports only a recognized network manager disconnect, analytics interruption or My Lenses profile timeout, the exporter discards the attempt and retries once in a fresh directory. Check `build.retry.log` for the first attempt and `build.log` for the second. A nonzero exit, another export error or a repeated disconnect stops the build.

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

For 3D, pass `-polyPhysics3D` with `Adaptive`, `PhysX` or `Compact`. Check `report.physX` after a standalone build. Leave `-polyNative true` for dynamic bodies and joints. For a 2D project, set `-polyPhysics2D` to `Adaptive`, `Box2D`, `Accelerated` or `Compact`. For `Accelerated`, keep `-polyNative true` and check `report.nativePlanar`. [Solver selection](Physics.md) controls the code included in the SPK. Configure a [touchable panel](Panels.md#put-the-panel-within-reach) with `-polyScreenDistance 0.5 -polyScreenWidth 0 -polyScreenPoke true`. Distance accepts 0.25–5 m and width accepts 0.1–3 m. Zero requests automatic sizing or placement. Values outside these ranges fail with PS314.

To check which APIs a scene uses, [record one run](Usage.md#record-calls-in-a-running-lens) with `-polyApiUsageFrame 600`. Leave the setting at its default of `0` for a release.

## Platform resources

[Snap project settings](https://docs.lensstudio.com/publish/project-settings-and-store-listing/configuring-project-info) · [Specs NDK first build](https://docs.lensstudio.com/develop/specs-ndk/get-started/first-build)
