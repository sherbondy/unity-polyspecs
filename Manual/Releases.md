# Current release

PolySpecs 0.32.0 includes the Unity bridge, XR integration and 19 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

## Compatibility at a glance

**77.5% of the [fixed benchmark v1](Benchmark.md)** · 31 of 40 scenarios met. 9 remain open. This score measures the listed workflows.

Top priorities include [2D physics](https://polyspecs.dev/benchmark/#check-box) · [Happy Harvest](https://polyspecs.dev/benchmark/#check-farm) · [On-device frame times](https://polyspecs.dev/benchmark/#check-sustained).

The [original package scenes](Packages.md#compare-the-scenes) have a separate score for each Unity reference. Both counts include every scene in the catalog.

| Unity reference | Matched | Differed | Export blocked | No reference |
| --- | --- | --- | --- | --- |
| macOS player (Metal) | 83 / 84 (98.8%) | 0 | 0 | 1 |
| Editor Play Mode | 69 / 84 (82.1%) | 15 | 0 | 0 |

The [focused clients](Packages.md#what-ran-in-the-simulator) ran 2,145 checks across 25 programs and 19,263 measurements. A matching trace covers only the tested actions.

## Choose a download

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Explore this release

- [Run an existing dependency](Packages.md) and check the [exact API usage](Usage.md#read-runtime-evidence) of compiled and executed code.
- [Send web requests](Requests.md), upload data and [load AssetBundles](AssetBundles.md). Use the same-origin endpoint when you need HEAD, OPTIONS or per-hop redirect handling.
- [Await the next round](Async.md), [run a compute kernel](GPU.md) or [call a portable native plugin](NativePlugins.md).
- [Build controls at runtime](Text.md#build-controls-at-runtime) and [inspect Humanoid poses](Humanoid.md#move-a-character-at-runtime).

Use the [Unity binding directory](https://polyspecs.dev/bindings/) to find a type by namespace. Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://polyspecs.dev/archive/) lists downloads and SHA-256 checksums by version.
