# What has run

This directory separates measured tests from compatibility estimates. Results use Unity 6000.2.6f2, XRI 3.7.0, XR Hands 1.10.0, Lens Studio 5.25.2 and the SPECS 27 preview. Individual reports record different builds. Compare hashes before treating two runs as evidence for the same artifact.

## Games

[Arcade build reports](arcade.json) record eight signed SPKs, including the ARM64 native library. Each package passed the size and signature checks and ran for 60 scripted runtime frames. A Node test runs game logic without the Lens renderer. [Simulator reports](simulator) capture separate Lens Studio runs. A clean launch alone does not prove a full playthrough.

[Unity Play Mode](play-mode.json) exercised real XRI and uGUI with scripted input. The device owner ran **Orbit Foundry** and **Lantern Trail** on glasses. After a camera-relative attachment correction the tester confirmed that the latest hand interaction was working as expected. This is qualitative feedback for a development build. [Device notes](device.md) describe the repro and limits.

| Check | Recorded result | Boundary |
| --- | --- | --- |
| [Editor policy](edit-mode.json) | 17 checks including budget clamps, panel configuration, graph compilation and effect capture | Package test assembly in Unity Edit Mode |
| [SDK download](simulator/kit-install.json) | Rebuilt Orbit Foundry, [Beacon Atlas](simulator/kit-beacon.json) and [Hand Lab](simulator/kit-hands.json) from three local 0.7.0 tarballs in a separate project. Verified all three signed SPKs and 60 Lens Studio frames each. Follow the links for sizes and digests | macOS Editor plus Lens Studio Simulator with native helpers |
| [Starter project](starter.json) | Clean extraction, all eight scenes, zero missing scripts, broken component references or analyzer diagnostics. [Orbit Foundry](simulator/kit-starter.json) exported and passed the signature check | Embedded packages. Fresh Unity import and 60 Lens Studio frames |
| [Input actions](simulator/inputs.json) | Generated bindings, phases, control reads and release. An offline check compares 22 actions at 15 sample states with Unity | Synthetic sources. Bluetooth, motor output and physical eye gaze remain unverified |
| [Curved ray](simulator/rays.json) | Nine Play Mode paths and six first hits checked offline. Lens Studio ran the C# ray probe | Static floor, separate sampled reference frames |
| [XRI manipulation](simulator/manipulation.json) | Axis changes, simulated haptic request and release. 400 offline comparisons across five rates | Selected transformer operations |
| [XRI follow](simulator/follow.json) | Menu and stabilization checks. 84 offline comparisons of world and local poses | Captured stabilizer math and synthetic input |
| [Standalone text entry](simulator/keyboard.json) | Actual Lens Studio keyboard simulation, one submitted code | [Separate full-round trace](simulator/beacon-trace.json) uses injected text events |
| [Live text entry](live-ui.json) | 3/3, Replay and a row drag with two paired Studio previews | No physical keyboard test |
| [Play to Lens](play-to-lens.json) | Three drops, resync and reset in Lens Studio | Unity Play Mode over an encrypted local link |
| [Physical live game](play-to-device.json) | Orbit Foundry win and reset | One WSS tunnel run, user reported lag on the original pointers |
| [Updated player on SPECS](play-to-device-local.json) | 3/3 with three grabs, paths toggled, both pointers and planet reported responsive | One physical session over WSS with local hand drawing |
| [Local hand presentation](live-hands.json) | 64 alternating tip and ray positions, then tracking loss | Injected motion in Studio. No physical latency measurement. |
| [Moving head](simulator/world-hands.json) | Both hands, 32 frames, under 0.1 mm round-trip error | Injected local poses in the simulator. No sensor accuracy claim. |
| [Articulated Hand Lab](simulator/hand-lab-skin.json) | 2,236 joint transforms, visual tracking loss and return | Synthetic motion in Lens Studio. Both mirrored meshes have closed, consistently wound surfaces. |
| [XR Hands meshes](hand-skin.json) | 64,640 vertex comparisons across 40 poses. 1.25331 mm RMS from 21 input positions | CPU skinning against Unity BakeMesh, synthetic poses only |
| [Simulator poses](hand-simulation.json) | 3,328 poses in 128 frames | Alignment of C# and JavaScript reconstruction |
| [HandVisualizer](simulator/xr-hand-visualizer-clean.json) and [Gestures](simulator/xr-gestures-clean.json) | Stock sample launches and separate [visualizer](simulator/xr-hand-visualizer.json) and [gesture](simulator/xr-gestures.json) tracking runs | Unity XR Hands 1.10. [Hardware observations](device.md) cover different builds. |
| [Curl and orientation](hand-shapes.json) | 6,400 values across 256 hand frames, zero decision differences | Synthetic poses, configured calibration and thresholds |
| [Geometry](geometry.json) | 1,440 rays and 1,048 contact comparisons, no classification disagreements | Sampled supported shapes. Full dynamics can diverge. |
| [Animation](animation.json) | 200 frames, including 40 blend frames, no state differences | Selected controller, parameters and tracks |
| [Skin](skinning.json) | 8,925 vertex comparisons over 25 poses, maximum error below 0.000006 world units | One six-joint fixture compared with BakeMesh |
| [Controller behaviour](behaviours.json) | 35 isolated C# files from 17 projects matched across 120 frames and 101 fixed steps | Selected public fields and trajectories. Surrounding projects excluded. |
| [Numeric scenes](matrix.json) | 426 fixtures from 31 projects passed structural, packaging and logic smoke checks | Numeric transforms, built-in shapes and physics data only |
| [Data-only scenes](raw.json) | 27 scenes from three projects passed the same stages | Restricted serialized scenes and replacement materials, no application logic |

