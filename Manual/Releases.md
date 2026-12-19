# Current release

PolySpecs 0.49.0 includes the Unity bridge, XR integration and 22 editable sample scenes. Use Unity 6.7 LTS (6000.7.1f1) with URP 17.7.0, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

[Test a Unity package](Packages.md#try-a-dependency) in a standalone Lens. A prepared [Unity player](Build.md#reuse-a-desktop-player-across-exports) lets you reuse the same scene list, scripts and font assets across several exports. [Compare 84 original scenes](Packages.md#compare-the-scenes), [inspect a dynamic font](Text.md#inspect-the-font-pages) as it adds pages and check [frame times](Performance.md#compare-library-scenes) for six library examples.

[Replay a crane drop](Physics.md#replay-a-drop) in a saved scene and on an instantiated copy. The native solver uses a hinge’s local axis to orient its constraints. Both setups match Unity’s first contact step and score across 240 release times each.

## Compatibility at a glance

**82.5% of the [fixed benchmark v1](Benchmark.md)** · 33 of 40 scenarios met. 7 remain open. This score measures the listed workflows.

Top priorities include [2D physics](Physics.md#read-the-comparisons) · [Happy Harvest](Projects.md#happy-harvest) · [On-device frame times](Device.md#record-useful-evidence).

Unity 6000.7.1f1 passed 207 [Edit Mode](../Validation/edit-mode.json) and 73 [Play Mode](../Validation/play-mode.json) checks. The 22 signed [Arcade builds](../Validation/arcade.json) range from 0.94 to 2.23 MB. The benchmark also includes results from earlier Unity versions.

In the [Simulator recordings](Performance.md#compare-simulator-runs), driving and parking in Dusk Rally averaged 30.05 fps with native Box2D and 29.79 fps with script Box2D. Playing the first move in Gem Hunter Match averaged 29.97 fps. Two [Tide Bell](Tabletop.md) rounds and a restart averaged 30.08 fps with a frame p95 of 34.99 ms. All three Lightwell boards averaged 30.03 fps with a frame p95 of 35.78 ms. Of 94 short physics scenes, 48 averaged at least 30 fps. None of them kept at least 95% of frame intervals within 33.3 ms.

The [Updraft flight](Performance.md#inspect-a-flight) completed three deliveries in the Simulator. It missed the 30 fps average target at **29.01 fps** over 261 intervals. Frame p95 was 37.20 ms, above the 33.3 ms budget. Device performance remains a separate check.

The [original package scenes](Packages.md#compare-the-scenes) use Unity 6000.7.1f1 for both references. Each score includes all 84 scenes.

| Unity reference | Matched | Differed | Export blocked | No reference |
| --- | --- | --- | --- | --- |
| macOS player (Metal) | 80 / 84 (95.2%) | 2 | 1 | 1 |
| Editor Play Mode | 57 / 84 (67.9%) | 26 | 1 | 0 |

The [focused clients](Packages.md#what-ran-in-the-simulator) ran 2,627 checks across 27 programs and 23,791 measurements. A matching trace covers only the tested actions.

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

- [Compare 2D motion](Physics.md#inspect-the-2d-measurements) with the Unity desktop player and Editor. Enable [Unity build callbacks](Build.md#use-unity-build-callbacks) to capture body, collider and joint registration order.
- [Play Lightwell](Lightwell.md). Solve three circuits with a ray or fingertip, then edit a puzzle in Unity.
- [Search a grid](Compute.md#work-with-a-grid) with integer coordinates, collections and nested loops. [Inspect the first move](Performance.md#compare-simulator-runs) in Unity’s Gem Hunter Match, through the next legal move search.
- [Share one value across jobs](Compute.md#share-one-value-across-jobs). Check how `SharedStatic<T>` and Burst type hashes work in a standalone Lens and which compilation features require a managed fallback.
- [Set up short sound effects](Audio.md#keep-short-effects-responsive). Check the first press, rapid repeats and idle time between moves.

Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://github.com/sherbondy/unity-polyspecs/releases) lists published builds. Compare the file digest with the matching entry in `SHA256SUMS.txt`.
