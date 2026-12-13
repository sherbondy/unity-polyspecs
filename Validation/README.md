# What has run

This directory separates measured tests from compatibility estimates. Results use Unity 6000.2.6f2, XRI 3.7.0, XR Hands 1.10.0, Lens Studio 5.25.2 and the SPECS 27 preview. Individual reports record different builds. Compare hashes before treating two runs as evidence for the same artifact.

## Games

[Arcade build reports](arcade.json) record seven signed SPKs, including the ARM64 native library. Each package passed the size and signature checks and ran for 60 scripted runtime frames. A Node test runs game logic without the Lens renderer. [Simulator reports](simulator) capture separate Lens Studio runs. A clean launch alone does not prove a full playthrough.

[Unity Play Mode](play-mode.json) exercised real XRI and uGUI with scripted input. The device owner ran **Orbit Foundry** and **Lantern Trail** on glasses. After a camera-relative attachment correction the tester confirmed that the latest hand interaction was working as expected. This is qualitative feedback for a development build. [Device notes](device.md) describe the repro and limits.

| Check | Recorded result | Boundary |
| --- | --- | --- |
| [SDK download](simulator/kit-install.json) | Rebuilt Orbit Foundry from three local 0.1.0 tarballs in a separate project. A verified 320,128-byte SPK and 60 Lens Studio frames | macOS Editor plus Lens Studio Simulator with native helpers |
| [Play to Lens](play-to-lens.json) | Three drops, resync and reset in Lens Studio | Unity Play Mode over an encrypted local link |
| [Physical live game](play-to-device.json) | Orbit Foundry win and reset | One WSS tunnel run, user reported lag on the original pointers |
| [Updated player on SPECS](play-to-device-local.json) | 3/3 with three grabs, paths toggled, both pointers and planet reported responsive | One physical session over WSS with local hand drawing |
| [Local hand presentation](live-hands.json) | 64 alternating tip and ray positions, then tracking loss | Injected motion in Studio. No physical latency measurement. |
| [Moving head](simulator/world-hands.json) | Both hands, 32 frames, under 0.1 mm round-trip error | Injected local poses in the simulator. No sensor accuracy claim. |
| [Curl and orientation](hand-shapes.json) | 6,400 values across 256 hand frames, zero decision differences | Synthetic poses, configured calibration and thresholds |
| [Geometry](geometry.json) | 1,440 rays and 1,048 contact comparisons, no classification disagreements | Sampled supported shapes. Full dynamics can diverge. |
| [Animation](animation.json) | 200 frames, including 40 blend frames, no state differences | Selected controller, parameters and tracks |
| [Skin](skinning.json) | 8,925 vertex comparisons over 25 poses, maximum error below 0.000006 world units | One six-joint fixture compared with BakeMesh |
| [Controller behaviour](behaviours.json) | 35 isolated C# files from 17 projects matched across 120 frames and 101 fixed steps | Selected public fields and trajectories. Surrounding projects excluded. |
| [Numeric scenes](matrix.json) | 426 fixtures from 31 projects passed structural, packaging and logic smoke checks | Numeric transforms, built-in shapes and physics data only |
| [Data-only scenes](raw.json) | 27 scenes from three projects passed the same stages | Restricted serialized scenes and replacement materials, no application logic |

The [project inventory](survey.json) records lexical matches in 41 [pinned repositories](projects.lock.json). [Scene inventory](scenes.json) records serialized dependencies. These are migration aids. No coverage percentage or full-game claim can be inferred from them. See [compatibility](../Manual/Compatibility.md).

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

Open **Playground**. In **Window / General / Test Runner**, select PlayMode and run **PolySpecs.Checks**. Save any work before running Editor probes. The files under [Editor](Editor) are Unity Pipeline C# scripts with top-level statements. They run in the Editor scripting context. Keep them outside Assets. `BuildArcade.cs` opens each saved scene and restores the original. Then run `node tools/arcade.mjs` to check signed output and the emitted runtime. Use `--write` only to replace the checked-in example data and reports after reviewing results.

Use `GeometryTrials.cs` with `node tools/geometry.mjs`, `SkinTrials.cs` with `node tools/skin.mjs`, and `AnimationTrials.cs` with `node tools/animation.mjs`. These require the latest local build folders. Lens Studio automation requires a local project and Studio integration. Never check in an automation token.

## Third-party trials

1. Review each upstream license and pin. `python3 tools/upstream.py Pico-Developer/Unity-Spatial-Samples-ForProjectSwan` fetches one sparse pinned source. Omit the repository argument for the full set. `python3 tools/survey.py` inventories the checkouts.
2. Use `python3 tools/fixtures.py` for filtered, numeric data. Keep the resulting sandbox outside packages. The Editor probes `VerifyPrimitives.cs` and `VerifyScenes.cs` run in a separate disposable project under `.work/SampleLab` with the PolySpecs packages installed. See their guards for input requirements. Run `node tools/matrix.mjs` on the results.
3. Only after reviewing the [exact scripts](behaviours.lock.json), run `python3 tools/behaviours.py` with that disposable project closed. Open it to compile, decline automatic edits to those scripts and use `--check` to verify hashes again. The `VerifyBehaviours.cs` probe and `node tools/behaviours.mjs` compare recorded output. Do not distribute upstream source, generated code or assets as part of a PolySpecs package.