The [project inventory](survey.json) records lexical matches in 41 [pinned repositories](projects.lock.json). [Scene inventory](scenes.json) records serialized dependencies. These are migration aids. No coverage percentage or full-game claim can be inferred from them. See [compatibility](../Manual/Compatibility.md).

## Check the project download

Unzip the starter into a new directory. Open **PolySpecsArcade** in Unity and run [CheckStarter.cs](Editor/CheckStarter.cs) with Unity Pipeline in Edit Mode. The script checks the three embedded packages, traverses serialized component references on active and inactive objects and analyzes every scene with warnings treated as errors. Export Orbit Foundry, open the generated project in Lens Studio and run `node tools/accept.mjs <path-to-Project> kit-starter "world attachments"`. This checks the associated SPK separately from the simulator run.

The site build uses [an allowlist and input fingerprints](../tools/starter.py) to exclude Unity caches, private players and unreviewed files. Inspect changes before updating [the fingerprints](../tools/starter-files.json) with `python3 tools/starter.py --fingerprints`.

## Repeat local checks

Use Node.js 22.12+, Python 3.10+, CMake and a C++20 compiler at the repository root.

```sh
npm ci
npm test
python3 tools/pack.py
cmake -S Playground/Packages/com.polyspecs.bridge/Native~ -B .work/native-tests
cmake --build .work/native-tests
ctest --test-dir .work/native-tests --output-on-failure
```

For device and macOS simulator binaries set `SPECS_NDK` to the directory containing the toolchain files and run `sh Playground/Packages/com.polyspecs.bridge/Native~/build.sh`. Compare the resulting libraries to `Native~/prebuilt` before updating them.

For a keyboard round trip, open Beacon Atlas in Play Mode with a **private** host built with XR text input enabled. Restrict the host to loopback. Run `node tools/live-check.mjs <private-player-project> keyboard` against your own local output. The harness runs generated code in Node, simulates a right-hand poke and keyboard driver, checks validation and replay, and rejects a full scene refresh during typing. For the native keyboard simulation follow the [UI guide](../Manual/Text.md). To regenerate the navigation fixture, run `SelectionTrials.cs`. Check the C# result, then copy only `scene.json` and `methods.js` from the directory listed in `Playground/Builds/latest-selection.txt` into `Validation/Fixtures/selection`.

Open **Playground**. In **Window / General / Test Runner**, select PlayMode and run **PolySpecs.Checks**. Save any work before running Editor probes. The files under [Editor](Editor) are Unity Pipeline C# scripts with top-level statements. They run in the Editor scripting context. Keep them outside Assets. `BuildArcade.cs` opens each saved scene and restores the original. Then run `node tools/arcade.mjs` to check signed output and the emitted runtime. Use `--write` only to replace the checked-in example data and reports after reviewing results.

Use `GeometryTrials.cs` with `node tools/geometry.mjs`, `SkinTrials.cs` with `node tools/skin.mjs`, and `AnimationTrials.cs` with `node tools/animation.mjs`. These require the latest local build folders. Lens Studio automation requires a local project and Studio integration. Never check in an automation token.

