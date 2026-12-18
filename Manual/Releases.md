# Current release

PolySpecs 0.41.0 includes the Unity bridge, XR integration and 21 editable sample scenes. Use Unity 6.7 LTS (6000.7.1f1) with URP 17.7.0, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

## Compatibility at a glance

**82.5% of the [fixed benchmark v1](Benchmark.md)** · 33 of 40 scenarios met. 7 remain open. This score measures the listed workflows.

Top priorities include [2D physics](Physics.md#read-the-comparisons) · [Happy Harvest](Projects.md#happy-harvest) · [On-device frame times](Device.md#record-useful-evidence).

Unity 6000.7.1f1 passed 144 [Edit Mode](../Validation/edit-mode.json) and 71 [Play Mode](../Validation/play-mode.json) checks. The 21 signed [Arcade builds](../Validation/arcade.json) range from 0.93 to 2.09 MB. The benchmark also includes results from earlier Unity versions.

In the [Simulator recordings](Performance.md#compare-simulator-runs), driving and parking in Dusk Rally averaged 30.08 fps with native Box2D and 29.85 fps with script Box2D. Playing the first move in Gem Hunter Match averaged 28.73 fps. Of 94 short physics scenes, 48 averaged at least 30 fps. None of them kept at least 95% of frame intervals within 33.3 ms.

The [Updraft flight](Performance.md#inspect-a-flight) completed three deliveries in the Simulator. It missed the 30 fps average target at **29.01 fps** over 261 intervals. Frame p95 was 37.20 ms, above the 33.3 ms budget. Device performance remains a separate check.

The [original package scenes](Packages.md#compare-the-scenes) use Unity 6000.2.6f2 for both references. Each score includes all 84 scenes.

| Unity reference | Matched | Differed | Export blocked | No reference |
| --- | --- | --- | --- | --- |
| macOS player (Metal) | 83 / 84 (98.8%) | 0 | 0 | 1 |
| Editor Play Mode | 72 / 84 (85.7%) | 12 | 0 | 0 |

The [focused clients](Packages.md#what-ran-in-the-simulator) ran 2,145 checks across 25 programs and 19,263 measurements. A matching trace covers only the tested actions.

### Remaining checks

- Match all 54 dynamic PhysicsExamples2D scenes within 1 cm and 1° across five captures.
- Place objects on a tracked plane and restore an AR Foundation anchor after relaunch on glasses.
- Compose, edit and commit multilingual text in both uGUI and UI Toolkit on glasses.
- Harvest two items in Happy Harvest and reload inventory offline at four rates.
- Complete a 3D Game Kit checkpoint, respawn and level transition with input adaptations only.
- Finish a round and reconnect to the Editor directly over local Wi-Fi on glasses.
- Sustain 30 fps at the 95th percentile for 10 minutes each in a 2D and 3D game on SPECS.

## Choose a download

Open [GitHub Releases](https://github.com/sherbondy/unity-polyspecs/releases/latest) and expand **Assets** for the version you need. Use the named ZIPs for installation. GitHub’s source archives contain the development repository.

- [PolySpecs Arcade](Arcade.md) includes the packages and all scenes. Start with Orbit Foundry to try hand interaction.
- [Unity SDK](Install.md) includes three tarballs for an existing project. Install the bridge, XR and samples in that order.
- [API usage inspector](Usage.md#scan-a-local-project) scans local C# files and produces a report you can open in the browser.

## Read the manual offline

Extract the **polyspecs-manual** ZIP. From the folder containing `PolySpecsManual`, run this command with Python 3.

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory PolySpecsManual
```

Open `http://127.0.0.1:8000/` in your browser. Use **Search** to find a type, or open **Unity bindings** to browse by namespace. The manual includes this SDK and Arcade project, screenshots, interactive samples and comparison data. Links to Unity, Snap and earlier releases require a connection. Press **Ctrl+C** to stop the server.

## Explore this release

- [Compare 2D blend trees](Animation.md), use clip weights to trigger footsteps and queue a return animation in C#. [Cue Sheet](../Validation/simulator/cue-sheet.json) matched 1,294 Unity measurements in the Simulator, including 60 callbacks. Check closely spaced motions and project-specific binding paths.
- [Create sprites at runtime](Sprites.md) from encoded images, change vertex data and animate blend shapes. [Compare the rendered colors](Sprites.md#compare-sprite-colors) against Unity at six points in the animation.
- [Compare Simulator recordings](Performance.md#compare-simulator-runs). Inspect a move in Gem Hunter Match, switch between native and script Box2D in Dusk Rally, or look up a physics scene by name. Compare whole frames and time inside the bridge separately.
- [Choose an accelerated 2D solver](Physics.md) and [combine curved colliders](Panels.md#edit-a-combined-collider). Both solvers matched 51 of 54 dynamic scenes across all five Unity captures. The other three stay in the denominator.
- [Translate a mesh Shader Graph](Rendering.md#translate-a-mesh-shader-graph). Check face culling, color, clipping and highlights after changing a material from C#.
- [Read USS variables](Forms.md#read-custom-uss-values), check a flexible row at its minimum width and [serialize a dictionary](Objects.md#keep-a-dictionary-on-a-component) with a custom comparer.
- [Select managed script defines](Build.md#choose-a-player-profile) independently of the runtime profile. Keep the active Unity target for asset preparation.

Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://github.com/sherbondy/unity-polyspecs/releases) lists published builds. Compare the file digest with the matching entry in `SHA256SUMS.txt`.
