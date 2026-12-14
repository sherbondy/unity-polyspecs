# Current release

PolySpecs 0.26.0 includes the Unity bridge, XR integration and 17 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

## Choose a download

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Explore this release

[Try Harbor Grade](RendererFeatures.md#try-harbor-grade) to change the colors of a camera texture with a URP renderer feature. [Compare 24 sampled colors](RendererFeatures.md#compare-the-colors) from Unity and Lens Studio, then animate the effect from C#.

[Play Breakwater](Terrain.md#play-breakwater) to raise and lower banks in a harbor. The game shares a heightmap between the visible terrain and its collider. Each hand can keep [XRI focus](Controls.md#keep-focus-after-release) on a different control.

Use the [Unity binding directory](https://polyspecs.dev/bindings/) to find a type by namespace. Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://polyspecs.dev/archive/) lists downloads and SHA-256 checksums by version.
