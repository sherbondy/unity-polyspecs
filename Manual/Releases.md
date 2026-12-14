# Current release

PolySpecs 0.29.0 includes the Unity bridge, XR integration and 18 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

[Parity benchmark v1](Benchmark.md) **75%** · 30 of 40 checks met, up 5 percentage points with local Addressables and a PICO spatial scene. Priorities are Humanoid motion, 3D Game Kit and sustained frame times on glasses.

## Choose a download

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Explore this release

- [Spawn a labeled crate](LocalAssets.md#spawn-a-labeled-crate) with Addressables. Follow a prefab and its texture into a standalone Lens, then release the instance.
- [Load local data](LocalAssets.md#read-text-and-binary-data) with a ResourceRequest. Read the imported text or use the original bytes.
- [Identify the hand behind a touch](Touch.md#identify-the-sending-hand) and [test the PICO Spatial UI room](Projects.md#pico-spatial-ui) with both hands.

Use the [Unity binding directory](https://polyspecs.dev/bindings/) to find a type by namespace. Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://polyspecs.dev/archive/) lists downloads and SHA-256 checksums by version.
