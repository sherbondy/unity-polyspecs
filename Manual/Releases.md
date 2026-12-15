# Current release

PolySpecs 0.31.0 includes the Unity bridge, XR integration and 19 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

**77.5% of the [fixed benchmark v1](Benchmark.md)** · 31 of 40 scenarios met. The color and neighborhood filter check passes. The Happy Harvest replay reaches the crop harvest but throws script exceptions, so it remains open.

**66.7% of the [original package scenes](Packages.md#compare-the-scenes)** · 56 of 84 matched their measured Unity behavior. Another 22 ran with differences and 6 stopped at export. Five separate tests exercised installed library code across 4,680 measurements. These results describe the tested scenarios. The fraction of Unity games that will run unchanged remains unknown.

The main gaps are full-body and contact motion, generated text meshes, legacy rendering and complete game playthroughs. Hardware checks still include sustained frame times, text composition, anchors and Wi-Fi recovery.

## Choose a download

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Explore this release

- [Inspect a package](Packages.md) through its player assemblies. Compare UniTask, DOTween, Final IK, Damage Numbers Pro and TextMesh Pro results.
- [Send web requests](Requests.md) with uploads, headers, files, handlers and per-origin settings. See how to handle HEAD, OPTIONS and redirects on a server you control.
- [Edit Humanoid poses](Humanoid.md#move-a-character-at-runtime) and [schedule list-dependent work](Compute.md#schedule-bounded-work).
- [Apply Harbor Grade](RendererFeatures.md#try-harbor-grade) to a game camera. Animate the effect from C#.
- [Compare the pixels](https://polyspecs.dev/renderer-features/#compare-the-colors) in Unity and Lens Studio. Switch between the centers and edges of the same swatches in three captured frames.
- [Adapt a custom shader](RendererFeatures.md#map-a-color-shader) with a color curve or a fixed 3 × 3 filter.

Use the [Unity binding directory](https://polyspecs.dev/bindings/) to find a type by namespace. Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://polyspecs.dev/archive/) lists downloads and SHA-256 checksums by version.
