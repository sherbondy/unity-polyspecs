# Current release

PolySpecs 0.74.0 includes the Unity bridge, XR integration and 22 editable sample scenes. Use Unity 6.7 LTS (6000.7.1f1) with URP 17.7.0, Lens Studio 5.25.2 and Node.js 22.12 or later on an Apple silicon Mac.

Use [Render Graph](RendererFeatures.md#split-a-camera-image) to split a camera image across three targets. [Compare a compute heatmap](GPU.md#inspect-a-compute-heatmap) at four resolutions. For player input, [trace two touches](Input.md#follow-two-touches) or [check an XRI line and reticle](Rig.md#check-a-line-and-reticle). In UI Toolkit, [switch artwork and list labels by locale](Elements.md#localize-artwork-and-item-lists).

[Compare signed builds](Performance.md#compare-two-players) for size, timing and behavior. [Inspect differences](Performance.md#inspect-differences) in wheel contacts, texture sampling, gradients, panel colors and legacy text vertices.

## Compatibility at a glance

**82.5% of the [fixed benchmark v1](Benchmark.md)** · 33 of 40 scenarios met. 7 remain open. This score measures the listed workflows.

Top priorities include [2D physics](Physics.md#read-the-comparisons) · [Happy Harvest](Projects.md#happy-harvest) · [On-device frame times](Device.md#record-useful-evidence).

Unity 6000.7.1f1 passed 589 [Edit Mode](../Validation/edit-mode.json) and 74 [Play Mode](../Validation/play-mode.json) checks. The 22 signed [Arcade builds](../Validation/arcade.json) range from 1.54 to 3.76 MB. The benchmark also includes results from earlier Unity versions.

**3,133 of 3,536 survey names (88.6%)** appeared in calls observed across 748 signed replays. 229 reached compiled C# bodies. 403 names have no recorded execution, including 67 without a matching public declaration. [Compare API areas](Usage.md#signed-calls-by-area) or [inspect individual names](Usage.md#explore-member-names). The totals include retained Unity 6.7 replays. Check the linked scenarios for results and limits.

**23,357 of 44,396 public engine methods (52.6%)** ran at least once across these replays. The [engine inventory](https://polyspecs.dev/engine/) counts overloads and property accessors across 66 built-in player modules. 1,039 more methods compiled without a recorded call. An observed call shows reach. The scenario tests check behavior.

The six [animation jobs](Animation.md#check-the-supplied-pose) matched 10,600 of 10,600 joint poses at 1 mm and 0.25°. Their Simulator runs averaged 50.1–56.8 fps. The [Timeline demo](Playables.md#inspect-a-timeline) matched 7,920 poses at 1 cm and 1°. It averaged 35.7 fps with a 34.40 ms frame p95.

In [Onslaught](Projects.md#start-a-wave), 8 shots and the first wave matched the Unity player over 360 updates. The Simulator averaged 44.1 fps. Across nine [AI Navigation scenes](Navigation.md#compare-the-nine-samples), 496 of 496 path search outcomes agreed. Only 305 of 496 agent positions were within 1 cm.

[Match 3](Projects.md#play-match-3) matched the Unity player at 284 checkpoints across three rounds. The hand run averaged 44.05 fps in the Simulator with a 60 fps limit. The [XR device test](Input.md#read-an-xr-hand) checked 1,560 bone reads across 48 frames of generated input.

Six [XR Examples](Stations.md#follow-the-hands) completed 65 interaction checks in 1,018 Simulator frames. The runs averaged 20.47 to 27.75 fps. The [XRI comparison](../Validation/simulator/xr-selection.json) checked 1,427 measurements against the Unity macOS player. These replays used generated input.

[Warriors](Animation.md#test-an-optimized-character) matched 144 of 144 updates. Of 83,050 sampled vertex positions, 83,050 were within 1 mm of Unity. The run averaged 26.47 fps. A separate [mesh comparison](../Validation/simulator/deformation.json) checked 5,390 measurements.

Against the **Unity macOS player**, one [Unity Playground run](Games.md#compare-the-runs) across seven levels matched 73 of 73 checkpoints. Including scene changes, it averaged 29.88 fps in the Simulator. Frame p95 was 36.62 ms. The [camera comparison](Multiplayer.md#read-the-camera-comparison) matched 69 of 69 views and selected the same camera in 69.

With [saved scene order](Physics.md#match-a-desktop-player), both Box2D solvers matched 54 of 54 scenes against the player (19,305 of 19,305 measurements per solver). The fixed benchmark scores the separate Editor comparison.

Against **Editor Play Mode** in separate [Unity Playground runs](Games.md#compare-the-runs), all 6 games matched the recorded outcomes. Motion stayed within limits at 69 of 73 checkpoints and throughout 5 games. In [PaddleGameSO](Games.md#try-paddlegameso), 2 of 3 modes matched the recorded scores. No mode matched both scores and goal timing. With the clock paused during loading, 10 goals and 26 gameplay checkpoints matched 3 Unity player runs. That [controlled run](../Validation/simulator/matchclock.json) averaged **29.75 fps**, below the 30 fps target. The 95th percentile frame took 36.34 ms. The 8 signed runs averaged 29.38 to 29.83 fps in the Simulator.

The separate **Editor** test ran all 20 [Cinemachine scenes](Multiplayer.md#compare-camera-views) for 60 frames. Camera selection matched Unity in 69 of 69 sampled views. 46 views met all pose, lens and viewport limits. 13 of 20 scenes met them at every checkpoint. These comparisons do not measure full game completion or image fidelity.

In the [Simulator recordings](Performance.md#compare-simulator-runs), driving and parking in Dusk Rally averaged 30.05 fps with native Box2D and 29.79 fps with script Box2D. Playing the first move in Gem Hunter Match averaged 30.02 fps. Two [Tide Bell](Tabletop.md) rounds and a restart averaged 30.08 fps with a frame p95 of 34.99 ms. All three Lightwell boards averaged just under 30 fps with a frame p95 of 35.93 ms. Of 94 short physics scenes, 48 averaged at least 30 fps. None of them kept at least 95% of frame intervals within 33.3 ms.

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

- [Join a local game](Multiplayer.md#join-a-local-game), [shade a UI Toolkit panel](Toolkit.md#shade-a-panel) or [reuse a pooled effect](Projects.md#reuse-an-effect-with-different-values). To check a character after seeking or rebuilding an animation graph, [replay a movement](Animation.md#replay-a-movement).
- [Play Workshop Pinball](PhysicsCore.md#play-workshop) from Unity’s Physics Examples, [step a physics world from C#](PhysicsCore.md#step-a-world-from-c) or [check an engine overload](https://polyspecs.dev/engine/).
- [Run Unity’s Input System samples](Input.md#run-the-unity-input-samples), [gate a grab with an XRI filter](Rig.md#gate-selection-with-c-filters) or [navigate a UI Toolkit menu](Toolkit.md#navigate-without-a-pointer). For in-game screens, [swap a panel’s render target](Toolkit.md#display-a-panel-on-a-mesh) or [capture a photo in the same tick](Cameras.md#read-a-camera-image-in-the-same-tick).
- [Compare camera passes](RendererFeatures.md#compare-camera-passes) from Unity and Lens Studio. See which targets appear through a wall, then animate a full-screen effect and inspect the recorded colors.
- [Crossfade two clips](Playables.md#crossfade-two-sounds), [cue sound on a Timeline](Playables.md#cue-sound-on-a-timeline) or [play Unity’s Match 3 example](Projects.md#play-match-3) with a fingertip or a pinch ray. Use the [API measurements](Performance.md#check-a-unity-api) to check individual results and numerical tolerances.
- [Drive two cars](Multiplayer.md#drive-two-cars) with independent steering and braking. Pair devices with PlayerInputManager and compare split-screen cameras.
- [Compare 2D motion](Physics.md#inspect-the-2d-measurements) with the Unity desktop player and Editor. Enable [Unity build callbacks](Build.md#use-unity-build-callbacks) to capture body, collider and joint registration order.
- [Play Lightwell](Lightwell.md). Solve three circuits with a ray or fingertip, then edit a puzzle in Unity.
- [Search a grid](Compute.md#work-with-a-grid) with integer coordinates, collections and nested loops. [Inspect the first move](Performance.md#compare-simulator-runs) in Unity’s Gem Hunter Match, through the next legal move search.
- [Share one value across jobs](Compute.md#share-one-value-across-jobs). Check how `SharedStatic<T>` and Burst type hashes work in a standalone Lens and which compilation features require a managed fallback.
- [Set up short sound effects](Audio.md#keep-short-effects-responsive). Check the first press, rapid repeats and idle time between moves.

Check [feature coverage](Compatibility.md) and [sample results](../Validation/README.md) before adapting a project.

## Match an existing project

Use the same release for all installed PolySpecs packages. Rebuild your standalone Lens and any private Play to Lens host after changing package versions. The [release archive](https://github.com/sherbondy/unity-polyspecs/releases) lists published builds. Compare the file digest with the matching entry in `SHA256SUMS.txt`.
