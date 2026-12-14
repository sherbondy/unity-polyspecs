# Current release

PolySpecs 0.27.0 includes the Unity bridge, XR integration and 18 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

[Parity benchmark v1](Benchmark.md) **62.5%** · 25 of 40 checks met, up 2.5 percentage points with the UI Toolkit forms test. Next priorities include transform jobs, audio and complete 3D game loops.

## Choose a download

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Explore this release

[Play Ferry Desk](Forms.md#play-ferry-desk) to enter names and seat counts, page through a ListView and switch between two USS themes. Explore the [Unity UI Toolkit bindings](https://polyspecs.dev/bindings/unityengine-uielements/) for the available fields and callbacks.

[Try Harbor Grade](RendererFeatures.md#try-harbor-grade) to change the colors of a camera texture with a URP renderer feature. [Compare 24 sampled colors](RendererFeatures.md#compare-the-colors) from Unity and Lens Studio, then animate the effect from C#.

Use the [Unity binding directory](https://polyspecs.dev/bindings/) to find a type by namespace. Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://polyspecs.dev/archive/) lists downloads and SHA-256 checksums by version.
