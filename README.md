# PolySpecs for Unity

Build a game in Unity and export it as a Lens for Snap SPECS. PolySpecs translates supported C# gameplay and scene data into a Lens Studio project. A standalone game runs on the glasses. For live iteration, **Play to Lens** runs your scripts in the Unity Editor and streams scene changes to a paired Lens.

[Get started](Manual/Start.md) · [Download on GitHub](https://github.com/sherbondy/unity-polyspecs/releases/latest) · [Try the samples](Manual/Arcade.md) · [Compatibility](Manual/Compatibility.md) · [Release benchmark](Manual/Releases.md#compatibility-at-a-glance)

<p>
  <a href="Manual/Start.md"><img src="docs/public/images/orbit-unity.png" width="49%" alt="Orbit Foundry in the Unity Editor"></a>
  <a href="Manual/Start.md"><img src="docs/public/images/orbit-start.jpg" width="49%" alt="Orbit Foundry running in Lens Studio Preview"></a>
</p>

## Play your first scene

1. Download the **polyspecs-arcade** ZIP from the [latest release](https://github.com/sherbondy/unity-polyspecs/releases/latest), unzip it and add **PolySpecsArcade** in Unity Hub. Open the project with **Unity 6.7 LTS (6000.7.1f1)**. If you cloned this repository, open **Playground** instead.
2. Open **Assets / PolySpecs Arcade / Orbit Foundry / Orbit Foundry.unity**. Enter Play Mode. Choose **Tools / PolySpecs / XR / Hands Simulator**, then **Right**, **Tracked** and **Ray**.
3. Aim at a planet, pinch, move it into the matching ring and release. Press **Show paths** to reveal the matches. Dock three planets to finish.

To try the game without installing Unity, [play Orbit Foundry in your browser](https://polyspecs.dev/).

For a game you can place in the room, [try Tide Bell](Manual/Tabletop.md). Start on a practice board, then use AR Foundation to detect a tabletop and save an anchor. Verify the saved location on glasses.

## How it works

PolySpecs compiles the C# methods reachable from your scenes for a small JavaScript runtime. It bundles the assets and native modules the game uses. Lens Studio handles rendering and hand tracking, and the exported logic runs locally. [Compare the build modes](Manual/Workflow.md) and check which [gameplay tests pass in each release](Manual/Benchmark.md).

## Export to SPECS

The tested export setup uses an Apple silicon Mac, Lens Studio **5.25.2**, the **SPECS 27** simulator and Node.js **22.12+**.

1. Exit Play Mode and open **Tools / PolySpecs / Build and Preview**. Choose **Standalone game**, run **Analyze** and resolve blocking errors.
2. Choose **Build SPK**. Check the signature and byte count, then choose **Open Lens Studio**. The generated project is `Project/PolySpecs.esproj`.
3. Play the same round in the SPECS simulator. [Send the preview to glasses](Manual/Device.md) to check hand tracking and performance.

The builder targets **23 MB** and rejects packages over **25,000,000 bytes**. [Automatic fitting](Manual/Build.md) can reduce exported texture sizes. Some scenes need smaller assets or fewer dependencies.

## Read the full manual

[Browse the manual](https://polyspecs.dev/start/) and [search Unity bindings](https://polyspecs.dev/bindings/) online.

Download the **polyspecs-manual** ZIP from the [same release](https://github.com/sherbondy/unity-polyspecs/releases) as your SDK. It includes the searchable Unity binding directory, sample walkthroughs and interactive comparisons. [Serve it locally](Manual/Releases.md#read-the-manual-offline) or open the [guides on GitHub](Manual).

## Bring your own project

[Install the Unity packages](Manual/Install.md) in this order. The samples are optional.

| Package | What it adds |
| --- | --- |
| [Bridge](Playground/Packages/com.polyspecs.bridge) | Scene export, C# translation, native modules, build checks and [Play to Lens](Manual/Player.md) |
| [XR](Playground/Packages/com.polyspecs.xr) | [Hands and gestures](Manual/Hands.md), XRI ray and direct interaction, UI poke and an Editor simulator |
| [Samples](Playground/Packages/com.polyspecs.samples) | Editable scenes under **Tools / PolySpecs / Samples** |

Start with a small URP scene. For a spatial game, [add a volume and hand rig](Manual/Author.md). For a [2D game](Manual/Panels.md), map a screen to a panel and use pointer or touch input. For UI Toolkit, [try a working form and list](Manual/Forms.md).

### Check compatibility

PolySpecs is an independent developer preview. Standalone builds use a subset of Unity APIs. They run without a Unity player or CLR.

1. [Scan your scripts](Manual/Usage.md#scan-a-local-project) and analyze a scene. Open [Unity API coverage](https://polyspecs.dev/engine/), choose **Open report** and select the export’s `report.json`. Your browser checks the exact overloads against recorded calls and keeps your file local.
2. [Look up a dependency](https://polyspecs.dev/packages/#look-up-a-dependency) used by UniTask, DOTween, Final IK, Damage Numbers Pro or TextMesh Pro. An executed method is evidence for one code path. Test your own package versions, settings and scenes.
3. [Measure a full interaction](Manual/Performance.md#compare-simulator-runs) in the Unity player and Lens Studio. Aim for **30 fps or faster** with 95% of frames within 33.33 ms. [Inspect individual frames](https://polyspecs.dev/projects/#check-the-preview-limit) at both preview limits. Repeat the interaction [on SPECS](Manual/Device.md) to verify tracking and sustained performance.

See the [feature matrix](Manual/Compatibility.md), the [40-scenario benchmark](Manual/Benchmark.md) and [release notes](Manual/Releases.md) for what passed and what still needs work.

### Find a working example

| If your game uses | Start here | Compare in the browser |
| --- | --- | --- |
| XR hands and XRI | [Grab, insert and release](Manual/Stations.md) · [Line and reticle](Manual/Rig.md#check-a-line-and-reticle) | [Follow the hands](https://polyspecs.dev/xr-examples/#follow-the-hands) · [Trace a poke](https://polyspecs.dev/hands/#trace-a-poke) |
| Text entry | [Choose a mobile script target](Manual/Build.md#use-a-mobile-keyboard-branch) | [Compare submit and cancel](https://polyspecs.dev/build/#trace-a-keyboard-edit) |
| Screen input | [Hand rays as touches](Manual/Touch.md#run-the-unity-touch-samples) | [Follow two touches](https://polyspecs.dev/input/#follow-two-touches) |
| UI Toolkit | [Build a form and list](Manual/Forms.md) · [Localize artwork](Manual/Elements.md#localize-artwork-and-item-lists) | [Inspect a grid](https://polyspecs.dev/elements/#inspect-the-grid) · [Compare filters](https://polyspecs.dev/toolkit/#compare-panel-filters) |
| 2D gameplay | [Gem Hunter Match](Manual/Projects.md#gem-hunter-match) · [Sprites](Manual/Sprites.md) | [Pinball](https://polyspecs.dev/physics-core-2d/#compare-pinball) · [Tilemap games](https://polyspecs.dev/projects/#compare-a-game-input) |
| 3D animation | [Animator](Manual/Animation.md) · [Timeline](Manual/Playables.md#inspect-a-timeline) | [Compare a jump](https://polyspecs.dev/animation/#compare-a-jump) |
| URP | [Renderer features](Manual/RendererFeatures.md) | [Split a camera image](https://polyspecs.dev/renderer-features/#split-a-camera-image) · [Camera passes](https://polyspecs.dev/renderer-features/#compare-camera-passes) |
| Compute shaders | [Dispatch a kernel](Manual/GPU.md) | [Compare heatmaps](https://polyspecs.dev/gpu/#inspect-a-compute-heatmap) |
| Jobs and navigation | [AI Navigation](Manual/Navigation.md) | [Find the nearest target](https://polyspecs.dev/jobs/#find-the-nearest-target) |

For a larger project, [check scene transitions](Manual/Projects.md#test-a-large-3d-project), [bundle local assets](Manual/LocalAssets.md) and [declare the servers your game contacts](Manual/Requests.md).

## Develop PolySpecs

[Build and test the bridge](CONTRIBUTING.md) · [Reproduce the checks](Validation/README.md) · [Development security](SECURITY.md) · [Release archive](https://github.com/sherbondy/unity-polyspecs/releases)

[MIT](LICENSE) covers PolySpecs and its original samples. Unity, Snap and third-party dependencies retain their own terms. See [third-party notices](THIRD_PARTY_NOTICES.md).