## Original Unity scenes

[Scene audits](sample-audits.json) record zero blocking standalone diagnostics across 15 scenes. All have warnings. The six XR package demos and both 2D games also passed signed builds and 60-frame Lens Studio startup. Each simulator report includes a signed SPK digest and script hash. The warning count in simulator output refers to runtime log messages. Read the audit for Editor diagnostics.

| Original sample | Launch | Additional evidence |
| --- | --- | --- |
| XR Hands | [Visualizer](simulator/xr-visualizer.json), [Gestures](simulator/xr-gestures.json) | [Joint motion](simulator/xr-hand-visualizer.json) and [tracking loss](simulator/xr-gestures-poses.json) trials |
| XRI Starter Assets | [Launch](simulator/xr-start.json) | [Far grab, property block and release](simulator/xr-start-input.json) |
| XRI Hands Interaction | [Launch](simulator/xr-hands.json) | [Video timeline and seek](simulator/xr-hands-input.json) |
| XRI World Space UI | [Launch](simulator/xr-ui.json) | [Poke, drag, dropdown and dynamic panel dismissal](simulator/xr-ui-input.json) |
| XRI Spatial Keyboard | [Launch](simulator/xr-keys.json) | [Far focus and 11 edits](simulator/xr-keys-input.json) |
| Gem Hunter Match | [Five scenes](simulator/gem-scenes.json) | [One swipe in Lens Studio](simulator/gem-swipe.json), [three wins and replays offline](board.json) |
| Happy Harvest | [Four scenes](simulator/harvest-scenes.json) | [Two items harvested in Lens Studio](simulator/harvest-walk.json), [inventory and reload offline](farm.json) |

In 0.5.0, two early launches of the full XRI Hands Interaction Demo reached a Lens reset but timed out before the Simulator reported startup. The same signed build subsequently passed multiple launches, including a fresh project switch. The cause remains unconfirmed. The injected interaction trace also passed separately.

Use [BuildSamplesXR](Editor/BuildSamplesXR.cs) and [BuildSamples2D](Editor/BuildSamples2D.cs) on isolated local imports. The original launch reports have no test extension. The [input drivers](Interop/) run on separately signed copies. The offline tools use the generated JavaScript without native rendering. Run `node tools/board.mjs <gem-project>` or `node tools/farm.mjs <harvest-project>` after export. Keep private scenes and binaries outside Git.

[Terrain](simulator/terrain.json) compares 1,120 point queries after tile changes, including negative cell coordinates, negative scale, rotated maps, offsets, disabled components and an attached body. [Stencil](stencil.json) compares samples inside, outside and beyond sprite masks. [Motion](simulator/motion.json), [layout](simulator/layout.json), [blend shapes](simulator/morphs.json) and [particle buffers](simulator/drag.json) have separate focused runs.

### Dynamics, geometry and screen controls

[Physics](physics.json) compares the portable runtime to isolated Unity Edit Mode simulations. Regenerate the summary with `node tools/compare-physics.mjs --write` after running the corresponding [Editor captures](Editor). Use [the manual](../Manual/Physics.md) to inspect the inputs and limitations.

| Trial | Recorded result | Boundary |
| --- | --- | --- |
| [Mesh surfaces](simulator/surfaces.json) | 792 ray and 1,188 overlap decisions agree | Deep box correction differed by more than 2 mm or 3° on 50 of 185 hits |
| [3D sweeps](simulator/sweeps.json) | 1,620 decisions agree. 1,063 of 1,068 distances within 1 mm | Isolated sweeps, no high-speed integration test |
| [2D casts and slides](simulator/slides.json) | 1,080 cast decisions agree, one hit distance differs by more than 1 mm. 56 wall slides agree within 1 mm | Simple slide geometry |
| [Joints](simulator/joints.json) and [effectors](simulator/effectors.json) | 1,900 and 840 recorded poses within 1 mm and 1° | Purpose-built mechanisms |
| [Mutable meshes](simulator/meshes.json) | Copies, shared assets, generated geometry and custom collider shapes | Dynamic triangles, selected channels |
| [Tiled shapes](simulator/tiling.json) | 5,184 point queries across 36 cases | Auto-tiled boxes and polygons, bordered test sprite |
| [IMGUI](simulator/immediate.json) | Ray, direct touch and drag controls | Synthetic poses. The separate Play Mode test injects UI events into the control drawing code. |

