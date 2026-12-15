# Current release

PolySpecs 0.30.0 includes the Unity bridge, XR integration and 19 editable sample scenes. Use Unity 6000.2.6f2 with URP 17, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

[Parity benchmark v1](Benchmark.md) **77.5%** · 31 of 40 checks met, up 2.5 percentage points with Humanoid retargeting and root motion. Priorities are post-processing, the 3D Game Kit workflow and sustained frame times on glasses.

## Choose a download

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Explore this release

- [Race two walkers](Humanoid.md#race-the-walkers) in Stride Sync. Watch one Humanoid clip drive two different skeletons and compare their foot contact.
- [Set up your own Avatar](Humanoid.md#bring-your-own-character). Choose between built-in root motion and a C# `OnAnimatorMove` callback.
- [Inspect the measurements](Humanoid.md#check-the-measurements) for the Unity scene, the signed Lens and the separately installed SDK.

Use the [Unity binding directory](https://polyspecs.dev/bindings/) to find a type by namespace. Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://polyspecs.dev/archive/) lists downloads and SHA-256 checksums by version.
