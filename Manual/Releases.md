# Current release

PolySpecs 0.28.0 includes the Unity bridge, XR integration and 18 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

[Parity benchmark v1](Benchmark.md) **70%** · 28 of 40 checks met, up 7.5 percentage points with transform jobs, audio timing and HTTPS reads. Next priorities include asset loading, complete 3D games and sustained device tests.

## Choose a download

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Explore this release

- [Read public data over HTTPS](Requests.md) with a coroutine. Set the allowed origins and inspect error handling, timeout and cancellation.
- [Schedule transform jobs](Compute.md#move-a-group-of-transforms) with local and world poses. Test missing entries and keep callbacks independent of worker order.
- [Play overlapping effects](Audio.md), route volume through mixer groups and keep clip timing when the audio payload is omitted.

Use the [Unity binding directory](https://polyspecs.dev/bindings/) to find a type by namespace. Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://polyspecs.dev/archive/) lists downloads and SHA-256 checksums by version.
