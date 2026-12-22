# Verify Physics Core 2D

[Play the examples](../Manual/PhysicsCore.md) or inspect [which Unity 6.7 methods ran](https://polyspecs.dev/engine/). The public receipts store numbers, source digests, package digests and a sampled pixel summary. Game code and assets for the external examples stay with the upstream projects.

## Recheck recorded results

Use Node 22.12 or later and Python 3 from the repository root.

```sh
node --test tests/physics-core.test.mjs tests/binding-evidence67.test.mjs
python3 -B tools/binding-evidence67.py
```

The checks read the player and Lens results separately. A replay needs a verified package, an active native module, a completed input trace and matching observer sources. The checks reject missing frames, nonfinite values, changed contacts or input, out-of-range motion errors, incomplete visits, missing layers and empty images. They validate the published comparison data. To recheck a signature, retain the original local SPK.

## Build the solver on the host

Use CMake, Git and Clang with Node headers for the same Node installation. The build script fetches the pinned Box2D and Clipper2 revisions. To work offline, supply checkouts containing the pinned commits with `--source` and `--clipper-source`. Use a new work directory.

```sh
headers="$(dirname "$(dirname "$(command -v node)")")/include/node"
CC=clang CXX=clang++ python3 Playground/Packages/com.polyspecs.bridge/Native~/build-core2d.py \
  .work/physics-core --targets host --jobs 3 --node-include "$headers"
npm run test:core2d
```

The host target runs the native tests. The Node test sends real packets to the host library, including invalid input, stale handles, nested callbacks, retained views and world destruction. To rebuild for Lens Studio and SPECS, add the targets `Simulator-macOS Clang` and supply `--ndk` with your local toolchain. Use `--install` only when updating the package binaries. Rebuild and sign the test Lenses after changing either binary.

## Capture new runs

Use disposable Unity 6000.7.1f1 projects with the macOS player target. The scripts in [Editor](Editor) are Unity CLI script inputs. Run them in a batch Editor with no unsaved changes. They validate the working folder, create build files and can change the active scene. Keep script inputs outside Assets. Install the local bridge in each project. Use the corresponding subproject of [PhysicsExamples2D](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a) at the linked revision.

| Private folder under `.work/Unity67` | Unity project | Player-only observer in Assets | Build and export | Inputs folder |
| --- | --- | --- | --- | --- |
| Collider | Empty 2D project with [CoreTrial](Runtime/CoreTrial.cs) | [CoreCapture](Runtime/CoreCapture.cs) | [CoreDrawingSettings](Editor/CoreDrawingSettings.cs), [CoreDrawing](Editor/CoreDrawing.cs), [CoreExport](Editor/CoreExport.cs) | [CoreTrace](Interop/CoreTrace.js) |
| Cutouts | Workshop | [WorkshopCapture](Runtime/WorkshopCapture.cs) | [WorkshopPlayer](Editor/WorkshopPlayer.cs), [RouteExport](Editor/RouteExport.cs), [WorkshopExport](Editor/WorkshopExport.cs) | [WorkshopTrace](Interop/WorkshopTrace.js), [ArcTrace](Interop/ArcTrace.js), [GameFrame](Interop/GameFrame.js) |
| SandPit | Sandbox | [SandboxCapture](Runtime/SandboxCapture.cs) | [SandboxPlayer](Editor/SandboxPlayer.cs), [SandboxExport](Editor/SandboxExport.cs) | [SandboxTrace](Interop/SandboxTrace.js) |
| Impulse | NeonShooter | [ImpulseCapture](Runtime/ImpulseCapture.cs) | [ImpulsePlayer](Editor/ImpulsePlayer.cs), [ImpulseExport](Editor/ImpulseExport.cs) | [ShooterTrace](Interop/ShooterTrace.js), [GameFrame](Interop/GameFrame.js) |

1. Keep each original scene, prefab, style sheet and script intact. Preserve its project settings and Unity package dependencies. The export scripts configure the initial menu selection in memory. The player observer uses a player-only define. The Lens runs the original gameplay scripts with the input and measurement code in `Inputs`.
2. Generate player results first. For **Collider**, use `-polyCoreReference` with a visible graphics context. Keep `core.values` and `pivot.index` together. Record the Editor drawing values in the order returned by the [Core reader](../tools/core-measures.mjs). The [separate surface sweep](Editor/PhysicsBodySweep.cs) compiles public entry points without executing them. It contributes no observed calls.
3. Run the other reference players in batch mode with graphics enabled. For **Workshop** set `POLYSPECS_WORKSHOP_CASES` to the semicolon-separated [order](workshop-route.json). For the second run set it to `Pinball` and set `POLYSPECS_BALL_FRAMES` to `320`. For **Sandbox**, use `POLYSPECS_SANDBOX_CASES` with [the full order and selected route](sandbox-route.json) in separate runs. For **NeonShooter**, save the Metal player log and input recording with the radiance pass off.
4. Keep every export in a separate folder. Verify its signature. In Lens Studio use the SPECS Simulator and open the generated project. The timing runs use a 60 fps preview ceiling. Restore the project setting afterward. Select the matching label in [accept.mjs](../tools/accept.mjs). Capture logs from one startup through the completion marker. Use the exact source and input digests from the fresh run.
5. Recompute the player data with the relevant reader below. Confirm that every source digest matches before changing any public result. Keep the release inventory tied to the signed package and the corresponding program’s call order. Never count the host library check, a compile sweep or a reference player as a Simulator observation.

## Interpret the comparisons

- [Core](../tools/core-measures.mjs) compares all 3,485 finite measurements. The general absolute tolerance is 0.00001. The reader also allows a relative term on 18 motor torque samples. The recorded run meets the absolute limit everywhere.
- [Workshop](../tools/route-measures.mjs) checks the selected scene, eight counters and the cumulative timing boundary at each visit. [Pinball](../tools/work-measures.mjs) also compares every dynamic body by position and angle, allowing 1 mm and 0.1°.
- [Sandbox](../tools/sand-measures.mjs) compares four counts and up to eight poses per selection. The 150-object cutoff comes from the player recording. The full non-stress run uses the local host. The signed Lens measurement uses the selected route.
- [NeonShooter](../tools/neon-measures.mjs) compares state, aim, firing and score. It also checks sprite batch totals and four particle layers. [Panel readback](../tools/game-frame.mjs) samples the final Pinball and Shooter panels. A visible image and a digest do not establish color or material parity.
- The [inventory](engine-api67.json) indexes method signatures, signed runs and execution bits. The [module totals](bindings67.json) count each overload once. A declaration can have both a translated body and a binding.