#### PhysicsExamples2D

The [94-scene report](mechanisms.json) covers the OldPhysics2D folder from the pinned Unity repository. The individual scripted exports ran for 11,280 frames locally and the 12 [Simulator batches](simulator/physics-01.json) completed 5,640 frames. The larger cases took longer than the default log window. A passing batch checks finite values, scene changes and specific mesh or UI actions. It provides no minimum frame rate. In the script-free run, 39 of 54 scenes with dynamic bodies met both pose tolerances at all samples. Follow the listed exceptions when comparing your own game.

For a new local capture, use the pinned checkout in [projects.lock.json](projects.lock.json). Review its scripts first. Run `python3 tools/mechanisms.py` and `python3 tools/mechanisms.py --scripts` to stage two private projects. Keep their source, scene data, simulator captures and builds out of Git. With the bridge installed, evaluate [MechanismTrials](Editor/MechanismTrials.cs) in the data-only project, then [DynamicsTrials](Editor/DynamicsTrials.cs) and [DynamicsBundles](Editor/DynamicsBundles.cs) in the scripted one. Use [the trace](Interop/DynamicsTrace.js) and verify the 12 Simulator checkpoints and package signatures before running `node tools/compare-mechanisms.mjs --write`. The script verifies hashes and scene ordering before releasing aggregate results.

### 2D visual comparisons and editable terrain

- [Light masks](lighting.json), [normal maps](normals.json) and [shadows](shadows.json) each compare a Unity render to a separate Lens Studio capture. Run `swift tools/compare-lighting.swift` on macOS, then repeat with `--normals` and `--shadows`. Each case has 48 probe locations, 144 channel measurements and an explicit error threshold. See the fixture directories for the source images. Unmeasured pixels, visual motion and hardware costs remain open.
- The [composite trial](simulator/composite.json) compares generation timing, source identity and overlap results across 14 geometry states. The private farm check also changes one tile, compares the regenerated world-space contours to Unity and restores the original footprint.
- The [line trial](simulator/lines.json) uses seven strips with 262 vertices and 501 indices. [Node checks](../tests/lines.test.mjs) compare the Unity BakeMesh results to the portable buffers with reflected winding. The variable-width loop allows 0.00075 units of drift, other positions allow 0.00001 and colors allow one byte.
- The [noise trial](simulator/noise.json) checks buffer values and quad width with a constant remap. [Field tests](../tests/turbulence.test.mjs) compare mean and RMS speed for 133,152 particles in 24 populations. Individual trajectories and frame rate are outside that check.

Use [AuditXR.cs](Editor/AuditXR.cs) with the named Unity package samples imported into a test project. Use [Audit2D.cs](Editor/Audit2D.cs) in separate local imports of Gem Hunter Match and Happy Harvest. Run `node tools/sample-audits.mjs <xr-folder> <gem-folder> <harvest-folder>` with the resulting survey directories. Only add `--write` to update the aggregate. Keep the full reports local.

The private imports were compared with the downloaded Asset Store archives using [verify-sample-import.py](../tools/verify-sample-import.py). The comparisons matched 449 of 453 and 949 of 959 asset payloads, including all inspected scripts, scenes and prefabs. Unity changed 12 materials and two URP settings across the two imports. The Gem Hunter Match test copy also required a Level1 build settings reference repair. No third-party project content is included in the SDK.

## Third-party trials

1. Review each upstream license and pin. `python3 tools/upstream.py Pico-Developer/Unity-Spatial-Samples-ForProjectSwan` fetches one sparse pinned source. Omit the repository argument for the full set. `python3 tools/survey.py` inventories the checkouts.
2. Use `python3 tools/fixtures.py` for filtered, numeric data. Keep the resulting sandbox outside packages. The Editor probes `VerifyPrimitives.cs` and `VerifyScenes.cs` run in a separate disposable project under `.work/SampleLab` with the PolySpecs packages installed. See their guards for input requirements. Run `node tools/matrix.mjs` on the results.
3. Only after reviewing the [exact scripts](behaviours.lock.json), run `python3 tools/behaviours.py` with that disposable project closed. Open it to compile, decline automatic edits to those scripts and use `--check` to verify hashes again. The `VerifyBehaviours.cs` probe and `node tools/behaviours.mjs` compare recorded output. Do not distribute upstream source, generated code or assets as part of a PolySpecs package.
