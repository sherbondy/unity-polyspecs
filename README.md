# PolySpecs for Unity

Build a game in Unity and export it as a Lens for Snap SPECS. PolySpecs translates supported C# gameplay and scene data into a Lens Studio project. A standalone game runs on the glasses. For live iteration, **Play to Lens** runs your scripts in the Unity Editor and streams scene changes to a paired Lens.

[Get started](https://polyspecs.dev/start/) · [Download the SDK](https://polyspecs.dev/install/) · [Try the samples](https://polyspecs.dev/samples/) · [Unity bindings](https://polyspecs.dev/bindings/) · [Compatibility](https://polyspecs.dev/support/) · [Parity benchmark](https://polyspecs.dev/benchmark/)

<p>
  <a href="https://polyspecs.dev/samples/orbit-foundry/"><img src="docs/public/images/orbit-unity.png" width="49%" alt="Orbit Foundry in the Unity Editor"></a>
  <a href="https://polyspecs.dev/"><img src="docs/public/images/orbit-start.jpg" width="49%" alt="Orbit Foundry running in Lens Studio Preview"></a>
</p>

## Play your first scene

1. Download [PolySpecs Arcade](https://polyspecs.dev/arcade/), unzip it and add **PolySpecsArcade** in Unity Hub. Open the project with **Unity 6000.2.6f2**. If you cloned this repository, open **Playground** instead.
2. Open **Assets / PolySpecs Arcade / Orbit Foundry / Orbit Foundry.unity**. Enter Play Mode. Choose **Tools / PolySpecs / XR / Hands Simulator**, then **Right**, **Tracked** and **Ray**.
3. Aim at a planet, pinch, move it into the matching ring and release. Press **Show paths** to reveal the matches. Dock three planets to finish.

To try the game without installing Unity, [play Orbit Foundry in your browser](https://polyspecs.dev/).

## How it works

PolySpecs compiles the C# methods reachable from your scenes for a small JavaScript runtime. It bundles the assets and native modules the game uses. Lens Studio handles rendering and hand tracking, and the exported logic runs locally. [Compare the build modes](Manual/Workflow.md) and check which [gameplay tests pass in each release](Manual/Benchmark.md).

## Export to SPECS

The tested export setup uses an Apple silicon Mac, Lens Studio **5.25.2**, the **SPECS 27** simulator and Node.js **22.12+**.

1. Exit Play Mode and open **Tools / PolySpecs / Build and Preview**. Choose **Standalone game**, run **Analyze** and resolve blocking errors.
2. Choose **Build SPK**. Check the signature and byte count, then choose **Open Lens Studio**. The generated project is `Project/PolySpecs.esproj`.
3. Play the same round in the SPECS simulator. [Send the preview to glasses](https://polyspecs.dev/device/) to check hand tracking and performance.

The builder targets **23 MB** and rejects packages over **25,000,000 bytes**. [Automatic fitting](https://polyspecs.dev/build/) can reduce exported texture sizes. Some scenes need smaller assets or fewer dependencies.

## Bring your own project

For a character game, [try Stride Sync](https://polyspecs.dev/humanoid/#race-the-walkers). It uses a single walk cycle on two Humanoid Avatars and shows how to handle root motion in C#.

[Install the Unity packages](https://polyspecs.dev/install/) in this order. The samples are optional.

| Package | What it adds |
| --- | --- |
| [Bridge](Playground/Packages/com.polyspecs.bridge) | Scene export, C# translation, native modules, build checks and [Play to Lens](https://polyspecs.dev/play/) |
| [XR](Playground/Packages/com.polyspecs.xr) | [Hands and gestures](https://polyspecs.dev/hands/), XRI ray and direct interaction, UI poke and an Editor simulator |
| [Samples](Playground/Packages/com.polyspecs.samples) | Editable scenes under **Tools / PolySpecs / Samples** |

Start with a small URP scene. For a spatial game, [add a volume and hand rig](https://polyspecs.dev/author/). For a [2D game](https://polyspecs.dev/2d/), map a screen to a panel and use pointer or touch input. For UI Toolkit, [try a working form and list](https://polyspecs.dev/forms/).

**Compatibility.** PolySpecs is an independent developer preview. Standalone builds include a subset of Unity APIs and omit the Unity player and CLR. Check [your project's API usage](https://polyspecs.dev/usage/), look up the [supported features](https://polyspecs.dev/support/) and compare a full interaction in Unity and the simulator. [Validation results](https://polyspecs.dev/validation/) distinguish automated checks from [device tests](https://polyspecs.dev/validation/device/).

To spawn a prefab or read bundled files, [load local assets](Manual/LocalAssets.md). For a game with an online service, [configure UnityWebRequest](Manual/Requests.md) for the servers it contacts. You can [test clip timing](Manual/Audio.md) with audio disabled and [schedule transform updates](Manual/Compute.md#move-a-group-of-transforms) in C#.

## Check compatibility

[Inspect third-party packages](https://polyspecs.dev/packages/) with the same player code your game uses. PolySpecs tests UniTask, DOTween, Final IK, Damage Numbers Pro and TextMesh Pro without editing their source. The [scene comparison](https://polyspecs.dev/packages/#compare-the-scenes) includes export blockers and differences at each checkpoint.

The [fixed benchmark](https://polyspecs.dev/benchmark/) measures 40 scenarios across releases. Use the [current release notes](Manual/Releases.md) for the percentages, test scope and remaining work.

## Develop PolySpecs

[Build and test the bridge](CONTRIBUTING.md) · [Reproduce the checks](Validation/README.md) · [Development security](SECURITY.md) · [Release archive](https://polyspecs.dev/archive/)

[MIT](LICENSE) covers PolySpecs and its original samples. Unity, Snap and third-party dependencies retain their own terms. See [third-party notices](THIRD_PARTY_NOTICES.md).
