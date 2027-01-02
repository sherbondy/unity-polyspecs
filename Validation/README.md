# Validation guide

[Compare SDK releases](../Manual/Benchmark.md) or run `python3 -B tools/parity.py --all --open` for the fixed acceptance cases and API counts. The optional `--history` flag verifies the recorded evidence against the pinned Git trees in a full clone.

For Physics Core 2D, [compare the signed runs](../Manual/PhysicsCore.md) or [repeat the tests](PhysicsCore.md). The [engine method inventory](https://polyspecs.dev/engine/) links observed overloads to the corresponding receipt.

Use the [results overview](https://polyspecs.dev/validation/) to find a tested feature. Use this directory to reproduce it. Reports identify the specific builds behind each result.

- [Try a sample](https://polyspecs.dev/start/) or [test an existing project](https://polyspecs.dev/projects/).
- [Check the development setup](../CONTRIBUTING.md), [repeat local checks](#repeat-local-checks) or [verify the starter](#check-the-project-download).
- [Inspect Unity project trials](#original-unity-scenes), [API usage](https://polyspecs.dev/usage/) or [physical observations](device.md).

The default test target is Unity 6.7 LTS (6000.7.1f1) with URP 17.7.0, XRI 3.7.0, XR Hands 1.10.0, Lens Studio 5.25.2 and the SPECS 27 simulator. When reproducing a published result, use the Unity version and package versions recorded in its report. The benchmark retains earlier captures until each case is rerun.

Use separate projects for the [installed SDK checks](#compare-the-installed-games) in `.work/Unity67/SampleLab` and the individual source comparisons in `.work/SampleLab`. This lets you compare the release tarballs without changing a reference project. `tools/guide-lab.py` uses the installed project by default. Pass `--project .work/SampleLab` to stage or check inputs for the other project.

## Replay controls, poses and text

Use a clean, disposable copy of [Playground](../Playground) named `Playground`. Open it in batch mode with Unity 6000.7.1f1. Save a scene, exit Play Mode and create `AgentScripts` and `Builds` alongside `Assets`. Each row uses an ordinary Unity component, a Play Mode test and a Lens input trace.

| Client | Report | Exercise |
| --- | --- | --- |
| ControlPaths | [controlpaths](simulator/controlpaths.json) | Compare paths, usages, labels and matches |
| CompositeBindings | [compositebindings](simulator/compositebindings.json) | Drive a custom C# composite and change its gain |
| InteractionQueue | [interactionqueue](simulator/interactionqueue.json) | Switch between taps, holds, custom timers and XRI sectors |
| Shortcut | [shortcut](simulator/shortcut.json) | Share buttons between two maps and change priority |
| PointerOwners | [pointerowners](simulator/pointerowners.json) | Follow two contacts through click, drag, drop, exit and reuse |
| RayValues | [rayvalues](simulator/rayvalues.json) | Mutate ray arrays, copy values and format labels |
| PoseChain | [posechain](simulator/posechain.json) | Change sign on both parent and child transforms |
| LetterCase | [lettercase](simulator/lettercase.json) | Find missing symbols in a dynamic TMP fallback |

1. Pick a row. For `LetterCase`, import TMP Essential Resources and follow the [font setup](Editor/LetterCaseTrials.cs) first. Keep the original font and license in your local project.
2. Copy `Runtime/<Client>Trial.cs` to `Assets/BridgeChecks/Runtime`, `PlayMode/<Client>Checks.cs` to `Assets/BridgeChecks/PlayMode` and `Interop/<Client>Trace.js` to `AgentScripts`. Use the assembly definitions already in Playground. Refresh and wait for a clean compile.
3. Run `PolySpecs.Measurements.<Client>Checks` in Play Mode. Keep `Builds/<id>.values` inside the project. Save the passing NUnit report as `.work/nunit31/<id>.xml` under the repository root. Use the lowercase report name for `<id>`.
4. In Edit Mode, evaluate `Editor/<Client>Trials.cs`. Open the generated `Project/PolySpecs.esproj` inside the folder named in `Builds/latest-<id>.txt`. Select the SPECS Simulator. The last line of the trace gives the check and measurement counts.
5. From the repository root, use that same line twice as the expected marker and the stop condition. Replace the project path and counts for your selected row.

```bash
marker="CompositeBindings | 134 checks, 153 measurements PASS"
node tools/accept.mjs "$BUILD/Project" compositebindings "$marker" "$marker" 51000
node --test tests/composite-bindings.test.mjs
```

The [comparison](../tools/component-evidence.mjs) reads the compiled source files, checks the Play Mode result and compares the complete ordered arrays. Editing a source invalidates its report. For simultaneous touch input, [generate the Rally wrapper](Editor/RallyGenerate.cs) from [Rally.inputactions](Fixtures/Rally.inputactions), add [RallyTrial](Runtime/RallyTrial.cs) under `Assets`, copy [CockpitTrace](Interop/CockpitTrace.js) into `AgentScripts` and run [CockpitTrials](Editor/CockpitTrials.cs). This test uses a 1280 by 720 canvas and Unity’s default stick dead zones.

```bash
node tools/accept.mjs "$BUILD/Project" cockpit \
  "Cockpit | 14 generated wrapper checks, 9 two-touch samples, cancellation PASS" "API end " 47000
node --test tests/controls.test.mjs tests/module-input.test.mjs
```

## Compare keyboard input

Use an isolated copy of Playground with Unity 6000.7.1f1, Input System 6.7.0, uGUI 2.7.0 and TMP Essential Resources. Keep the original Unity package, imported samples and full build folders private. Run the C# files in [Editor](Editor) with Unity Pipeline in batch mode. Use a saved, clean scene and leave the scripts outside Assets.

1. Run [CompositionImport](Editor/CompositionImport.cs). It verifies the IME scene, handler, Rebinding UI actions and save component against the installed package. Copy [CompositionTests](CompositionTests) under Assets. Copy [KeyLayoutProbe](Runtime/KeyLayoutProbe.cs), [BadgeProbe](Runtime/BadgeProbe.cs) and [BadgeValidator](Runtime/BadgeValidator.cs) under Assets.
2. Run the Play Mode test `PolySpecs.Checks.CompositionChecks`. Compare `Builds/Captures/composition.json` with the [reference](composition.json). It contains 21 steps, 126 key rows and three subscription checks. Keep all labels, including the combined label during cancellation.
3. Create an Inputs folder at the project root. Copy `CompositionTrace.js`, `KeyLayoutTrace.js`, `BadgeTrace.js` and `ManagedEntries.js` from [Interop](Interop). Run [CompositionTrials](Editor/CompositionTrials.cs), [KeyLayoutTrials](Editor/KeyLayoutTrials.cs) and [BadgeTrials](Editor/BadgeTrials.cs). Each records a separate signed build under Builds.
4. Open each exported project in Lens Studio. Choose the SPECS Simulator and use the corresponding command below from the repository. Substitute the directory containing PolySpecs.esproj. Close the preview before opening the next project.

```bash
node tools/accept.mjs "$IME_PROJECT" composition "Text run" "Text concluded"
node tools/accept.mjs "$KEY_PROJECT" keylayout "Layout run" "Layout concluded"
node tools/accept.mjs "$BADGE_PROJECT" badge "Badge timing" "Badge concluded"
node --test tests/composition.test.mjs tests/badge.test.mjs tests/input-proof.test.mjs tests/managed-controls.test.mjs
```

[IME Input](simulator/composition.json) and [Badge](simulator/badge.json) exercise the real bridge callbacks with a synthetic editor driver. [Key lookup](simulator/keylayout.json) tests logical controls. The separate 6.7 [focus](simulator/ui-selection.json), [dropdown](simulator/ui-choices.json) and [field](simulator/ui-keycaps.json) runs check entry into installed uGUI and TMP methods. The older package comparison keeps its own matching Unity reference. Inspect the full intervals as well as each active window. `node tools/composition.mjs --require-rate` exits with code 2 when either frame-time goal is missed.

### Paired keyboard

Use the disposable project above. Open Beacon Atlas outside Play Mode and run [LiveEntryTrials](Editor/LiveEntryTrials.cs) on loopback with port 7568 free. Set `HOST` to the Project subfolder under the path in `Builds/latest-liveentry.txt`. The generated script contains pairing credentials. Run only your own output.

Enter Play Mode separately for each row. Exit Play Mode after each command. The client runs the bundled bridge with a simulated keyboard. XRI, the original game and field callbacks run in Unity.

| Setup in Play Mode | Command | Expected result |
| --- | --- | --- |
| Leave the original scene intact | `node tools/live-check.mjs "$HOST" keyboard` | Three stations, three keyboard sessions and Replay |
| Run [LiveEntryFields](Editor/LiveEntryFields.cs) | `node tools/live-check.mjs "$HOST" multiline` | Reversed selection, draft, filtered replacement, newline and a single end edit |
| Run [LiveEntryBadge](Editor/LiveEntryBadge.cs) | `node tools/live-check.mjs "$HOST" badge` | Ten validator calls, one submit, one end edit and keyboard closure on read-only |

Compare the last line with [live-entry.json](live-entry.json). Each run should receive one scene snapshot. The number of visual updates can vary. After testing, exit Play Mode, call `PolySpecs.Editor.PlayToLens.RotateKeys()` and remove the private host. Follow the [device guide](../Manual/Composition.md#check-on-glasses) for a separate physical keyboard check.

## Reproduce tabletop tracking

The [Tide Bell guide](../Manual/Tabletop.md) describes physical checks. To reproduce the tests without glasses, use a fresh private Unity 6.7 LTS batch project. Keep the original Unity sample assets outside the repository. The setup fails if the private project already exists.

1. From the repository root, run `python3 -B tools/pack.py` and `python3 -B tools/tide-lab.py`. This writes a Unity project under `.work/Unity67/World` with the three local tarballs and AR Foundation 6.7.1. For the second run, pass `--embedded` to **each** invocation of `tools/tide-lab.py` in steps 1 and 2. Open `.work/Unity67/Board` for that run.
2. Open that project with Unity 6000.7.1f1 in batch mode. Use Unity CLI script evaluation with `AgentScripts/TideBellImport.cs`. Let Package Manager import the optional sample and wait for compilation. Run `python3 -B tools/tide-lab.py --verify` from the checkout to compare the imported scripts and each installed package against its source. Close the Editor, run `python3 -B tools/tide-lab.py --stage-tests`, then reopen the project.
3. Evaluate `AgentScripts/TideBellTrials.cs`. It creates practice and tracked scenes on the first run and signs two standalone exports and one instrumented practice export. Run Play Mode test `PolySpecs.Checks.TideBellChecks` with a mouse fixture. Close Unity.
4. Read the export path in `Builds/latest-harbor.txt` inside the lab and pass it to `node tools/tide-session.mjs <folder>`. The checker boots the generated Lens code. It verifies all three chimes, an off-edge attempt, delayed relocalization, tracking loss, moving and restarting. It supplies a controlled table, anchor service and store. Use `--write` to update the [offline result](tide-session.json), browser scene, emitted program and original chimes after reviewing the exports.
5. Open the separate instrumented `practice/Project/PolySpecs.esproj` under the folder in `Builds/latest-tide-replay.txt`. Run `node tools/accept.mjs <Project> tide-import "Harbor report" "Harbor concluded" 45000`. Use `node tools/tide-bell.mjs --imported` to check the [import replay](simulator/tide-import.json). It records the installed archive hashes. The [embedded package run](simulator/tide-bell.json) uses the label `tide-bell` and the same two rounds. Run `node tools/tide-bell.mjs` without the import flag to verify it. The first 24 intervals count toward startup. The performance window includes both courses, winning and restarting. The total recording always includes startup.
6. Close the preview. For the [AR Foundation scripts](surfaces.lock.json), check out [Unity's pinned sources](https://github.com/Unity-Technologies/arfoundation-samples/tree/16489599d11baf15548b1d8b632bc455c65e07ca) separately with their original license and file bytes. Run `python3 -B tools/surface-lab.py <checkout>` while Unity is closed, then repeat with `--check`. The installer checks hashes and preserves script and Input Action references. Open the private project, select a saved scene and evaluate `AgentScripts/ARPlacementTrials.cs`.
7. Use `Builds/latest-world.txt` to find the five exports. Open each project separately and run `node tools/accept.mjs <Project> surface-<kind> "Surfaces report" "Surfaces concluded" 56000` for `single`, `multiple`, `events`, `anchors` and `cycle`. The first four use the original Unity behaviours in controlled scenes. The cycle runs against the Lens anchor service. The test creates, saves, resolves and erases a test anchor in its own package. Leave existing game installations alone.
8. Run `node tools/ar-placement.mjs` to check script names and source hashes, placements, mesh readbacks, anchor state, cleanup and timing. Its `--require-poses` option fails if either 24-frame tracking window is incomplete. Both replay checkers accept `--require-rate`, which requires at least 30 fps and at least 95% of frame intervals within budget. Neither option can establish physical tracking quality.

## Library and HTTP comparisons

[Compare scene results](https://polyspecs.dev/packages/) for all 84 entries in the [catalog](Packages/scenes.json). The [27 C# clients](Packages/Runtime) use normal player assembly references. The exporter compiles their installed implementations. Each client must enter methods belonging to the intended assembly and namespace. The method counter is distinct from the comparison of values. Licensed packages, game content, private API inventories, generated applications and scene measurements stay outside Git. Public scene reports contain counts, maxima, hashes and anonymous execution bitmaps.

Run the following from the repository root. They verify saved observations offline. The client checks recompute numeric differences, including two text images. The original scene checks validate every recorded checkpoint, both sides of the comparison and all build blockers.

```sh
node tools/package-traces.mjs
node tools/packages-67.mjs
python3 -B tools/library-declarations67.py
python3 -B tools/binding-evidence67.py
node tools/guide-examples.mjs
node tools/avatar-traces.mjs
node tools/muscle-traces.mjs
python3 -B tools/api-audit.py
python3 -B tools/http-evidence.py
```

### Compare HTTP versions on a local connection

Run `npm run test:http` from the repository root. The [transport test](../tools/check-http-versions.mjs) uses temporary loopback listeners for HTTP/1.0, HTTP/1.1 and cleartext HTTP/2. It checks the bytes sent to the application and verifies that the two mismatched PUT requests on each connection stop before the application runs. The 1.1 and 2.0 replies also exercise response trailers. This test measures the connection to the endpoint on the host. The [Simulator comparison](simulator/protocol.json) covers the request lifecycle in the Lens. Neither test measures the radio link to physical glasses.

### Verify original library files

Keep the private projects together under a separate directory called `LAB`. Use `LAB/.work/CompatLab` for URP and `LAB/HighDefinition/.work/CompatLab` for HDRP. Copy `Validation/Editor`, `Validation/Interop`, `Validation/Packages` and `Validation/Metadata` into `LAB/Validation`. Keep the source files byte-identical. Run the capture commands from `LAB` using the absolute path to this checkout’s tools. Run the aggregation commands from this checkout. That separates new recordings from the existing Unity 6.2 [package](package-survey.json) and [API](api-surface.json) reports.

Use the [listed publisher versions](../Manual/Packages.md#verify-the-library-inputs). With both projects closed, run `python3 -B tools/library-imports.py LAB STORE BUILTINS TREE --record`. Supply the folder of original publisher archives, Unity’s `BuiltInPackages` directory and the recursive Git tree JSON for the pinned UniTask revision. The [inventory](unity67-library/imports.json) records file counts and hashes. Inspect changes to serialized assets and stop if a script, binary, prefab or scene differs.

### Rebuild a comparison

1. Use the isolated project at `LAB/.work/CompatLab` with the dependencies and original demo scenes installed. Stage [runtime clients](Packages/Runtime) and [Play Mode checks](Packages/PlayMode) in separate runtime and test assemblies. Start with [PackageScenes](Editor/PackageScenes.cs) and [PackageTrials](Editor/PackageTrials.cs) for the five entry cases. The other clients have their own scene generators.
2. Record [Play Mode](Packages/PlayMode/ProjectChecks.cs) with one `id|scene title|play` row per scene in `Inputs/package-projects.txt`. Append `|geometry` to the text cases for recording. Change the third field to `build` and remove the extra column before [PackageProjects](Editor/PackageProjects.cs). Use `review` for analysis without a signed export.
3. For the independent macOS player reference, set `Inputs/project-reference.txt` to `id|scene title|pose` or `id|scene title|geometry`. Run [ProjectReference](Editor/ProjectReference.cs) with the macOS target and launch [the generated player](Packages/Runtime/ProjectPlayer.cs) from its build directory with `-polyScene <id>` and Metal enabled. A reference needs 60 frames, including end-of-frame updates. Record strict Unity failures separately with [ReferenceIssue](Editor/ReferenceIssue.cs) and `Inputs/verify-scene.txt` containing just the ID.
4. For a player comparison change the third column in `Inputs/package-projects.txt` to `player`. Keep the complete scene list in `Inputs/project-reference.txt`, in player build order, even when exporting a subset. Exclude scenes Unity refused to build. Run [PreparedProjects](Editor/PreparedProjects.cs) to prepare a shared Unity build and verify the scene and recording digests. The [external observer](Interop/ProjectTrace.js) uses the same seed and time steps and records transforms on five frames. Text cases include submitted mesh buffers. Check the [measurement rules](../Manual/Packages.md#compare-the-scenes).
5. Open the generated Lens project. With the Simulator available, run `node /path/to/tools/accept.mjs <project> source-<id> "s sampled" "s sampled" 52000` from `LAB` with the actual folder and ID. Use `render-<id>` for the player comparison. Match the source digest across the two references.
6. Record both pipelines, the full catalog and the supplemental HDRP scene. Include the `pkg-<id>` recordings for the 27 clients. Run [ApiInventory](Editor/ApiInventory.cs) in the primary project. Close the projects, verify the original library files, then run the following from the repository root. Keep build failures and unavailable recordings in the totals.

```sh
node tools/record-libraries67.mjs LAB
node tools/packages-67.mjs --write
python3 -B tools/library-declarations67.py --record LAB
node --test tests/libraries-67.test.mjs
```

Review [the results](unity67-library/results.json) before retiring any private build. The [cleanup procedure](../CONTRIBUTING.md) explains how to inspect generated files.

### Verify binding evidence in Unity 6.7

The [6.7 test set](bindings67.json) lists the signed library replays and [engine and gameplay tests](../tools/binding-evidence67.py). Keep the private report for every build. Use the standalone macOS target and Unity 6000.7.1f1 for every inventory.

Place `Playground` and the projects listed under `CLIENTS` in `.work/Unity67`. Generate a reader for each client, then execute the script in that project's batch Editor with Unity CLI. For example, the following command prepares the HTTP and numerics profile.

```sh
python3 -B tools/binding-evidence67.py --inventory Courier > .work/Unity67/Courier/AgentScripts/InventoryCourier.cs
```

Each run writes `Builds/api-<project>.tsv` and a compilation summary. For the separate library project `CompatLab`, use [ApiInventory](Editor/ApiInventory.cs) with its reader path set to [ApiReader.cs](Metadata/ApiReader.cs). Set `LAB` to the library workspace and `UNITY67` to `.work/Unity67` when recording.

To reclaim space after closing the Editor, run `python3 -B tools/compact-inventories.py Courier` with one or more completed project names under `.work/Unity67`. Review the dry run, then add `--apply`. The tool verifies that each gzip copy expands to the original bytes before removing the raw TSV. Both audit readers accept the compressed files directly and prefer a newly generated TSV. Keep the matching `.tsv.json` summary. If a new run produces different declarations, the tool preserves both versions for review.

```sh
python3 -B tools/binding-evidence67.py --record LAB UNITY67
python3 -B tools/binding-evidence67.py
```

The recorder checks the signed package, usage bitmap, method slots, build target and exact signatures for each run. Counts include each reached public declaration once. Only aggregate counts and digests go into the published inventory. The Unity 6.2 reference uses a separate [inventory](api-surface.json). Compare the same tests before drawing conclusions about behavior.

### Reproduce a paired player test

Start with a clean checkout and a local copy of any upstream project. The [player staging tool](../tools/stage-player.py) creates a new private project at `.work/Unity67/<lab>`. It refuses to replace an existing project. Supply `--sdk` with the SDK directory containing `packages.json` and the tarballs to check a specific release. Omit this flag to test the bridge in the checkout.

```sh
python3 -B tools/stage-player.py Gauge --sdk Builds/Unity
python3 -B tools/stage-player.py Cutscene --source "$TIMELINE" --sdk Builds/Unity
```

`TIMELINE` is the installed `com.unity.timeline` package directory. For the other projects use the inputs below. Keep those inputs and all generated players out of the repository.

| Lab | Source | Selector under Inputs | Test |
| --- | --- | --- | --- |
| Cutscene | Timeline 6.7.0 | None | Gameplay Sequence demo |
| Sentry | [Onslaught](https://github.com/Unity-Technologies/Onslaught/tree/46df271368d79a64e064713efb2cbabbe97697f4) Git checkout | None | Enter the VR start pad, move and fire |
| Strands | [Animation Jobs Samples](https://github.com/Unity-Technologies/animation-jobs-samples/tree/8345d25a8e4898b9d10415eda1cdb64faa5a9fdf) at the linked revision | `test.txt` | Damping, FullBodyIK, LookAt, SimpleMixer, TwoBoneIK or WeightedMaskMixer |
| Routes | AI Navigation 2.0.17 | `scene.txt` | [Sample number](../tools/routes-measures.mjs) from 1 to 9 |
| Scribe | Included | `client.txt` | Ledger, Archive, Quill or Census |
| Cadence | Included | None | Run CadenceExport and ChorusExport separately |
| Gauge, Menus, WindTunnel, Hoist | Included | None | Device properties, UI Toolkit, particles and articulations |
| Pines | [2D Platformer](https://github.com/UnityTechnologies/2D_Platformer_Template_Multiplayer/tree/5958c09cf8b6375ff685fa43c9e3038cf6c3c178) | None | Single-player SampleScene, jumping, pickups and respawn |
| Ridgeline | [Client Driven](https://github.com/Unity-Technologies/com.unity.multiplayer.samples.bitesize/tree/215156271b77e451c36a90410dee8a641e3e89b9/Basic/ClientDriven) directory | None | Starter Assets Playground, third-person movement and jumping |
| Starlane | [SpaceShooter](https://github.com/Unity-Technologies/Addressables-Sample/tree/3112f7dc30f30d4c118a03de9c3d7ccc56e89bb2/Basic/SpaceShooter) directory | None | Local Addressables, projectiles and scoring |
| Canopy | [Sprite Land](https://github.com/Unity-Technologies/Addressables-Sample/tree/3112f7dc30f30d4c118a03de9c3d7ccc56e89bb2/Basic/Sprite%20Land) directory | None | Sprite sheet and atlas loading |
| Crosswire | [Robodash](https://github.com/Unity-Technologies/2d-gamedemo-robodash/tree/517931743ef3da8440af44ff3f2efb415e9599bd) | None | Movement, dash and animation in the main level |
| Switchback | [Physics Examples 2D](https://github.com/Unity-Technologies/PhysicsExamples2D/tree/d6fec18b943393031e54c0473e4fcfcb1d66373a) | None | Rigidbody2D scripts |
| Waterline | [Boat Attack](https://github.com/Unity-Technologies/BoatAttack/tree/ce42648c851706a836582c66c1e2a67583223234) | None | Reflection camera and sky scripts |
| Ravine | [Procedural Landmass Generation](https://github.com/SebLague/Procedural-Landmass-Generation/tree/e350384ce8b59286b522c9546dcd4a34475e4aec) | None | E21 workers, heights and meshes |
| Tincture | [VR Alchemy Lab](https://github.com/Unity-Technologies/VRAlchemyLab/tree/bf249633650c9c7015561d8237b455fc330f502d) | None | Custom Render Texture shaders |
| Dockyard, Typeset, Scoreboard | Included | None | RectTransform layout, text editing and collections |
| Keel, Windbreak | Included | None | Rigidbody2D changes and terrain edits |
| Overlook, Printshop | Included | None | Camera settings and screen capture |
| Flare, Alloy | Included | None | Assertions, logging, object pools, conversions and queries |
| Tandem, Touchpad, Turnstile, Gauges, Needle, Stylus, Keylight, Quiver | [Input System 6.7.0](input-system.json) package directory | None | Joining, two touches, UI focus, visualizers and Unity Remote |
| Trident | [XR Interaction Toolkit 3.7.0](interaction-simulator.json) package directory | None | Controller and hand simulation |
| Pigment | [Shader Graph 17.7.0](ui-shaders.json) package directory | None | UI panel colors, gradients and opacity |
| Andante | [Timeline 6.7.0 and uGUI 2.7.0](timeline-samples.json) in the same `Library/PackageCache` directory | None | Timeline and TMP resources |
| Footing, Roadster | [Cinemachine 6.7.0](camera-projects.json) package directory | None | Character animation and two cars |
| Coronet | [Unity Royale](https://github.com/Unity-Technologies/UIToolkitUnityRoyaleRuntimeDemo/tree/9b5006d2580101b4d08d59d03d7dadc697d75311) | None | UI Toolkit assets |
| Marquee | [AR Foundation Demos](https://github.com/Unity-Technologies/arfoundation-demos/tree/e2abd2e3f5f947b8ea202e8a3a8580d38105a26d) | None | Tracked image events |
| Bubbles | [Gem Hunter Match](https://assetstore.unity.com/packages/templates/packs/gem-hunter-match-2d-sample-project-278941) project directory | None | Pooled VFX Graph playback |
| Orders, Wisp, Letterpress, Linotype, Slab, Typesetter | [Bagel Express](https://github.com/Unity-Technologies/BagelExpress/tree/4edba1ebcea3a424b98e88bdc59aceb19739e805) Git root | None | Game logic and localization, SeasonParticles material, Poppins text |
| [Palmtop](Players/Palmtop/Runtime/PalmtopTrial.cs) | Same TMP inputs as Keynote and **Android Build Support** for Unity 6.7 | None | Mobile keyboard submit and cancel |
| [Installed package controls](../tools/stage-package-control.py) | Private project with the [verified imports](#verify-original-library-files) | None | TextMesh Pro, Final IK, DOTween and Damage Numbers Pro |
| Other [recording profiles](Players/probes.json) | Included or resolved by UPM | None | XR interaction, navigation, physics, UI, animation, managed code and hands |

For **Palmtop**, keep macOS as the active target. The scene exporter selects the Android script target for the Lens and builds the local reference for macOS. Check both the compile-time branch and the runtime keyboard state. The signed result must record `targets.reference` as `StandaloneOSX` and `targets.scriptTarget` as `Android`. The API coverage denominator stays on the macOS inventory. Replayed keyboard events cover the field logic. Physical keyboard composition still needs a device run.

Roadster uses Cinemachine’s original help panel. Unity may report that `SamplesUIStyle.uss` moved. The UXML stores an older folder name. The [staging tool](../tools/stage-cinemachine-rig.py) checks the referenced GUID against the [pinned metadata](brain-mode.json) and copies the stylesheet with its original identity. If the warning names the new 6.7.0 path, leave the UXML unchanged.

1. Keep one project open at a time. Use the Unity CLI in batch Edit Mode on macOS with a clean saved scene or an untouched empty scene and the macOS build target. Let Unity import materials and upgrade its Editor APIs. The Sentry project sets input execution order to −200. Strands removes Editor selection from the FullBodyIK controller in both builds. No upstream job implementation changes.
2. If the table lists a selector, write exactly one choice to that file. Run `AgentScripts/<lab>Export.cs` through Unity Pipeline. For a second test in the same project, change the selector and run the exporter again. Check that the exporter accepted and signed the build. Read the output directory in `Builds/latest-<label>.txt`. The [catalog](players67.json) maps test labels to projects.
3. Run the macOS player before the Lens. Supply `-batchmode -noaudio` and an absolute `-logFile` path to `capture.log` in the output directory. Use `-nographics` for Cutscene, Sentry, Scribe, WindTunnel and Hoist. Use windowed graphics at 880 × 540 for Strands and Routes, 800 × 450 for Gauge, Menus and both Cadence players. Keep all output files together.
4. Open the generated project in the SPECS Simulator with one active preview. For Strands, Cutscene, Sentry and Routes select 60 fps. Record the entire window, including startup. Compare the completion marker, the independent player recording, the signed package and its call trace. Check numerical differences even when the marker appears.

For the tests in [the recording profiles](Players/probes.json) and Alloy, close the batch Editor after step 2. For [profiles that record the clock](#stage-a-renderer-device-or-xr-comparison), verify the existing reference. For other profiles, use [the player recorder](../tools/record-player.mjs) for step 3. It reads the selected build directory and launches the macOS player with audio disabled and the correct graphics settings. It refuses to replace an existing recording. Run the Simulator separately and compare its output against that player.

```sh
node tools/record-player.mjs --run Ridgeline
node tools/record-player.mjs --verify Ridgeline
```

Supply each linked project before opening it in Unity. For Ridgeline, Starlane and Canopy, pass the linked subdirectory to `--source`. The other links identify repository roots. Canopy drops one unused Editor namespace so the original script compiles in a player. Crosswire and Starlane use deterministic key input in the reference player. The Lens receives keys through Unity input bindings. Starlane preloads the prefabs to isolate event order from disk timing.

For a package directory, pass the folder containing `package.json` and `Samples~` to `--source`. For Andante, pass its parent cache directory. Use a project with a single copy of each required version. Source hashes are checked during staging. The tests exercise selected assets, scenes or scripts from each source. For example, the camera and cloud components in Waterline only cover part of Boat Attack.

```sh
python3 -B tools/stage-player.py Touchpad --source Playground/Library/PackageCache/com.unity.inputsystem@* --sdk Builds/Unity
```

The [comparison tables](../Manual/Performance.md#compare-two-players) separate timed runs from checks without frame measurements. Review the [field limits](Players/comparisons.json) before comparing. If a signed run diverges, retain its measurements in [observations](observations/) separately from successful replays. Use `node tools/check-differences.mjs --json` to inspect the first affected reading and maximum error in each section. The tool exits nonzero while any comparison is outside its limits. A divergent recording cannot count toward [binding coverage](../Manual/Usage.md).

For example, run the following after exporting Gauge and closing the batch Editor.

```sh
OUT="$(cat .work/Unity67/Gauge/Builds/latest-gauge.txt)"
"$OUT/Gauge.app/Contents/MacOS/Gauge" -batchmode -noaudio \
  -screen-fullscreen 0 -screen-width 800 -screen-height 450 \
  -logFile "$OUT/capture.log"
```

With `$OUT/Project` open in Lens Studio, run the comparison below. This writes a new [Gauge report](simulator/gauge.json). Review the changed evidence before committing it. Device properties can differ between a desktop and a Lens. Gauge checks the relationships between values on each host.

```sh
node tools/accept.mjs "$OUT/Project" gauge "Gauge | 129 host checks PASS" "Gauge | 129 host checks PASS" 138000
```

#### Share imports across comparisons

For a single comparison, stage its name directly and omit `--shared`. For a series, use the `project` field in [the recording profiles](Players/probes.json) to select one of these projects. Set `BAGEL` to the pinned checkout and `LIBRARIES` to the private Unity project containing the installed packages.

```sh
python3 -B tools/stage-player.py PanelTrials --source "$BAGEL" --sdk Builds/Unity
python3 -B tools/stage-player.py ManagedTrials --sdk Builds/Unity
python3 -B tools/stage-player.py LibraryTrials --source "$LIBRARIES" --sdk Builds/Unity
```

Run each requested exporter in its own project as in step 2. For example, run `AgentScripts/OrdersExport.cs` in `PanelTrials`, close Unity, then record and verify the individual player.

```sh
node tools/record-player.mjs --run Orders --shared
node tools/record-player.mjs --verify Orders --shared
```

Each comparison has its own scene, application, package, signature and recording. The shared project only saves repeated imports. Keep the staged player settings intact. Pinhole requires the Input System backend for touch picking. LibraryTrials enables both input backends. Wisp runs separately with the original URP profile and Gamma color space. The recorder checks the desktop marker and measurement layout. Compare every measurement with the corresponding Simulator run before accepting a result.

#### Stage a renderer, device or XR comparison

Use the local sources below for the corresponding group. The [staging helper](../tools/stage-engine-samples.py) checks each selected file against its fixture digest. Keep the upstream inputs and built players private.

| Shared project | Local source for `--source` | What it exercises |
| --- | --- | --- |
| GlazeTrials | URP 17.7.0 package root | Unity’s Render Graph compute, MRT, framebuffer fetch, culling and renderer list samples. The text test also uses the package font. |
| HandsetTrials | [XR Interaction Toolkit Examples](https://github.com/Unity-Technologies/XR-Interaction-Toolkit-Examples/tree/881f7e197c7b0958621ebd1a05f249bbe254d36f) checkout | Hand input, rays, line visuals and the example scripts for poke, focus and locomotion. |
| Surveyor | XR Interaction Toolkit 3.7.0 package root | AR Starter Assets, camera setup and touch gestures. Install Unity 6.7 Android Build Support to compile the mobile scripts. Physical camera capture stays off. |
| ControlTrials, WorkshopTrials, GestureTrials | Omit `--source` | Device commands, custom input layouts, player pairing and gestures. |

For a single URP test, set `URP` to the directory containing `package.json` and `Samples~`. Run the following in a fresh checkout after preparing the SDK.

```sh
python3 -B tools/stage-player.py Tessera --source "$URP" --sdk Builds/Unity
```

Open the new project in a batch Editor, run `AgentScripts/TesseraExport.cs` as in step 2 and close the Editor. Record the Unity result with `node tools/record-player.mjs --run Tessera`. Use the separate signed Lens in the Simulator. Check every buffer value. Repeat with `Furnace` to compare a texture instead of a buffer. Use `--shared` on the recorder only when staging the whole group.

**Timing inputs.** Check [the profile](Players/probes.json) for `recordClock` before using `--run`. Raylight, Sunbow, Spinet and Lodestar launch the reference player during export, before signing. Use `--verify` for these four. To repeat a recording, export a fresh pair. Lodestar also records the actual logical width, height and DPI.

```sh
node tools/record-player.mjs --verify Sunbow --shared
```

The [clock check](../tools/reference-clock.mjs) compares the input times with `frames.bin` and the generated playback source with its template. For Lodestar it checks the exported display against `display.bin`. The timing inputs let XRI see the same intervals. Expected joint, gesture and interaction measurements stay in the separate player recording. Use the Simulator frame intervals to judge performance.

### Repeat the platformer run

For [Pines](../Manual/Projects.md#run-the-2d-platformer), set `PLATFORMER` to an untouched checkout of the linked repository. The [staging script](../tools/stage-pines.py) checks 408 files, including 36 C# scripts, the input map, the scene and eight game sounds. It omits network tutorials and music. Leave `com.unity.learn.iet-framework` 5.0.4 installed for the source scene's tutorial references. The build uses a 1024 × 768 view, Cinemachine, URP and accelerated 2D physics.

```sh
python3 -B tools/stage-player.py Pines --source "$PLATFORMER" --sdk Builds/Unity
```

Run `AgentScripts/PinesExport.cs` in the staged project and close the batch Editor. Run the following in the PolySpecs repository before opening the signed Lens.

```sh
node tools/record-player.mjs --run Pines
node tools/record-player.mjs --verify Pines
```

Capture 160 updates in the Simulator. [PinesTrial](Players/Pines/Runtime/PinesTrial.cs) compares two object invariants every update and four gameplay conditions at the end. [The verifier](../tools/pines-measures.mjs) compares 30 fields per update plus two token counts every fourth update. It checks every state flag and sprite rectangle position exactly. Time, camera and motion use separate absolute tolerances. The frame intervals measure actual delivery independently of the 30 Hz game clock.

### Repeat a recorded interaction

Choose an included project from [the recording profiles](Players/probes.json). For example, stage `Keystone` for uGUI or `Keycap` for UI Toolkit without a `--source` argument. Follow the same export, desktop capture and Simulator steps. The [comparison tables](../Manual/Performance.md#compare-two-players) group the tests by feature. Check both the raw player values and the signed usage record. A completion marker alone cannot establish that the expected code ran.

After both exports, use `node tools/hand-transitions.mjs` with the [native physics driver](../tools/compare-native.mjs) to interrupt a ray, a uGUI poke and a UI Toolkit poke. The test removes and restores tracking while pressed. It checks the original target for stray clicks and sends another press to check recovery. This extra replay runs on the host and uses the signed builds' game data. It does not measure tracking on a device.

### Retire older paired runs

Close the test project in both editors. Preview the files with `python3 -B tools/clean-validation.py --compact-players --verbose`. Add `--apply` to remove the listed runs. The tool checks the latest signed package and its Bridge.js against the Simulator report for the same client. It keeps the latest build, active Unity projects, directories with a `.keep` file, runs with a macOS app or extra files beside the capture and anything modified in the last 15 minutes. Use `--keep <path>` for a run you still need.

For grouped test projects such as Stations, Hall and Playroom, use `python3 -B tools/clean-validation.py --compact-payloads --verbose` after closing both editors. Check the list, then add `--apply`. The command removes the old signed archive, generated methods and serialized scene only when a newer build of the same scene and package has a matching Simulator receipt. It keeps reference data, reports, project files and any run pinned by a current pointer, a `.keep` marker or `--keep <path>`.

After closing the staged Unity 6.7 clients, run `python3 -B tools/clean-validation.py --compact-imports --verbose`. This lists unused import databases in scratch projects whose artifact and package caches have already been retired. Add `--apply` to clear the listed databases and older successful build reports. The latest successful report, failed reports, assemblies, project sources and comparison results stay in place. Unity recreates the import databases the next time it opens the project. This mode skips projects active within the past hour. Use `--keep <project>` to exclude a client.

To reclaim the macOS player build cache too, run `python3 -B tools/clean-validation.py --compact-player-cache --verbose` separately. Review the project paths and sizes before adding `--apply`. It only removes Unity’s generated `Library/PlayerDataCache/OSXUniversal2` intermediates in closed validation projects with retired import caches. Keep a project warm with `--keep <project>`. The original player, its measurements and the signed Lens stay available. Unity regenerates this cache on the next player build.

To free Lens Studio preview caches without deleting the projects, close the validation windows and run `python3 -B tools/clean-validation.py --compact-preview-cache --verbose`. Review the list before adding `--apply`. This mode checks the signed package and script against a matching Simulator receipt. It only clears `Project/Cache` in staged Unity 6.7 clients. When a comparison differs, the cleaner verifies both saved recordings and their stage boundaries before clearing the cache. It keeps the export and recordings available for debugging. It requires `lsof` to check for open files and skips projects protected with `--keep` or a `.keep` marker. Lens Studio rebuilds the cache on the next open.

### Check input fields, request handlers and render targets

Use the installed SDK in the private Unity 6.7 SampleLab. Keep the Unity 6.2 reference builds and the new results in separate projects. The three labels below preserve both sets of measurements.

| Runtime script | Play Mode test | Build and observer | Simulator label |
| --- | --- | --- | --- |
| [Forms](Runtime/FormsTrial.cs) | [CreateAndEdit](PlayMode/FormsChecks.cs) | [Build](Editor/FormsTrials.cs) · [Trace](Interop/FormsTrace.js) | `replay-forms` |
| [Ownership](Runtime/OwnershipTrial.cs) | [Lifetimes](PlayMode/OwnershipChecks.cs) | [Build](Editor/OwnershipTrials.cs) · [Trace](Interop/OwnershipTrace.js) | `replay-ownership` |
| [Surface](Runtime/SurfaceTrial.cs) | [ColorAttachments](PlayMode/SurfaceChecks.cs) | [Build](Editor/RenderSurfacesTrials.cs) · [Trace](Interop/RenderSurfacesTrace.js) | `replay-surface` |

1. Put Forms and Surface in `Assets/CanvasLab` with a reference to `UnityEngine.UI`. Add their test scripts to `Assets/CanvasTests` in a Play Mode test assembly referencing the client assembly. Use [UnsafeLab](Assemblies/UnsafeLab) and [UnsafeChecks](Assemblies/UnsafeChecks) for Ownership, with the matching folders under `Assets`.
2. Run each Play Mode test by itself in the batch Editor. Save its XML as `.work/nunit31/forms.xml`, `ownership.xml` or `surface.xml` in the repository. Verify that Unity wrote a fresh file of the same name with the `.values` extension under the project's `Builds` directory.
3. Place each observer in `Inputs`. Run the corresponding build script with Unity Pipeline. Open the signed export in Lens Studio and run [accept.mjs](../tools/accept.mjs) with the label above. Wait for the final measurement count. Forms records 590 values, Ownership 265 and Surface 418.

With uGUI 2.7, `InputField.characterLimit` counts accepted characters during programmatic validation. The test rejects both exclamation marks in `x!xy!x` and maps each x to an asterisk. A five-character limit leaves room for the last replacement, giving `**y*` and a caret at position four.

### Time the library scenes

Keep the same complete `Inputs/project-reference.txt`. Copy [LibraryPace.js](Interop/LibraryPace.js) to `Inputs` and put one scene ID per line in `Inputs/library-timing.txt` for `ccd`, `fab`, `leg`, `vrcontrol`, `spider` and `dnpui`. Run [LibraryPace.cs](Editor/LibraryPace.cs). Read each `Builds/latest-pace<id>.txt` and open its project in Lens Studio. After any Unity builds finish, run `node tools/accept.mjs <project> pace-<id> "Library timing complete" "Library timing complete" 32000`. Verify with `node --test tests/library-pace.test.mjs`.

Each run uses the live Simulator clock without input or pose transfer. The [verifier](../tools/library-pace.mjs) checks the signed export, ordered scene digests and counts against the player comparison. It keeps all 300 intervals. The comparison window uses intervals 61 through 300, including slow frames. A failed, incomplete or interrupted capture is unusable.

For an A/B comparison, build the same six scenes with both SDKs. Keep the native libraries, project preparation, graphics settings, clock and input identical. Capture each build three times, using a single Simulator with other Editors closed. Alternate which build launches first between neighboring scenes and reverse both the scene order and the pair order on the second pass. Rotate the scene order on the third pass. Preserve each group of six `pace-*.json` files in its own directory.

```bash
node tools/library-pairs.mjs control1 measure1 control2 measure2 control3 measure3
node tools/library-pairs.mjs
node --test tests/library-pace.test.mjs tests/library-pairs.test.mjs
npm run release:summary
```

With six folders the command replaces the [paired archive](library-pairs.json) and copies the first candidate run to the ordinary reports. Without arguments it reads the archive. Keep all results, including slow runs. Compare the activity counts as well as the timings. Different numbers of active objects or running scripts can change the measured workload. See [the guide](../Manual/Performance.md#measure-a-runtime-change) for the paired median and clock window.

After recording the pairs, close Unity and Lens Studio. Run `python3 -B tools/clean-validation.py --compact-pacing --verbose` to list superseded timing exports in `.work/CompatLab` and `.work/compatNN/.work/CompatLab`. Review the list and add `--apply` to reclaim the space. Each scene keeps its current build, timing results and Unity sources. The command checks the current build against the paired recording and skips changed packages, extra files, recent builds and projects with an Editor lock. Use `--keep <path>` for any other run you need.

### Check the render pipeline

Use a separate private project at `LAB/HighDefinition/.work/CompatLab` for the two HDRP examples. Use the same Unity release, macOS target, Linear color space, input packages and test scripts as CompatLab. Install `com.unity.render-pipelines.high-definition@17.7.0` in this project. Create an HDRP asset and global settings in Unity. Assign the same asset to Graphics and the active Quality level. Import the original TMP Examples & Extras and Damage Numbers Pro packages with their original scene files. Do not run a material conversion over the samples.

For `tmp28` use `28 - HDRP Shader Example` with geometry. For `dnphdrp` use `DNP_3D_HDRP` with poses. Follow the same two-reference procedure as above. Before step 6, put both rows in `Inputs/package-projects.txt` with `review` as the third column, then run [ProjectEnvironment](Editor/ProjectEnvironment.cs). The recorder in step 6 compares scene hashes across imports, checks the active pipeline and rejects missing components. The [public record](unity67-library/references.json) contains no private asset paths. The text example is part of the 84-scene catalog. The additional HDRP damage numbers comparison has its own result outside the catalog. A motion or mesh match makes no claim about HDRP shader output.

### Check shared APIs

- **Declaration inventory.** The [Unity 6.7 report](unity67-library/declarations.json) uses the signed player and Play Mode comparisons, plus the separate C# clients. Its counts distinguish compiled declarations, executed call sites and method body entries. The [project usage survey](../Manual/Usage.md) has a different corpus and groups overloads.
- **Tasks and cleanup.** [ExceptionCases](Runtime/ExceptionCases.cs) runs in Unity, .NET 10 and a standalone Lens. The [verifier](../tools/exception-evidence.mjs) keeps the distinct results when a filter calls a second filtered catch that rethrows. Verify the .NET result with `dotnet run --project Validation/Metadata/ExceptionReference.csproj`.
- **Manual examples.** In a prepared SampleLab, run `node tools/guide-examples.mjs --stage` to copy the exact [async](../Manual/Async.md) and [GPU](../Manual/GPU.md) snippets into their validation assemblies. Run [GuideChecks](PlayMode/GuideChecks.cs) as a Play Mode test and save the NUnit result in `.work/nunit31/guide.xml`. Run [GuideTrials](Editor/GuideTrials.cs) and use `guideexamples` for the Simulator label. The test checks cancellation, the surviving round and the GPU total.
- **HTTP.** [Transfer contracts](Runtime/TransferTrial.cs), [local files](Runtime/LocalRequestTrial.cs), [HTTPS](Runtime/RequestTrial.cs), [method, header and redirect cases](Runtime/HttpTrial.cs) and [version and trailer checks](Runtime/ProtocolTrial.cs) run in Unity and the Simulator. [The local service](../tools/http-lab.mjs) exercises both direct access and the same-origin server endpoint. Use only private test data on loopback. The [six Unity 6.7 transport receipts](http-evidence.json) include checksums for the runtime, clients and Play Mode results. Copy [the UTF-8 fixture](Fixtures/archive-note.txt) to `Assets/StreamingAssets/Archive/résumé 02.txt` before running the local file check. Use the Simulator labels `transport-transfer`, `transport-requests`, `transport-localfiles`, `transport-http-direct`, `transport-http-adapter` and `protocol`. The [trailer comparison](simulator/protocol.json) also checks the body size, dictionary counts and individual fields from the completion callback and the coroutine. The Unity 6.2 declaration inventory has its own receipts. Separate comparisons exercise [request and response headers](simulator/headers.json), [disposal](simulator/ownership.json), [file and texture downloads](simulator/downloads.json) and [bundle transfers](../Manual/AssetBundles.md#check-the-evidence).

## Analyze the 3D games

The [two full project scans](game-analysis.json) use **Analyze**. They do not build a Lens or run the games. Keep these measurements separate from the playable project checks.

1. Get the exact commits and Git LFS assets linked from [the 3D guide](../Manual/Projects.md#test-a-large-3d-project). Keep the originals. For each copy, install the bridge and Unity Pipeline 1.1.0. These scans used Unity 6000.2.6f2 on macOS with the project's URP 17.2.0, original enabled scenes and unchanged C# under `Assets`.
2. Start the copy in batch Edit Mode. Place [GameAnalysis.cs](Editor/GameAnalysis.cs) under `AgentScripts`. Run `unity command --project-path "$PROJECT" script eval --result-only -- --file AgentScripts/GameAnalysis.cs --timeout 650`. The script starts at the first enabled scene, includes all enabled build scenes and opts into Cinemachine, Splines and the legacy post-processing package when installed.
3. Keep the full report private. Compare `summary.json` with the corresponding project in the scans. The source digest is SHA-256 over a UTF-8 list of C# files sorted by ordinal relative path. Each line contains the lowercase SHA-256, two spaces, the path starting at `Assets/` and a line feed. Check the digest against a clean checkout and compare each enabled scene byte for byte.
4. Inspect `errors` and `warnings` by diagnostic code. A script count includes repeated instances. The method count measures compiled bodies across assemblies. Neither count proves execution.

### Optional 3D Game Kit stress test

The short [regression fixture](../tests/ascent.test.mjs) stops at checkpoint five. It checks that an incomplete replay earns no credit. Use a smaller game for regular performance checks. Aim for at least 30 Simulator frames per wall-clock second during gameplay. Keep the measured rate separate from the timestamps supplied to the game and confirm device performance on SPECS.

Use the same unmodified game copy and the original three enabled scenes. Keep all source, data, generated projects and screenshots local. The [input driver](Interop/AscentTrace.js) sends the title button, steering, jump and staff commands through the game's screen panel. The replay advances game time at 30 Hz through the first fall, 10 Hz from recovery through Level 1 and 30 Hz in Level 2. These are simulation settings. Hardware tracking, timing and material fidelity need separate checks.

1. Copy [AscentTrials.cs](Editor/AscentTrials.cs) and `AscentTrace.js` to `AgentScripts`. Run the build from a clean batch Editor with the same command as the analysis, substituting `AgentScripts/AscentTrials.cs` and allowing a 960-second timeout. Check all three scene hashes, the digest for 274 C# files and the package ID. This uses the Adaptive hand panel, 128-pixel texture ceiling, no automatic retries and a local media origin.
2. From the repository root, set `BUILD` to the directory recorded in `Builds/latest-delivery.txt`. Run `node tools/content-preview.mjs "$BUILD"`. Wait for **Ready** and keep this terminal open. The server limits requests to the build’s binary files at `127.0.0.1:19866`. Do not send a loopback build to a device.
3. Open only the generated `Project/PolySpecs.esproj` for this test in Lens Studio, pause the Interactive preview and run this command from a second terminal. Allow time for the complete game sequence. Leave the Simulator running without restarting the Lens.

```sh
node tools/accept.mjs "$BUILD/Project" ascent 'Level2 movement PASS' '' 390000
python3 -B tools/parity.py --all --open
```

4. Close the test project and stop the local server with Control-C. For a completed run, compare the resulting `simulator/ascent.json` record with the [source scan](game-analysis.json). It requires one continuous Simulator stream, a return to the first checkpoint after falling, a staff combo, all five checkpoints, the three switches, a new player and camera, movement after the transition, and six distinct panel images. Additional deaths can change the time and number of jumps. An image digest detects repeated frames and a brightness check rejects blank frames. Neither compares shading to Unity.

### Complete a Boat Attack race

Run this independently of the build scans. Keep the game, generated Lens and captured frames private. The [driver](Interop/RegattaTrace.js) reads the original UI and race state. It sends rays through the screen controls and uses a fixed simulation step of 50 ms. A slow Simulator can take much longer than game time to finish.

1. In the same clean Boat Attack copy, put [RegattaTrials.cs](Editor/RegattaTrials.cs) and `RegattaTrace.js` in `AgentScripts`. Run the C# script as above. This builds all four scenes with **Driving**, a 128-pixel texture limit and no automatic texture retries. Check the reported source hash, scene hashes and package signature.
2. Open the resulting `Project/PolySpecs.esproj` in the SPECS Simulator. From this repository run the command below, replacing `$BUILD` with the absolute path to the export. Leave this preview open. A restart, a log gap or a Simulator warning invalidates the run.

```bash
node tools/accept.mjs "$BUILD/Project" regatta '4 new boats, throttle PASS' '4 new boats, throttle PASS' 220000
node --test tests/game-window.test.mjs tests/regatta.test.mjs
```

3. Inspect the [race results](simulator/regatta.json). Check the menu taps, four gate times, lap time, place, rematch and throttle. The driver requires a reset clock and four new boats. Compare the elapsed milliseconds and frame count separately. Six sampled views check for changes in the game image. They cannot establish a pixel match to Unity.
4. For a separate culling comparison, work in a private copy of the driver. Remove `observe(s,output);` and append [RegattaVisibility.js](Interop/RegattaVisibility.js). Rebuild and preview without recording a race result. At five stationary views, this compares every RGB pixel before, during and after disabling visibility culling. Expect zero changed pixels in the repeated captures and across the switch. A difference in repeated captures indicates that the frame is still moving.

## Reproduce player code and input checks

Use a disposable Unity 6000.7.1f1 URP project with the bridge, Input System and Unity Pipeline. Save an empty scene before testing. For each check below, copy the indicated scripts from [Runtime](Runtime) to `Assets`. Place the linked Editor script and matching [trace](Interop) in `AgentScripts`. Run the Editor script with `script eval` in batch Edit Mode and open the resulting Lens in SPECS Simulator. Require the final trace and check the log for exceptions.

| Build script | Inputs | Simulator evidence |
| --- | --- | --- |
| [PlayerDataTrials](Editor/PlayerDataTrials.cs) | Both Routes folders from [Assemblies](Assemblies), the [Resources folder](Fixtures/PlayerData/Resources), ReferenceTrial, ReferenceCatalog, RoutesTrial, DirectoryTrial, HudTrial, MeshSprayTrial, MeterTrial, ScoreProbe, ScoreRecord and TreeProbe | [259 checks](simulator/playerdata.json) including an optional enum parameter defined across assemblies and cyclic managed references |
| [ActorTrials](Editor/ActorTrials.cs) | ActorTrial, ActorStamp, FourActor and StageStamp | [Controller evaluation and behaviour identity](simulator/actors.json) |
| [AmbientTrials](Editor/AmbientTrials.cs) | AmbientTrial | [Lighting changes and shader coefficients](simulator/ambient.json) |
| [CockpitTrials](Editor/CockpitTrials.cs) | Import [Rally.inputactions](Fixtures/Rally.inputactions) and run [RallyGenerate](Editor/RallyGenerate.cs) before copying RallyTrial. Keep the generated wrapper unmodified. | [Generated actions and simultaneous touches](simulator/cockpit.json) |
| [PairingTrials](Editor/PairingTrials.cs) | RosterTrial, PortsTrial, PortTrial, SwitchTrial, UserTrial and ProcessorTrial | [Players, pairing and processors](simulator/pairing.json) |

Input traces inject logical device events. They cannot establish Bluetooth device behavior or hand tracking on physical glasses.

## Games

[Arcade build reports](arcade.json) record 22 signed SPKs, including the ARM64 native library. Each package passed the size and signature checks and ran for 60 scripted runtime frames. A Node test runs game logic without the Lens renderer. [Simulator reports](simulator) capture separate Lens Studio runs. A clean launch alone does not prove a full playthrough.

The [Unity Play Mode suite](play-mode.json) exercises XRI and uGUI with scripted input. See [the release summary](../Manual/Releases.md#compatibility-at-a-glance) for current counts, Unity versions and signed sample sizes. [Device observations](device.md) cover Orbit Foundry, Lantern Trail, XR Hands and live play.

| Check | Recorded result | Boundary |
| --- | --- | --- |
| [Bindings](simulator/remap.json) and [PlayerInput](simulator/routes.json) | 45 values, 28 labels and 4 operations. 120 PlayerInput comparisons in four notification modes | One user with explicit test input. |
| [Input System samples](simulator/actions.json) and [installed picker](simulator/kit-picker.json) | Five performed and canceled pairs in the component test, three launches in the published picker | Synthetic keyboard, gamepad and hand events. |
| [Sample menu](simulator/menu.json) | Original menu selection, derived Button submit, direct poke, ray and custom geometry | Five unchanged files from two repositories with an input adapter and an authored test scene |
| [Gradient and pointer queries](simulator/deck.json) | Five stream checks, ten hit checks and a clipped mesh upload | One world panel, a rectangular mask, a box and a tile |
| [Legacy text](simulator/typepanel.json) | 1,296 Unity layouts and nine property checks | One Unity font. The separate offline test varies width in 48,640 cases. Glyph pixels use the Lens face. |
| [Dynamic shapes](simulator/primitive.json) | Six meshes and 66 matching values | Default renderers, collider types, bounds and ray hits |
| [Installed guide](simulator/kit-pulse.json) | Two cubes, one mesh and 12 triangles | Both scripts self-remove in speed order |
| [Object lifecycle](simulator/spawn.json) | 211 values at four frame boundaries from Unity Play Mode | Created scripts, asset copies, repeated types, message delivery and removal |
| [Runtime dependencies](simulator/factory.json) | A body required by a script falls through a gate with one enter and exit and no Update on the disabled receiver | Box2D included without a Rigidbody2D token in the compiled program |
| [PICO generator](simulator/workshop.json) | 12 surviving renderers, 4,116 matching indices and 8,400 geometry values within 0.0001 | Unmodified MeshGenerator in a private test scene. Excludes the PICO inspector, save function and complete app |
| [Lightwell](simulator/kit-well.json) | Solve three grids with ray and poke input. Check mesh orientation, star materials, controls and reset | [Replay](Interop/LightwellTrace.js) |
| [Echo Keys](simulator/kit-echo.json) | Play 12 notes in three rounds with a wrong answer, a replay, ray input and a poke reset. Check the meter against synthesized audio | [Clean launch](simulator/echo-keys.json) and [scripted play](simulator/echo.json) |
| [Sample buffers](simulator/sample-data.json), [analysis](simulator/audio-meter.json) and [WAV requests](simulator/audio-download.json) | Compare runtime edits, pitch, stereo channels, pause, reverse, stream callbacks and six FFT windows | Use the [audio check instructions](#compare-audio-ordered-collections-and-large-trigger-scenes) |
| [Stride Sync](stride.json) | Compare one Humanoid clip on two Avatars for two cycles, ten joints, root motion and four foot contacts per Avatar. Race at six update schedules. | [Standalone](simulator/stride-motion.json) and [installed SDK](simulator/kit-stride.json) with scripted pinch, poke, cancellation and reset |
| [Breakwater](simulator/kit-breakwater.json) | Check hint, focus, cancellation, simultaneous ray and poke, terrain clearance, mid-trip reset and three crossings | Installed packages, Unity Play Mode and Lens Studio Simulator |
| [Focus](xri-focus.json) | 25 transitions × 28 readings. Two groups, callback ordering, a mesh and collider swap, single-owner handoff and manager cancellation | Pinned original XRI example, Unity Play Mode, four exported schedules and [Simulator](simulator/focus.json) |
| [Channel](simulator/channel.json) | Use the C# snippet from the terrain guide unchanged. Compare two cuts, adjacent samples, center ray hits and the restored asset | Installed tarballs and Lens Studio Simulator |
| [Highland](simulator/highland.json) | Height and hole edits, sampled albedo weights, neighbors, rescaling and collision | Unity grid and Lens Studio Simulator |
| [Granite](simulator/granite.json) and [Ridge](simulator/ridge.json) | Sixteen collision mesh recooks, a convex clone, terrain edits, Recast navigation and native landings | Geometry queries and native tests in the desktop simulator |
| [Summit](simulator/summit.json) | 750 mesh coordinates from ten strokes, display dimensions, wheel inputs and collection of scene sources | Two [pinned scripts](summit.lock.json) in a private Unity project and Lens Studio Simulator |
| [Updraft](simulator/kit-updraft.json) | Two controls, one hand per instrument, then swap ray and finger. Cancel an active drag, reset during a flight and complete three deliveries. | Installed packages, Unity Play Mode and Lens Studio Simulator. |
| [Control comparison](xri-controls.json) | [Six unchanged XRI examples](simulator/controls.json). 46 poses, 59 values per pose, maximum error below 0.00000012. | Focused scenes using the original scripts. |
| [Socket comparison](xri-sockets.json) | [Grid and lock sockets](simulator/sockets.json). Ten transitions and 260 exact matches. | A two-by-two grid, one separate socket and six tiles. |
| [Profile](simulator/profile.json) and [detail](simulator/detail.json) | 61 settings, 28 host checks, twelve color samples and a screen-size change. | Desktop timing, local quality state and direct LOD changes. |
| [Quality scripts](simulator/tiers.json) | Eight original scripts, 19 checks and two camera views. | The PICO repository contributes a bundled TMP sample camera. No PICO system services run. |
| [Debug drawing](simulator/sketch.json) and [board arrays](simulator/matrixboard.json) | 22 span and 39 board observations. Solid shapes, duration, selection and depth. | Managed storage and fixed-size debug buffers. |
| [Field Notes](simulator/kit-photo.json) | Hover, pinch, direct poke, zoom, three distinct frozen portraits and reset | Unity Play Mode, six portable rates and a signed standalone build from installed packages |
| [Camera matrices](simulator/optics.json), [targets](simulator/targets.json) and [commands](simulator/commands.json) | 3,249 camera, 601 texture and 76 command values | Unity reference, three portable rates and Lens Studio |
| [Material catalog](simulator/paletteinfo.json) and [pipeline events](simulator/pipeline.json) | 210 shader observations and 15 callback checks | Property metadata, array copy rules and a pooled command buffer |
| [Camera views](simulator/aperture.json), [lens shift](simulator/shift.json), [URP stack](simulator/stack.json) and [draw batches](simulator/batch.json) | Pixel comparisons and draw retirement | Explicit targets, point sampling, shifted perspective, orthographic offsets, depth and overlay order |
| [Robodash](simulator/mosaic.json) and [Gamekit3D](simulator/looking.json) | Six camera and UI scripts plus one mirror component | Pinned C# files in isolated test scenes |
| [Glowbrook](simulator/kit-brook.json) | Pinch and poke, rejected routes, four wide link crossings, three fireflies, return home and reset | Unity Play Mode, nine portable frame rates and a standalone export from the installed tarballs |
| [Navigation](simulator/nav.json) | 898 reference values including queries, point and wide links, registration, removal and area filters | Unity Editor and Lens Studio. Baked path geometry lacks the detail height surface |
| [Walking](simulator/walk.json) | [25 runs](navigation-motion.json), 3,590 frames and 39,490 values. [Twelve link cases](Fixtures/walk/links.json) add 2,273 frames | Play Mode compared with portable replay. The Simulator separately checks the six-metre walk |
| [Passing and carving](simulator/crossing.json) | Two agents pass. One returns around a moved box. Turning carving off restores the direct route | Functional agreement, different steering paths |
| [Baking](simulator/bake.json) and [source collection](simulator/sources.json) | 133 and 149 Unity comparisons across bounds, area changes, masks and async rebuilding | Native host replay and macOS Simulator. The ARM64 build needs device testing |
| [Islands](simulator/islands.json) | Click, custom link, Timeline, roaming and surface reactivation | Eight unchanged scripts in a new scene, [identified by hash](navigation.lock.json) |
| [Pocket Rail](simulator/rail-play.json) | Pinch, poke, five deliveries, win and restart. [Play Mode pose reference](Fixtures/rail/reference.json) includes 334 sampled positions and weights. Maximum error 0.595 mm or less | Unity, nine portable rates, Lens Studio and [package install](simulator/kit-rail.json) |
| [Graph](simulator/graph.json) and [clock](simulator/clocks.json) | 1,781 graph comparisons and 210 timing and lifecycle checks | Manual and automatic playback |
| [Clips](simulator/clips.json), [overrides](simulator/overrides.json), [controller](simulator/machine.json) | Pose and layer mixing, clip replacement, state and transition queries | Unity and exported C# |
| [Director](simulator/director.json) and [layers](simulator/layers.json) | 402 playback observations and 320 masked values, plus track and marker comparisons | Generic animation, controls and signal tests |
| [Mixers](simulator/mix.json), [tracks](simulator/tracks.json), [XRI](simulator/lever.json) | 1,040 mixer values, 1,968 Timeline values, lever release and cancellation | Isolated scenes using 22 original components |
| [Pose](simulator/pose.json) and [Color](simulator/palette.json) | 215 type and rotation checks, 1,102 checks including all 157 named colors | Unity values and standalone replay |
| [Ferry Desk](simulator/desk-trace.json) | Five text and number sessions, two themes, scroll arrows, page buttons, two rejected bookings, three accepted passes and restart | Scripted input on the game panel. The [installed sample](simulator/kit-desk.json) uses the same replay. |
| [Forms](simulator/entry.json) · [lists](simulator/manifest.json) · [motion](simulator/metro.json) | Ten change and focus events, 144 rows in seven elements, 64-pixel scroll steps and 36 animation values | Selected components from Bitesize, Bagel Express and Megacity Metro. See [reproduction steps](#reproduce-ui-toolkit-checks). |
| [Sky Dial](simulator/sky-trace.json) | Two independent captures, crossing rays, single-hand interruption, direct pokes, three links and Reset | Play Mode, six offline rates, Simulator and [fresh package install](simulator/kit-sky.json) |
| [UI Toolkit bindings](simulator/views.json) | 630 comparisons over 42 updates against a Unity panel | Inherited data sources, nested paths, changes and converters |
| [UI Toolkit painting](simulator/paint.json) | 120 bars, four shapes, six paint callbacks and four projected corners | [Five software comparisons](painting.json) against Unity render textures. Three unchanged private components |
| [Glasswing](simulator/glasswing-trace.json) | Five pairs with simultaneous rays, one hand, two direct pokes, interruption and a poke to restart | Separate Unity Play Mode test including a mouse-to-touch handoff, six offline rates and Lens Studio Simulator |
| [Touch recording](simulator/touches.json) | 29 updates and 3,980 values, including 105 callback records | Unity Input System 1.14.2, standalone Simulator and portable JS |
| [Upstream input scripts](simulator/touchlab.json) | 18 contacts, legacy and raw device markers, 293 offline assertions, reused controls and idle timeout | Five byte-verified scripts on original test objects. Excludes full upstream projects |
| [Dusk Rally](simulator/rally-trace.json) | Ray overshoot, reverse, three parking stops and poke reset | A separate [182-trial study](rally-motion.json) checks the translational and angular errors against Unity Play Mode. |
| [Wind Chimes](simulator/kit-chimes.json) | Three measured cloth contacts, two hand-ray selections, a direct poke to calm the ribbon and a poke to reset. | Uses a generated scene from the installed Unity packages and scripted hands in Simulator. |
| [Port Shift](simulator/port-trace.json) | One miss, three deliveries on actual collider contacts and a poke to reset | Scripted hands in Lens Studio. The local CPU test also runs at 15, 24, 30, 60, 90 and 120 Hz. |
| [Editor policy](edit-mode.json) | Budget clamps, panel configuration, material input validation, graph compilation, inline UXML styles and effect capture | Package test assembly in Unity Edit Mode |
| [SDK download](simulator/kit-install.json) | Built 16 sample scenes and four guide checks with the three local tarballs. Each has a signed package and a Simulator checkpoint | See [the sample list](Editor/ConsumerTrials.cs) and the individual kit reports in [simulator](simulator) |
| [Starter project](starter.json) | Clean extraction, 22 scenes, no missing scripts, broken references or blocking errors. Ferry Desk reports PS146 for measured UXML. Beacon Atlas reports PS334 for the host keyboard. Echo Keys reports PS369 for pre-spatial audio analysis. [Orbit Foundry](simulator/kit-starter.json) exported and passed the signature check | Embedded packages. Fresh Unity import and 60 Lens Studio frames |
| [UI renderer](simulator/graphics.json) | 14 compiled checks covering hit padding, independent tint, inherited opacity and fades | 750 ray and 750 fingertip comparisons against Unity rectangles run offline. |
| [Image frames](pictures.json) and [linear layers](pictures-layers.json) | 94,578 foreground pixels, zero coverage differences. Mean RGB error 16.66 and 0.06 | Offscreen PNG results across three configurations. Separate [mesh and input tests](../tests/pictures.test.mjs) sample 1,071 meshes and 7,904 ray and fingertip locations. |
| [Canvas masks](canvas-masks.json) and [linear layers](canvas-masks-layers.json) | 166,828 foreground shape pixels, zero coverage differences. Compares text intervals independently | Glyph outlines and font metrics differ. The empty former parent of a moved mask must contain no visible pixels. |
| [Menu choices](simulator/choices.json) and [Selectable states](simulator/transitions.json) | 25 script checks and a mixed-hand menu replay. 20 Animator and Sprite Swap state checks | Generated fixtures use real uGUI components and a TMP flag list. Five offline time steps. |
| [ScrollRect](simulator/scroll.json) | 2,352 fields over 48 configurations, simulator tolerance 0.002 | Five offline time steps use a tighter tolerance of 0.0001. |
| [UI coordinates](simulator/canvas-space.json) | Native marker position after a captured drag outside the original hit area | Two camera modes, 360 numerical samples, five bounds and 14 layout snapshots checked offline. |
| [XR Hands CPU timings](hand-frames.json) | Twelve controlled runs on two sample scenes. See [the protocol](#reproduce-the-xr-hands-timing-comparison). | Synchronous translated tick in Simulator. Excludes camera capture, sensor processing, GPU completion and display latency. |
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
| [3D rendering](forward.json) and [linear layers](forward-layers.json) | 2,916 locations on 36 panels under three light types. Mean absolute errors of 0.79, 0.93 and 0.99 per 8-bit channel by default. The transparent patch improved from 14 levels peak to 1 with linear blending. | Lossless virtual cameras against Unity Mobile URP. See also the [runtime edit sequence](simulator/lit.json). |
| [Default line](simulator/ribbons.json) | 1,024 samples across two backgrounds, maximum error one level per channel | Active-color conversion on and off. Tests constant, gradient and textured strips. |
| [Wrist falloff](simulator/wrist.json) and [XRI material](simulator/xr-wrist.json) | Each checked 2,048 positions on two backgrounds with and without grain | A white test chart over black and blue. No user camera capture. |
| [Six billboard settings](simulator/sheets.json) | 288 Unity bakes, 3,456 vertex coordinates, largest absolute difference 0.283 µm | Lens mesh readback, compare positions after undoing the Z reflection |
| [Folded mesh](simulator/confetti.json) | 1,728 coordinates, 432 motion values, 106 ring positions and a collision callback | Selected plane and world hits |
| [Runtime emitter](simulator/flight.json) | 96 paths and 1,632 values | Creates the emitter in C#, reads back velocity and sprite sheet UVs |
| [XRI vignette](simulator/comfort.json) | 72 captured frames of overlap, interruption, unscaled time and release | Replays Unity’s elapsed intervals and reads the Simulator aperture |
| [Live Glasswing](live-wing.json) | 28 acknowledgements. Native Simulator checked both lights after each matched gesture. Five pairs, lost tracking, restart and no extra snapshot during the flight | Unity Play Mode with a matched 16:10 camera and synthetic input over loopback |
| [Live materials and graphics](live-material.json) | 27 native acknowledgements including the initial state, 16 frame updates, three asset refreshes and seven multi-touch steps | Unity Play Mode and Lens Studio Simulator over loopback |
| [Geometry](geometry.json) | 1,440 rays and 1,048 contact comparisons, no classification disagreements | Sampled supported shapes. Full dynamics can diverge. |
| [Animator events](simulator/loop.json) | 516 Unity state samples across five intervals, plus 120 Simulator values at 6 Hz | Six actors, loop boundaries, skipped states and zero-duration exits |
| [Cue Sheet](simulator/cue-sheet.json) | 1,294 matching values, including 60 callbacks | Events, blend weights, pooling, legacy playback and runtime curves |
| [Animation](animation.json) | 200 frames, including 40 blend frames, no state differences | Selected controller, parameters and tracks |
| [Skin](skinning.json) | 8,925 vertex comparisons over 25 poses, maximum error below 0.000006 world units | One six-joint fixture compared with BakeMesh |
| [Controller behaviour](behaviours.json) | 35 isolated C# files from 17 projects matched across 120 frames and 101 fixed steps | Selected public fields and trajectories. Surrounding projects excluded. |
| [Numeric scenes](matrix.json) | 426 fixtures from 31 projects passed structural, packaging and logic smoke checks | Numeric transforms, built-in shapes and physics data only |
| [Data-only scenes](raw.json) | 27 scenes from three projects passed the same stages | Restricted serialized scenes and replacement materials, no application logic |

The [project inventory](survey.json) records lexical matches in 41 [pinned repositories](projects.lock.json). [Scene inventory](scenes.json) records serialized dependencies. These are migration aids. No coverage percentage or full-game claim can be inferred from them. See [compatibility](../Manual/Compatibility.md).

## Reproduce Unity 6.7 AssetBundle loading

[Read the content matrix](../Manual/AssetBundles.md#choose-content-and-compression) before choosing a test. The seven [signed recordings](simulator) cover 278 checks and 1,249 values. They compare asset and game state. They do not measure headset performance or visual fidelity.

```sh
node --test tests/asset-bundles.test.mjs tests/archive-67.test.mjs tests/unityfs9.test.mjs
node tools/asset-unity67.mjs
```

To generate fresh data, run Unity 6000.7.1f1 in batch mode on a disposable macOS project at `.work/SampleLab`. Use the current SDK, the StandaloneOSX target, a saved empty scene and the [runtime](Assemblies/UnsafeLab) and [test](Assemblies/UnsafeChecks) assembly definitions in `Assets/UnsafeLab` and `Assets/UnsafeChecks`. Keep all sample client types in the same assembly as the source bundles.

| Name | Extra runtime files | Action |
| --- | --- | --- |
| Bundle | None | Read assets, load subassets, verify stream and file offsets and recompress. |
| Depot | DepotRoute.cs, DepotStation.cs | Load three dependent bundles, clone, detach and reopen. |
| Transit | DepotMap.cs | Resolve shared and cyclic managed objects across concrete types. |
| Gantry | GantryRelay.cs, GantryHub.cs | Load a data asset, reach a prefab child and mutate independent clones. |
| Yard | GantryRelay.cs, GantryHub.cs | Reuse Gantry's bundles. Link the scripts through the text manifest and send a message. |
| Pulley | None | Move 2D and 3D actors and check the collider shapes, location queries and material links. |
| Crane | CraneSwitch.cs | Invoke dynamic and constant persistent listeners on two independent clones. |

1. Copy the corresponding `Runtime/<Name>Trial.cs`, `Runtime/<Name>Player.cs` and extra runtime files into the runtime assembly. Put `PlayMode/<Name>Checks.cs` in the test assembly and `Interop/<Name>Trace.js` in `Inputs`. Evaluate the Editor scripts using the Unity CLI in the lab project. Do not import those scripts into Assets.
2. Run `Editor/<Name>Inputs.cs` once to generate the bundles. Run `Editor/<Name>Stage.cs` to stage the files in StreamingAssets. For Yard, keep the exact same Gantry files. Running Stage again removes that test's staged files.
3. Run only `PolySpecs.Measurements.<Name>Checks` in Play Mode and retain the NUnit result at `.work/nunit31/<lowercase name>.xml` in the repository. Run `Editor/<Name>Reference.cs` and launch the generated macOS player with Metal and `-logFile` set to `player.log` in its build folder. The log must show a pass and the measured values.
4. Evaluate `Editor/<Name>Trials.cs`, open the generated Lens Studio project and run the comparison from the repository root. For example, `node tools/accept.mjs "$EXPORT/Project" gantry "Gantry | 33 checks" "72 measurements PASS" 114000`. The comparison reads the exact bytes in the player, the Lens, and the local staged files. Keep them in place through verification.
5. For the Bundle round trip, build the [host codec](../Playground/Packages/com.polyspecs.bridge/Native~/build-archive.py) with `--host-only --output .work/archive --node-headers "$NODE_INCLUDE"`, where the include directory contains `node_api.h`. Run `node tools/asset-unity67.mjs --stage`, evaluate [BundleReadback](Editor/BundleReadback.cs) in Unity, then run `node tools/asset-unity67.mjs --write`. The check compares decompressed bytes, CRCs and six Unity loads. Keep [bundle67.json](simulator/bundle67.json) separate from the [local HTTP fixture](simulator/bundle.json).

## Reproduce local asset groups

Use a disposable Unity 6000.7.1f1 project named `Catalog`. Install the bridge tarball, Addressables 4.2.0, Unity Pipeline 1.1.0, the Unity Test Framework and Performance Testing 6.7.0. The last package writes the NUnit XML used for this comparison. Use the built-in render pipeline with a saved, empty scene and the **Use Asset Database** Play Mode script. Keep the default local load path, catalog keys and labels enabled. Use a fresh catalog.

1. In `Assets/AddressLab`, place [ShelfTrial](Runtime/ShelfTrial.cs) and [the assembly definition](Runtime/PolySpecs.AddressLab.asmdef). In `Assets/AddressTests`, place [ShelfChecks](PlayMode/ShelfChecks.cs) and [the test assembly definition](PlayMode/PolySpecs.AddressTests.asmdef). Put [ShelfTrace](Interop/ShelfTrace.js) under `Inputs`.
2. With the batch Editor, evaluate [ShelfSetupTrials](Editor/ShelfSetupTrials.cs) from `AgentScripts/ShelfSetupTrials.cs`. This creates four prefab entries and an Addressable folder with two text assets. The game uses three prefabs, including one with two labels. Verify the extra prefab is absent from the Lens.
3. Run `PolySpecs.Measurements.ShelfChecks` in Play Mode. Keep the NUnit result at `.work/nunit31/shelf.xml` in this repository and leave `Builds/shelf.values` with the project. Evaluate [ShelfTrials](Editor/ShelfTrials.cs) and open the exported project in Lens Studio.
4. Run the following commands from the repository root. The verifier checks the [signed comparison](simulator/shelf.json), both binary records, the catalog and the inputs to the build.

```sh
marker='Shelf | 34 checks, 49 measurements PASS'
node tools/accept.mjs "$EXPORT/Project" shelf "$marker" "$marker" 109000
node --test tests/shelf.test.mjs tests/addressables.test.mjs
```

Repeat the steps for [Stockroom](Runtime/StockroomTrial.cs) using the same setup and catalog. Copy its [Play Mode test](PlayMode/StockroomChecks.cs) and [trace](Interop/StockroomTrace.js), save `stockroom.xml`, and evaluate [StockroomTrials](Editor/StockroomTrials.cs). Accept with label `stockroom` and marker `Stockroom | 16 checks, 21 measurements PASS`. The [second run](simulator/stockroom.json) expects PS486. It selects the fourth prefab at runtime. Run `node --test tests/stockroom.test.mjs` to check the records.

## Reproduce video playback

Create a Unity 6000.7.1f1 macOS project named `Films` with Product Name **PolySpecsFilms**. Use the released bridge, Unity Pipeline 1.1.0, Input System 6.7.0, XR Hands 1.10.0 and the Test Framework. Start from a saved empty scene. Install FFmpeg with libx264, AAC and libvorbis. The two test patterns run for two seconds each.

1. Copy [ReelTrial.cs](Runtime/ReelTrial.cs), [ProjectorTrial.cs](Runtime/ProjectorTrial.cs) and [their assembly](Runtime/PolySpecs.FilmLab.asmdef) to `Assets/FilmLab`. Put [ReelChecks.cs](PlayMode/ReelChecks.cs), [ProjectorChecks.cs](PlayMode/ProjectorChecks.cs) and the [test assembly](PlayMode/PolySpecs.FilmTests.asmdef) in `Assets/FilmTests`. Place [ReelTrace.js](Interop/ReelTrace.js) and [ProjectorTrace.js](Interop/ProjectorTrace.js) in `Inputs`.
2. Run `node tools/film-lab.mjs create /path/to/Films` once to create the movies. Start `node tools/film-lab.mjs serve /path/to/Films`. Write the printed port number to `Inputs/film-port.txt` in the project. This loopback server only serves the two generated clips. The private Projector Lens uses HTTP on the same Mac. Use HTTPS for production.
3. Run each Play Mode test separately in batch mode with the macOS standalone target. Save the NUnit XML including the log messages in `.work/nunit31/reel.xml` and `.work/nunit31/projector.xml` under this repository. Keep the binary reference values in the project’s `Builds` folder.
4. With the empty scene active, use Unity Pipeline to evaluate [ReelTrials.cs](Editor/ReelTrials.cs) and [ProjectorTrials.cs](Editor/ProjectorTrials.cs). Open each signed project separately in Lens Studio. Substitute the exported Project paths below. Keep the loopback server up until Projector finishes, then close it. To repeat the latest signed Projector test after closing the server, use `node tools/film-lab.mjs replay /path/to/Films`. This reuses the port in the exported scene. A new `serve` command picks another port and needs a fresh build.

```sh
node tools/accept.mjs "/path/to/Reel-export/Project" reel "Reel | 54 checks, 120 measurements PASS" "Reel | 54 checks, 120 measurements PASS" 69000
node tools/accept.mjs "/path/to/Projector-export/Project" projector "Projector | 28 checks, 59 measurements PASS" "Projector | 28 checks, 59 measurements PASS" 69000
node --test tests/movies.test.mjs tests/video.test.mjs tests/reel.test.mjs tests/projector.test.mjs
```

[Reel](simulator/reel.json) verifies a shared clip, independent positions and muted audio routing. [Projector](simulator/projector.json) checks source replacement, offline files and a fitted render target. Both runs check real decoder output in the Simulator. Neither checks audible sync or sustained performance on glasses.

## Reproduce the touch and pen checks

Tapping uses the sample’s real-time beat. The Unity fixture schedules a 50 ms press through the Input System, checks the target and collider are still live at release and requires the original script to award points. The other levels use a fixed game clock.

Start with [Unity’s Touch Samples](../Manual/Touch.md#run-the-unity-touch-samples). Name the Unity project directory `ContactGame`, set Product Name to **TouchSamples** and use the macOS player target. Keep the original input files listed in [touch-samples.json](touch-samples.json) in this private project. Use the released bridge, Input System 6.7.0 and the Test Framework.

1. Copy [DigitizerTrial](Runtime/DigitizerTrial.cs) and [its assembly](Runtime/PolySpecs.DigitizerLab.asmdef) into `Assets/DigitizerLab`. Copy the [Contact](PlayMode/ContactChecks.cs) and [Digitizer](PlayMode/DigitizerChecks.cs) checks with their corresponding `.asmdef` files into `Assets/ContactTests` and `Assets/DigitizerTests`.
2. Copy [ContactTrace](Interop/ContactTrace.js) and [DigitizerTrace](Interop/DigitizerTrace.js) into a project-level `Inputs` folder. Create a `Builds` directory. Open `Assets/Demo/Scenes/Menu.unity` in batch mode.
3. Run each Play Mode class separately. Save the NUnit results in this repository as `.work/nunit31/contact.xml` and `.work/nunit31/digitizer.xml`. Keep the matching `.values` files in the Unity project. Reopen the menu and run [ContactTrials](Editor/ContactTrials.cs) and [DigitizerTrials](Editor/DigitizerTrials.cs) in the Editor.
4. Open each exported project in Lens Studio and run its command from this repository. Replace the example path with the corresponding `Project` directory. The [verifier](../tools/touch-samples.mjs) checks source digests, the installed tests, all measurement pairs and the on-screen drawing.

```sh
node tools/accept.mjs "/path/to/Contact-export/Project" contact "Contact | 31 checks, 39 measurements PASS" "Contact | 31 checks, 39 measurements PASS" 69000
node tools/accept.mjs "/path/to/Digitizer-export/Project" digitizer "Digitizer | 162 checks, 347 measurements PASS" "Digitizer | 162 checks, 347 measurements PASS" 69000
```

The [contact result](simulator/contact.json) allows 0.00001 for normalized screen coordinates. The [pen and touch packet result](simulator/digitizer.json) compares all 347 values exactly. Both runs use synthetic input. The five short timing windows cannot establish sustained performance on glasses.

## Reproduce the Input Recorder tests

Create a separate Unity 6000.7.1f1 project named `Events` with Product Name **PolySpecsEvents**, a saved empty scene and a `Builds` folder. Install the released bridge, Input System 6.7.0, XR Hands 1.10.0, the Unity Test Framework and Unity Pipeline 1.1.0. Select the Input System as the active input handler. Run in batch mode using a standalone macOS target.

1. From the installed Input System package, copy the files directly under `Samples~/InputRecorder` into `Assets/Recorder`. Keep the original metadata, skip `.sample.json`, `Tests.meta` and the nested test folder. The [input manifest](input-recorder.json) pins all 12 files. Keep the sample itself outside the SDK repository.
2. Put [PlaybackTrial](Runtime/PlaybackTrial.cs) and [its assembly definition](Runtime/PolySpecs.EventLab.asmdef) in `Assets/EventLab`. Put [RecorderChecks](PlayMode/RecorderChecks.cs), [PlaybackChecks](PlayMode/PlaybackChecks.cs) and the [test assembly definition](PlayMode/PolySpecs.EventTests.asmdef) in `Assets/EventTests`. Copy [RecorderTrace](Interop/RecorderTrace.js) and [PlaybackTrace](Interop/PlaybackTrace.js) to `Inputs`.
3. Run `PolySpecs.Measurements.PlaybackChecks.RecordAndReplay` and `PolySpecs.Measurements.RecorderChecks.OriginalScene` separately in Play Mode. Keep the generated `Builds/playback.values` and `Builds/recorder.values` in the project. Save the passing NUnit reports as `.work/nunit31/playback.xml` and `.work/nunit31/recorder.xml` in the repository.
4. In Edit Mode, use [PlaybackTrials](Editor/PlaybackTrials.cs) from the saved empty scene. For [RecorderTrials](Editor/RecorderTrials.cs), first open `Assets/Recorder/InputRecorderSample.unity`. Each signed export writes a pointer at `Builds/latest-<id>.txt`.
5. Open the generated Lens projects one at a time in Lens Studio. Run the following commands from the repository, replacing each path with the Project folder under the corresponding export directory. Keep the original sample, observation driver and builds in place for the [source and value checks](../tools/input-recording-evidence.mjs).

```sh
node tools/accept.mjs "/path/to/Playback-export/Project" playback "Playback | 119 checks, 130 measurements PASS" "Playback | 119 checks, 130 measurements PASS" 109000
node tools/accept.mjs "/path/to/Recorder-export/Project" recorder "Recorder | 11 checks, 112 measurements PASS" "Recorder | 11 checks, 112 measurements PASS" 109000
node --test tests/input-recording.test.mjs tests/input-events.test.mjs tests/input-traces.test.mjs
```

[Recorder](simulator/recorder.json) uses the original Unity scene and component. An outside driver supplies keyboard states and reads the controls over 14 updates. [Playback](simulator/playback.json) uses the same component in a separate scene with a C# client that submits state changes, reads and writes events, replays streams and tests remapped XR devices. These checks compare input state and callback behavior. They exclude artwork, physical keyboards and live hand tracking latency.

## Reproduce local levels, culling and coroutines

Use a second clean Unity 6000.7.1f1 project named `Levels`. Install the packages listed for [local asset groups](#reproduce-local-asset-groups). Keep **Use Asset Database** as the Addressables Play Mode script. The two labs have different catalogs.

1. Make `Assets/AddressLab` and `Assets/AddressTests` with the [runtime](Runtime/PolySpecs.AddressLab.asmdef) and [test](PlayMode/PolySpecs.AddressTests.asmdef) assembly definitions. Put [LandfallMarker](Runtime/LandfallMarker.cs) and the three runtime trials in the first directory. Put their Play Mode checks in the second.
2. Copy each trace to `Inputs` and each Editor script to `AgentScripts` in the project root. Save a blank scene. In the batch Editor evaluate [LandfallSetupTrials](Editor/LandfallSetupTrials.cs) to create two local destinations and one unused entry. Do not add the levels to the Build Profiles scene list.
3. Run each row separately in Play Mode. Keep the resulting `Builds/<name>.values` and copy the NUnit report to `.work/nunit31/<name>.xml` in this repository. Use lowercase names. Then run the corresponding Editor build.

| Client | Check | Build and trace |
| --- | --- | --- |
| [Landfall](Runtime/LandfallTrial.cs) | [SceneOwnership](PlayMode/LandfallChecks.cs) | [Build](Editor/LandfallTrials.cs) · [Trace](Interop/LandfallTrace.js) |
| [Lookout](Runtime/LookoutTrial.cs) | [MarkerVisibility](PlayMode/LookoutChecks.cs) | [Build](Editor/LookoutTrials.cs) · [Trace](Interop/LookoutTrace.js) |
| [Lifeline](Runtime/LifelineTrial.cs) | [IteratorContracts](PlayMode/LifelineChecks.cs) | [Build](Editor/LifelineTrials.cs) · [Trace](Interop/LifelineTrace.js) |

With the Simulator connected, run this from the repository root. Set `LEVELS` to the absolute project path. The checks require the signed export, a clean Simulator session and the measured Unity values from the same source. Lookout reports its measurements during startup, so let that run continue to frame 60. All three checks require both milestones.

```sh
capture_polyspecs_level() {
    level_export=$(cat "$LEVELS/Builds/latest-$1.txt")
    node tools/accept.mjs "$level_export/Project" "$1" "$2" "${3:-$2}" 109000
}
capture_polyspecs_level landfall 'Landfall | 116 checks, 88 measurements PASS'
capture_polyspecs_level lookout 'Lookout | 368 checks, 380 measurements PASS' '60 frames |'
capture_polyspecs_level lifeline 'Lifeline | 18 checks, 26 measurements PASS'
node --test tests/level-replays.test.mjs tests/address-scenes.test.mjs tests/culling-groups.test.mjs tests/managed-routines.test.mjs
```

## Reproduce local assets and Spatial UI

The Addressables 2.7 and Spatial UI recordings use Unity 6000.2.6f2. To reproduce them, use a disposable project in `.work/SampleLab` with a saved scene and the three SDK tarballs. Keep the upstream checkout, generated Lenses and raw test XML outside Git. The [combined report](workflows.json) records test names, content hashes and replays.

1. Install Addressables 2.7.6. Use the default local group, an empty catalog and the **Use Asset Database** Play Mode script. Run `python3 -B tools/local-lab.py` from the repository root. It stages the local asset tests and the [crate guide](../Manual/LocalAssets.md) verbatim.
2. In Unity, evaluate [AddressSetupTrials](Editor/AddressSetupTrials.cs) and [QuaySetupTrials](Editor/QuaySetupTrials.cs) with the script runner. The first creates three explicit entries. The second imports four small files. Run `PolySpecs.Measurements.AddressChecks` and `PolySpecs.Measurements.ResourceChecks` separately in Play Mode. Save the two successful test reports as `addresses.xml` and `files.xml`.
3. Evaluate [AddressTrials](Editor/AddressTrials.cs), [LookupTrials](Editor/LookupTrials.cs), [QuayTrials](Editor/QuayTrials.cs) and [DeliveryTrials](Editor/DeliveryTrials.cs). Verify the computed-key test rejects an empty key list and excluded or remote groups before building. Only two catalog entries and one texture should ship in each Addressables comparison.
4. Check out [PICO Spatial Samples at the tested revision](https://github.com/Pico-Developer/Unity-Spatial-Samples-ForProjectSwan/tree/e4699563f3b39da61488295f482395e4e5329403). Import TextMesh Pro Essentials in SampleLab. Use Input System with the test framework. Run `python3 -B tools/spatial-lab.py <path-to-PICO-project>` with the directory containing `Assets`. This checks [68 input hashes](room.lock.json), links the original files and stages the adapters. Keep that checkout read-only during the test.
5. Refresh the project. Evaluate [SpatialTrials](Editor/SpatialTrials.cs) to make a lab copy. The source has 64 objects with eight pointer targets. The trial checks all eight corner meshes on the Area prefab and requires the Home texture. Its two white materials use different import GUIDs. Keep the hall material under `ControlsRoom/Hall`. The copy drops 18 unavailable scene components and two platform components on each primitive. [Placement](Runtime/SpatialRoomPlacement.cs) and [touch input](Runtime/SpatialTouchAdapter.cs) use SPECS APIs. The trial uses 4.5 cm per unit and omits audio.
6. Record the lab’s scene list. Temporarily use only `Assets/SpatialRoomPrepared/SpatialUI.unity` at index 0. Run `PolySpecs.Measurements.SpatialRoomChecks` in Play Mode, save `room.xml` and restore the scene list. The test places the room, keeps the two contacts separate through nine presses, adds six shapes and returns Home.
7. Open each exported `Project/PolySpecs.esproj` in Lens Studio. Use the table below to run the acceptance tool once per project. Supply the required marker for both text arguments. It verifies the signed package separately from the simulator run.

```sh
folder=$(cat .work/SampleLab/Builds/latest-address.txt)
node tools/accept.mjs "$folder/Project" address "and release PASS" "and release PASS" 90000
```

| Build and report | Marker |
| --- | --- |
| [address](simulator/address.json) | `shared texture, callbacks and release PASS` |
| [lookup](simulator/lookup.json) | `synchronous waiting PASS` |
| [quay](simulator/quay.json) | `three requests PASS` |
| [delivery](simulator/delivery.json) | `three seconds and release PASS` |
| [spatial](simulator/spatial.json) | `six shapes and Home reset PASS` |

Run `node tools/workflows.mjs addresses.xml room.xml files.xml --write` against the freshly generated reports. Review the hashes, rerun without `--write` and check `python3 -B tools/parity.py`. The replay uses 15, 30, 60, 90 and 120 Hz plus an uneven schedule. These are simulated update rates. They do not measure GPU frame times on SPECS.

## Reproduce web, audio and transform checks

Use a clean, saved SampleLab scene with the matching SDK tarballs and a **SPECS** simulator. The HTTP test uses public GET requests to `polyspecs.dev`. The two cue tests use digital silence.

1. Follow the [upstream setup](../CONTRIBUTING.md) for the three sources in [cue.lock.json](cue.lock.json). Run `python3 -B tools/cue-lab.py`, then add `--check` to verify the four unmodified components. Run `python3 -B tools/guide-lab.py --project .work/SampleLab` for [the published examples](../Manual/Compute.md#move-a-group-of-transforms).
2. Make folders `Assets/RequestLab`, `Assets/RequestTests` and `Assets/TransformLab` in the private project. Place [RequestTrial.cs](Runtime/RequestTrial.cs) and [its assembly definition](Runtime/PolySpecs.RequestLab.asmdef) in RequestLab. Use [WebChecks.cs](PlayMode/WebChecks.cs) and [the test assembly](PlayMode/PolySpecs.RequestTests.asmdef) in RequestTests and [TransformTrial.cs](Runtime/TransformTrial.cs) in TransformLab.
3. Run `PolySpecs.Measurements.WebChecks` in Unity Play Mode. It checks callback order, a 404, cancellation and iterator cleanup. In Edit Mode, stage [CueTrace](Interop/CueTrace.js), [RequestTrace](Interop/RequestTrace.js) and [TransformTrace](Interop/TransformTrace.js) in `Inputs`. Evaluate [CueTrials](Editor/CueTrials.cs), [RequestTrials](Editor/RequestTrials.cs), [TransformTrials](Editor/TransformTrials.cs) and [GuideReadTrials](Editor/GuideReadTrials.cs) with the Unity script runner. The request test verifies eight invalid origin settings before it exports.
4. Run `node tools/service-checks.mjs`. This compares the emitted gameplay with fixed and irregular frame schedules. The local harness supplies deterministic HTTP responses. It checks that the three offline builds omit InternetModule.
5. Open each generated project in Lens Studio. The `Builds/latest-*.txt` files name the output directories. Run the command below for the request project. Use the matching file, label and final marker for each additional run.

```sh
node tools/accept.mjs "$(cat .work/SampleLab/Builds/latest-request.txt)/Project" requests \
  "GET, completion order, 404 and abort PASS" "abort PASS" 55000
```

| Build key | Report label | Required marker |
| --- | --- | --- |
| cues | [cues](simulator/cues.json) | `two silent tracks PASS` |
| muted | [muted](simulator/muted.json) | `metadata only PASS` |
| request | [requests](simulator/requests.json) | `GET, completion order, 404 and abort PASS` |
| transform | [transform-jobs](simulator/transform-jobs.json) | `invalid transforms and dependencies PASS` |
| guide-read | [guide-read](simulator/guide-read.json) | `two shifted transforms, one shot and public icon PASS` |

The transform marker arrives early. Wait for `60 frames |` as the fourth argument. The other trials print their final marker after frame 60. The [audio guide](../Manual/Audio.md) separates source timing from audible playback.

## Compare audio, ordered collections and large trigger scenes

Use a private, clean SampleLab with the three SDK packages. Create `AgentScripts` and `Builds` beside `Assets`. The first two columns below name files in [Runtime](Runtime) and [Interop](Interop). Import the C# clients under `Assets`, copy each observer to `AgentScripts` and refresh. With a single saved scene open, run the corresponding [Editor](Editor) script in batch Edit Mode. The lexical and buffer scripts also save the Unity measurements in the output directory.

| C# clients | Observer | Editor script | Build key |
| --- | --- | --- | --- |
| OrderedTrial, AlphabetTrial, StringKeyTrial, WordTrial | LexicalTrace.js | LexicalTrials.cs | lexical |
| AudioDownloadTrial | ReadAudio.js | AudioDownloadTrials.cs | wave |
| SampleBufferTrial, QueueTrial | SampleTrace.js | SampleDataTrials.cs | voices |
| SpectrumTrial | SpectrumTrace.js | SpectrumTrials.cs | meter |
| TriggerLane | LaneTrace.js | LaneTrials.cs | lanes-compact and lanes-physx |

To capture the Unity baseline for both 3D backends, run [TriggerLaneChecks](PlayMode/TriggerLaneChecks.cs) in a Play Mode test assembly referencing `TriggerLane`. Use the default 20 ms fixed step. The checks compare the collider, event type and step for every callback.

Open each export in the SPECS Simulator. Run the acceptance command from the previous section with the corresponding key and report label. Use the required marker for both strings and `90000` for the timeout. For Echo Keys, run [ConsumerTrials](Editor/ConsumerTrials.cs) after the [package setup](#reproduce-runtime-component-tests) and open `kit-echo/Project` inside the consumer export.

| Build key | Report label | Required marker |
| --- | --- | --- |
| lexical | [lexical](simulator/lexical.json) | `7201 checks, 19456 values, sorted collections, culture, string search and hash sets PASS` |
| wave | [audio-download](simulator/audio-download.json) | `stereo, wrap, pan and streaming PASS` |
| voices | [sample-data](simulator/sample-data.json) | `stream, pan, pause, edit, reverse and release PASS` |
| meter | [audio-meter](simulator/audio-meter.json) | `two frequencies, six FFT windows, stereo source and listener PASS` |
| lanes-compact | [lanes-compact](simulator/lanes-compact.json) | `1536 trigger callbacks PASS` |
| lanes-physx | [lanes-physx](simulator/lanes-physx.json) | `1536 trigger callbacks PASS` |
| consumer | [kit-echo](simulator/kit-echo.json) | `12 answers, retry, replay, spectrum, ray and poke reset PASS` |

### Check long music tracks and size limits

In a separate private project, preserve the original `Assets/Audio` paths and importer metadata of the three Boat Attack clips listed in [MusicTrials.cs](Editor/MusicTrials.cs). Place [MusicTrace.js](Interop/MusicTrace.js) in `AgentScripts`. For each of `adaptive`, `balanced`, `compact` and `pcm`, write the mode to `Builds/audio-mode.txt` and run MusicTrials. The balanced trial deliberately sets a 3 MB budget to exercise the automatic retry. PCM uses Jetty alone.

Use the path in `Builds/latest-play<mode>.txt` with the report label `music-<mode>` and marker `muted channels, durations and advancing queues PASS`. These checks exercise decoding and playback time with the output muted. They cannot establish audible quality on glasses. After all four Simulator receipts are ready, run `node tools/music-trials.mjs --record <private-project>`. Review the byte counts in [music.json](music.json) and keep source audio and builds private.

## Check the project download

Use a fresh extraction for testing. The starter includes the three SDK packages. It omits the Unity CLI transport used in the development checkout. Set `UNITY` to the Unity 6000.7.1f1 executable and `STARTER` to the absolute path of the extracted `PolySpecsArcade` directory. From the repository root, test the unmodified download first.

```sh
"$UNITY" -batchmode -noaudio -projectPath "$STARTER" -runTests \
    -testPlatform EditMode -assemblyNames PolySpecs.Checks.Editor \
    -testResults "$STARTER/../starter-tests.xml" -logFile "$STARTER/../starter-tests.log"
```

Compare all test names and results with [Edit Mode](edit-mode.json). Then add the Editor-only verification script to this disposable extraction. The script runs [CheckStarter](Editor/CheckStarter.cs) and [BuildArcade](Editor/BuildArcade.cs) without adding a package or changing a game script.

```sh
python3 -B tools/verify-arcade.py "$STARTER" --prepare
"$UNITY" -batchmode -noaudio -quit -projectPath "$STARTER" \
    -executeMethod VerifyPolySpecsStarter.Export -logFile "$STARTER/../starter-export.log"
```

Check `Builds/Starter/entry.json` for the embedded packages, serialized component references on active and inactive objects and each scene’s exact diagnostics. [Compare the generated files](#compare-clean-arcade-exports) before opening any output in Lens Studio. Then preview `Builds/Starter/Orbit/Project` and run `node tools/accept.mjs "$STARTER/Builds/Starter/Orbit/Project" kit-starter "world attachments"`. This checks the signed Lens separately from the Simulator replay.

The site build uses [an allowlist and input fingerprints](../tools/starter.py) to exclude Unity caches, private players and unreviewed files. Inspect changes before updating [the fingerprints](../tools/starter-files.json) with `python3 tools/starter.py --fingerprints`.

### Compare engine and Mathematics values

Use a clean Unity 6.7 project with the three SDK archives installed. Copy [ConversionTrial.cs](Runtime/ConversionTrial.cs) under `Assets` and [ConversionTrace.js](Interop/ConversionTrace.js) under `AgentScripts`. Save an empty scene. Run [ConversionTrials.cs](Editor/ConversionTrials.cs) through Unity Pipeline in batch Edit Mode. The Editor evaluates the reference on a separate object, removes it and exports a fresh component with its initial state. The comparison checks both conversion directions for seven type pairs, integer precision, matrix layout and hash values.

Open the export at `Builds/latest-conversion.txt` in Lens Studio. From the repository run `node tools/accept.mjs "$EXPORT/Project" conversion "14 conversions and 72 values matched Unity PASS" "60 frames |"` with `EXPORT` set to the directory in that file. Compare `scene.json`, `methods.js` and `reference.json` with [the portable fixture](Fixtures/conversion) and run `node --test tests/numerics.test.mjs`.

## Compare scene changes, input, collisions and render passes

Start in batch Edit Mode with a disposable URP 17.7 project, an empty saved scene, an empty Build Profiles scene list, Unity Pipeline and the bridge installed. Enable both input backends for the legacy button test. Keep the Editor and the Lens on the same bridge revision. Use a separate project for Capacity, or run it last.

1. Put the linked runtime source under `Assets`. Include [WakeFirst](Runtime/WakeFirst.cs), [WakeMiddle](Runtime/WakeMiddle.cs) and [WakeLast](Runtime/WakeLast.cs) with Wake. Include [Crosswind.shader](Runtime/Crosswind.shader) with Crosswind. Place `Editor/<Trial>Trials.cs` and `Interop/<Trial>Trace.js` under `AgentScripts`.
2. Run `unity command --project-path "$PROJECT" script eval --result-only -- --file "AgentScripts/${TRIAL}Trials.cs" --timeout 520`. Set `BUILD` to the output directory. Preserve any generated `reference.json`. Run the additional checks below for trials that use Play Mode or a local server.

| Trial | Simulator label | Required text |
| --- | --- | --- |
| [Discovery](Runtime/DiscoveryTrial.cs) | [discovery](simulator/discovery.json) | `24 C# checks PASS` |
| [Capacity](Runtime/CapacityTrial.cs) | [capacity](simulator/capacity.json) | `42 C# checks PASS` |
| [PackedGrid](Runtime/PackedGridTrial.cs) | [packedgrid](simulator/packedgrid.json) | `30 C# checks PASS` |
| [MediaPages](Runtime/MediaPagesTrial.cs) | [mediapages](simulator/mediapages.json) | `13 C# checks PASS` |
| [RayField](Runtime/RayFieldTrial.cs) | [rayfield](simulator/rayfield.json) | `212 C# checks PASS` |
| [Crosswind](Runtime/CrosswindFeature.cs) | [crosswind](simulator/crosswind.json) | `4 color targets sampled` |
| [Vista](Runtime/VistaFeature.cs) | [vista](simulator/vista.json) | `4 color targets sampled` |
| [RootStep](Runtime/RootStepTrial.cs) | [rootstep](simulator/rootstep.json) | `150 frames sampled` |
| [Gate](Runtime/GateTrial.cs) | [gate](simulator/gate.json) | `99 C# checks PASS` |
| [HandPad](Runtime/HandPadTrial.cs) | [handpad](simulator/handpad.json) | `12 neutral and 44 device checks PASS` |
| [Signals](Runtime/SignalsTrial.cs) | [signals](simulator/signals.json) | `237 C# checks PASS` |
| [Steps](Runtime/StepsTrial.cs) | [steps](simulator/steps.json) | `1912 C# checks PASS` |
| [Wake](Runtime/WakeTrial.cs) | [wake](simulator/wake.json) | `14 C# checks PASS` |
| [Channels](Runtime/ChannelsTrial.cs) | [channels](simulator/channels.json) | `144 C# checks PASS` |

- **Play Mode** — Run the corresponding test in a Play Mode test assembly and save the NUnit XML as `$XML`. Use [HandPad38.Neutral](PlayMode/HandPad38.cs), [Gate38.Crosses](PlayMode/Gate38.cs), [Wake38.Sequence](PlayMode/Wake38.cs) or [Capacity38.Loads](PlayMode/Capacity38.cs). For Capacity, run [CapacitySetup](Editor/CapacitySetup.cs) **after** export and **before** Play Mode. It registers Station, Ridge and Basin. For each result, run `python3 -B tools/scene-reference.py "$BUILD" --play "$XML"`. HandPad compares neutral values in Unity. Its extra button and axis checks use simulated input in the Lens.
- **MediaPages** — Start `node tools/content-preview.mjs "$BUILD"` from the repository root. Keep the loopback server running on port 19867 through the test. Close it with Control-C when the comparison ends. Verify the downloaded media separately from the size of the signed Lens.

3. Open the generated `Project/PolySpecs.esproj` in Lens Studio, pause Interactive preview and run the following from the repository root using the table values. Close the test project after collecting the record.

```sh
WAIT_FOR="$REQUIRED"
if [ "$LABEL" = capacity ]; then WAIT_FOR='60 frames |'; fi
node tools/accept.mjs "$BUILD/Project" "$LABEL" "$REQUIRED" "$WAIT_FOR" 139000
node --test tests/scene-evidence.test.mjs
```

The [comparison](../tools/scene-evidence.mjs) checks each run against its own reference and observer. Inspect the four individual color measurements for Crosswind and Vista, and the sampled root poses for RootStep. A passing sample only covers the tested renderer configuration, clip and input sequence.

## Compare scenes, job results and reflections

Use an empty disposable URP project with a saved, empty active scene in batch Edit Mode. For **HighVolume** use an HDRP 17.7 project with the HDRP pipeline assigned in Graphics and Quality. Expect PS447 for Bloom and Visual Environment. Install the bridge, Unity Pipeline, Collections and Mathematics. Match the **Trial** column to the file prefix. Copy `Runtime/<Trial>Trial.cs` to `Assets`, the corresponding `Interop/<Trial>Trace.js` and `Editor/<Trial>Trials.cs` to `AgentScripts`. Run the C# Editor script with `script eval`. Keep its export directory as `$BUILD`.

| Trial | Label | Required text | Wait for |
| --- | --- | --- | --- |
| [HudSizing](Runtime/HudSizingTrial.cs) | [scalescreen](simulator/scalescreen.json) | `steering, pinch and poke PASS` | `60 frames \|` |
| [SceneCopies](Runtime/SceneCopiesTrial.cs) | [scenecopies](simulator/scenecopies.json) | `25 C# checks PASS` | `25 C# checks PASS` |
| [Arithmetic](Runtime/ArithmeticTrial.cs) | [arithmetic](simulator/arithmetic.json) | `773 C# checks PASS` | `773 C# checks PASS` |
| [Library](Runtime/LibraryTrial.cs) | [libraryapi](simulator/libraryapi.json) | `31 C# checks PASS` | `31 C# checks PASS` |
| [HighVolume](Runtime/HighVolumeTrial.cs) | [highvolume](simulator/highvolume.json) | `30 C# checks PASS` | `30 C# checks PASS` |
| [Extent](Runtime/ExtentTrial.cs) | [extent](simulator/extent.json) | `26 C# checks PASS` | `26 C# checks PASS` |
| [StreamData](Runtime/StreamDataTrial.cs) | [streamdata](simulator/streamdata.json) | `43 C# checks PASS` | `43 C# checks PASS` |
| [SpriteGrid](Runtime/SpriteGridTrial.cs) | [spritegrid](simulator/spritegrid.json) | `120 C# checks PASS` | `120 C# checks PASS` |
| [Cube](Runtime/CubeTrial.cs) | [probebox](simulator/probebox.json) | `110 C# checks PASS` | `110 C# checks PASS` |
| [CubeCapture](Runtime/CubeCaptureTrial.cs) | [cubecapture](simulator/cubecapture.json) | `Cubemap capture \|` | `60 frames \|` |
| [Mirror](Runtime/MirrorTrial.cs) | [mirrorview](simulator/mirrorview.json) | `Mirror faces \| six directions` | `60 frames \|` |
| [Water](Runtime/WaterTrial.cs) | [waterview](simulator/waterview.json) | `Water faces \| six directions` | `Water faces \| six directions` |
| [ResidentCopy](Runtime/ResidentCopyTrial.cs) | [residentcopy](simulator/residentcopy.json) | `40 C# checks, player CPU 7 3 PASS` | `40 C# checks, player CPU 7 3 PASS` |

Two runs require independent Unity measurements before opening the Lens.

- **SceneCopies** needs an empty Build Profiles scene list. Export first. Run [SceneCopiesSetup](Editor/SceneCopiesSetup.cs) to populate the list with Jetty and Cove. Put [SceneCopies37](PlayMode/SceneCopies37.cs) in a Play Mode test assembly. Run only `SceneCopies37.Loads`. Save the NUnit XML to `$XML` and run `python3 -B tools/scene-reference.py "$BUILD" --play "$XML"`. Use a fresh project if you repeat this test.
- **ResidentCopy** needs a macOS player using Metal. Include [ResidentCopyPlayer](Runtime/ResidentCopyPlayer.cs) with the trial and run [ResidentReference](Editor/ResidentReference.cs) with macOS active. Use the returned folder as `$PLAYER`. Read the executable name with `EXECUTABLE=$(plutil -extract CFBundleExecutable raw "$PLAYER/Check.app/Contents/Info.plist")`. Run `"$PLAYER/Check.app/Contents/MacOS/$EXECUTABLE" -batchmode -logFile "$PLAYER/device.log"`. Keep graphics enabled. Run `python3 -B tools/scene-reference.py "$BUILD" --player "$PLAYER"`. This records the player assembly hash. Compare the CPU values after copying a texture and a cube in the Editor, player and Lens.

Open `$BUILD/Project/PolySpecs.esproj` in Lens Studio. Run the following for each export with its table values. Use the same bridge version for all measurements. The [verifier](../tools/scene-evidence.mjs) checks observer and source hashes, recomputes RGB differences and checks that a masked update preserves the other five faces.

```bash
node tools/accept.mjs "$BUILD/Project" "$LABEL" "$REQUIRED" "$WAIT_FOR" 105000
node --test tests/scene-evidence.test.mjs
```

## Tilemaps, 2D contacts and game controls

Read the [project guide](../Manual/Projects.md#compare-a-game-input) for links to the source commits. Use private copies at `.work/Unity67/Tiles` and `.work/Unity67/Patterns`. Install the packaged bridge into both. Open each project with Unity 6000.7.1f1, use the macOS target and wait for import to finish before running Editor scripts through Unity Pipeline in batch mode. Keep the game assets and player builds outside Git.

### Compare query and collider APIs

1. Create `Assets/BoardValidation` in Tiles. Copy [QueryTrial](Runtime/QueryTrial.cs), [ContoursTrial](Runtime/ContoursTrial.cs), [BoardTrial](Runtime/BoardTrial.cs), [ContactWitness](Runtime/ContactWitness.cs), [TickerTile](Runtime/TickerTile.cs) and [CellCapture](Runtime/CellCapture.cs) into `Assets/BoardValidation`. Put [CellTrace](Interop/CellTrace.js) in `Inputs`.
2. Copy [CellTrials](Editor/CellTrials.cs) to `AgentScripts/CellExport.cs` and run it. Open the resulting `Cells.app` in batch mode. It saves each phase boundary and the original float stream next to its Lens.
3. Open the corresponding Lens projects individually. Use [the recorder](../tools/accept.mjs) with the exact completion line and label from each report. The [reader](../tools/player-measures.mjs) checks both streams, source hashes, all phases and the Unity control digest. Compare [query arrays](simulator/queryarrays.json), [polygon paths](simulator/polygonpaths.json) and [tile edits](simulator/tileedits.json). The two path allocator controls use Unity’s list overloads as described in the [physics guide](../Manual/Physics.md#allocate-results-for-one-query).
4. For contact regression tests, add [ContactStudy](Runtime/ContactStudy.cs) and [KinematicStudy](Runtime/KinematicStudy.cs) to the same project. Run [ContactStudyTrials](Editor/ContactStudyTrials.cs) and [KinematicTrials](Editor/KinematicTrials.cs) separately. Compare the two batch players’ `states.txt` files to [the contact capture](Fixtures/contact-study.txt) and [the kinematic capture](Fixtures/kinematic-study.txt). Run the two host tests with the native planar driver available to exercise both backends. They compare events per receiver and report order differences between receivers.
5. To check message delivery, put [DispatchStudy](Runtime/DispatchStudy.cs) in the private Room project under `Assets` and run [ContactReceivers](Editor/ContactReceivers.cs) from `AgentScripts` in batch mode. Launch the generated `Study.app` player with `-batchmode`. Compare its `states.txt` with the [Unity capture](Fixtures/dispatch.txt). The last 16 rows compare a fixed joint left alone, queued for destruction, removed immediately or released after a frame. The player repeats each case with and without a warm-up step in 2D and 3D. Receiver order may vary between GameObjects. The [host tests](../tests/contact-receivers.test.mjs) preserve the order within each pair after matching the first receiver. Install the native planar and PhysX host drivers to exercise all three backends.

### Compare complete projects

- **Tiles** uses [TileGameControl](Runtime/TileGameControl.cs) and [TileClock](Runtime/TileClock.cs) in `Assets`. Place [TileReplay](Interop/TileReplay.js) and [TileClockTrace](Interop/TileClockTrace.js) in `Inputs`.
- **Patterns** uses [MenuRead](Runtime/MenuRead.cs) in `Assets` and [PatternRoute](Interop/PatternRoute.js) in `Inputs`. In the Unity player copy, guard the Editor imports in `SceneLoader.cs`, `LoadSceneState.cs` and `HealthModel.cs` with `#if UNITY_EDITOR`. Guard the menu command in SceneLoader and the editor initialization method in HealthModel. Keep gameplay, the build profile and input assets intact.

Copy [ExampleTrials](Editor/ExampleTrials.cs) to `AgentScripts/ExampleTrials.cs` in each project and run it. Launch each `Control.app` with `-batchmode -screen-width 1920 -screen-height 1080 -screen-fullscreen 0 -force-metal -noaudio` and write the log to `player.log` beside it. For Tiles, also launch `Clock.app` with `-screen-quality Low -polyspecs-tile-clock -screen-width 384 -screen-height 288 -screen-fullscreen 0 -force-metal -noaudio` and save `clock.log`. The waterfall needs a rendered window. Verify all 180 camera callbacks. A batch player that only updates the board does not supply the render comparison.

Record the five Simulator runs using the labels and completion lines in [example-measures.mjs](../tools/example-measures.mjs). Store the private path to each build in `Builds/latest-<label>.txt` for the method inventory. The table in [Projects](../Manual/Projects.md#read-the-measurements) is generated by `npm run release:summary`.

```sh
node --test tests/cell-measures.test.mjs tests/example-measures.test.mjs
node --test tests/contact-lifetime.test.mjs tests/kinematic-contacts.test.mjs
```

### Compare Simulator preview limits

1. Record the five board scenes, [Warriors](../Manual/Animation.md#test-an-optimized-character), [Prefab Workflows](../Manual/Projects.md#try-a-card-carousel), six [XR stations](../Manual/Stations.md), three [Gem Hunter runs](../Manual/Projects.md#gem-hunter-match) and three [Input System samples](../Manual/Input.md#follow-two-touches) in one muted Simulator. Start the three Gem Hunter runs at **60 fps** and the other 16 at **30 fps**.
2. Set the opposite preview limit for the second capture of each package. Use **30 fps** for Gem Hunter and **60 fps** for the other scenes. Save the project so the workspace and preview settings agree. Keep the resolution and recorded input fixed. For this pass, append `--repeat` after the log window in the `tools/accept.mjs` command. Each run writes a new file under `.work/cadence` and stops if the file already exists.
3. Restore the normal preview limit. Run the commands below to validate all the repeats, inspect the published timing summary and check the verifier.

Each repeat must preserve the build hashes, method usage, Unity reference and recorded gameplay. The Warriors trace interleaves timing with state, poses and vertices. To check every other byte, the recorder inserts the original intervals into a copy and compares its digest with the original trace. The [paired recordings](preview-cadence.json) retain the new intervals, both report digests and the digest of the unmodified Warriors repeat.

```sh
node tools/preview-cadence.mjs .work/cadence > .work/preview-candidate.json
node tools/preview-cadence.mjs
node --test tests/preview-cadence.test.mjs
```

## Match 3, input and player comparisons

Use the same Editor, standalone target and bridge package as the tile tests. The player recorders check their output folders before writing. Keep the checkout paths, file names and capitalization below.

### Compare three Match 3 games

1. Put a [private copy of the sample](../Manual/Projects.md#play-match-3) in `.work/Unity67/Match`. Use **Both** under Active Input Handling. Keep the original scene, levels and gameplay scripts intact, including the active bot. The exporter prepares a temporary copy for the second and third runs.
2. Copy [MatchRead.cs](Runtime/MatchRead.cs) into `Assets`, [SwapTrace.js](Interop/SwapTrace.js) into `Inputs` and [MatchTrials.cs](Editor/MatchTrials.cs) into `AgentScripts`. Run MatchTrials in batch mode. Check for three accepted, signed builds and three successful players in the returned folder.
3. Launch each player with `-batchmode -screen-quality Low -screen-width 512 -screen-height 288 -screen-fullscreen 0 -force-metal -noaudio`. Use `-logFile` with the absolute log path beside the players. Keep the player names as built.

| Player | Log file | Simulator label | Controller |
| --- | --- | --- | --- |
| Control.app | player.log | matchmoves | Level A bot |
| Glass.app | glass-player.log | matchglass | Level B bot |
| Hands.app | touch-player.log | matchtouch | Level B manual swaps |

4. Use a **60 fps** preview limit in both preview panels for these runs. Record one signed Lens at a time with [accept.mjs](../tools/accept.mjs) and the completion lines from [match-measures.mjs](../tools/match-measures.mjs). Restore the preview limit when finished.
5. Check that both bots win and the manual run loses with ten glass tiles left. Each player uses seed 4 and a 1/32 second simulation step. The manual Unity control sends swap commands through the original validation code. The Lens receives hand poses and has to produce the same commands via mouse input. Inspect the [game comparisons](../Manual/Projects.md#play-match-3) for the scope of the sprite checks.

### Compare camera, lighting, navigation, binding and audio clients

1. Create an empty 3D project in `.work/Unity67/Hall` with Unity 6000.7.1f1 and the macOS standalone target. Install the bridge, Unity Pipeline, Timeline 6.7, URP 17.7, Input System 6.7, uGUI 2.7 and Mathematics 1.4. Start with Gamma color, Metal and no pipeline asset assigned. Use a disposable project. The setup creates a renderer profile under `Assets/RenderProfile`.
2. Put [HallTrial.cs](Runtime/HallTrial.cs), [HallCapture.cs](Runtime/HallCapture.cs) and the following trial files from `Validation/Runtime` under `Assets`. Use `DaylightTrial.cs`, `FolioTrial.cs`, `InversionTrial.cs`, `LumaTrial.cs`, `OcclusionTrial.cs`, `PiersTrial.cs`, `PlatesTrial.cs`, `ReframeTrial.cs`, `SignalTrial.cs`, `SoundstageTrial.cs`, `StashTrial.cs`, `SwatchTrial.cs` and `TheatreTrial.cs`.
3. Put [HallTrace.js](Interop/HallTrace.js) under `Inputs` and [RenderProfile.cs](Editor/RenderProfile.cs) and [HallTrials.cs](Editor/HallTrials.cs) under `AgentScripts`. In a clean batch Editor run RenderProfile through Unity Pipeline, then HallTrials. The exporter builds each Lens and a macOS reference player. It returns a fresh `Hall-…` directory under `Builds`.
4. Exit Unity. From the repository root run `node tools/hall-reference.mjs "$OUTPUT"` with `OUTPUT` set to that directory. Run this only on a local build you trust. The tool starts one silent Metal player per scene. Unity keeps shader globals and batching state across scene loads, so a single warm process would test different startup behavior. Each run verifies the observation counts, phase offsets and complete reference digest before proceeding.
5. Open one output project at a time in the SPECS Simulator. For each label run `node tools/accept.mjs "$OUTPUT/$LABEL/Project" "$LABEL" "$MARKER" "$MARKER" 97000`. Use the exact final line, for example `Inversion | 40 checks, 160 measurements PASS`. The [comparison](../tools/player-measures.mjs) verifies the player data, scene sources, phase boundaries and every Lens measurement. The recordings compare application behavior and explicit camera targets. They cannot measure the wearer’s view, the device speaker or headset frame times.

### Compare input, UI and rendering in the Showroom

The Showroom uses the same Hall project and a separate exporter. It runs 35 URP scenes plus a Built-in post-processing scene. Six scenes open the original Unity Input System samples. The tests save instrumented copies in a temporary folder and verify the original files again after export. The other scenes isolate controls, XRI interaction, text, animation, particles and rendering. A comparison covers the values in each trial. It cannot verify every pixel or physical hand pose.

1. Follow the [Hall setup](#compare-camera-lighting-navigation-binding-and-audio-clients). Install the matching PolySpecs XR package, XR Hands 1.10.0, XR Interaction Toolkit 3.7.0, XR Management 4.5.4, OpenXR 1.16.1 and Post Processing 3.5.4. Use **Both** for Active Input Handling. Import TMP Essential Resources from uGUI 2.7.0. Save and close Unity so its imported font assets are on disk.
2. From the repository root, run `node tools/showroom-inputs.mjs --copy`. This copies SimpleDemo, GamepadMouseCursor and InGameHints from Input System 6.7.0, plus the XRI Starter Assets scripts for the multi-anchor teleport reticle and poke affordance. It preserves their meta files and refuses changed files. Run it without `--copy` to check the 159 input files against [their hashes](Fixtures/showroom-inputs.json). If a font differs, check the installed Editor, imported essential resources and asset serialization before proceeding.
3. Copy [Clients](Runtime/Clients) to `Assets/Clients`. Copy `showroom-inputs.json` to `Inputs`. Put [ShowroomTrials.cs](Editor/ShowroomTrials.cs) and [BuiltinProfile.cs](Editor/BuiltinProfile.cs) under `AgentScripts`. In a clean batch Editor, evaluate RenderProfile and then ShowroomTrials. Save the returned output directory as `URP`. Evaluate BuiltinProfile to clear the pipeline in this disposable project, then run ShowroomTrials again. Save this second output directory as `BUILTIN`. Restore RenderProfile and exit the Editor.
4. Run each trusted local build once. Each scene launches an independent silent player. A matching exit code alone is insufficient. The tool checks the reference digest, check count and phase boundaries against [showroom-controls.mjs](../tools/showroom-controls.mjs).

```sh
node tools/hall-reference.mjs "$URP" showroom
node tools/hall-reference.mjs "$BUILTIN" builtin
```

5. Open one generated Lens at a time in Lens Studio. Follow the Hall playback step with the matching label, output directory and completion line. For the In-Game Hints pickup the command is

```sh
marker='Reach | 21 checks, 893 measurements PASS'
node tools/accept.mjs "$URP/reach/Project" reach "$marker" "$marker" 97000
```

6. Run `node --test tests/rig-measures.test.mjs`. The [comparison code](../tools/player-measures.mjs) keeps both streams. The absolute error limit is 0.00001 for these trials. In the Built-in test the final image pass adds dithering, so each RGB byte may differ by one level. Alpha must match exactly. A changed client, exporter, input manifest, reference value or phase boundary invalidates the comparison.

### Compare the Prefab Workflows UI demo

Use a disposable copy at `.work/Unity67/Carousel`. Keep the [original assets](https://github.com/UnityTechnologies/PrefabWorkflows_UIDemo/tree/7dea6d18e89608cd025a8e32f807b2c6d053e51d) and your local DOTween installation outside version control. The measured scene is `Assets/Scenes/DemoScene_UI_final.unity`.

1. Create a Built-in 3D project for macOS in Unity 6000.7.1f1. Use Metal, linear color and **Both** for Active Input Handling. Install the bridge, uGUI 2.7.0, Input System 6.7.0 and Post Processing 3.5.4. Bring across the sample's assets and its settings for tags, input, time, physics and audio. Use DOTween 1.3.045 in `Assets/DOTween`. Keep the nine modules in the same directory layout. Let Unity import the assets. The Editor can update texture importer settings, DOTween settings and TMP sprite data.
2. In the disposable project apply the [uGUI 2.7 migration](Fixtures/ugui27.patch) with `patch -p1 -i "$REPO/Validation/Fixtures/ugui27.patch"`, where `REPO` points to this checkout. It replaces the obsolete Mesh overload of `OnPopulateMesh` with the VertexHelper overload in `UIParticles.cs`. Clear the helper, use `Graphic.workerMesh` as the mesh input to the original particle bake and return on an empty mesh. Construct a temporary VertexHelper from the baked mesh. Use `GetUIVertexStream` with a cleared, reusable list, then call `AddUIVertexTriangleStream` on the destination. Dispose the temporary helper. Keep all other game scripts unchanged. The desktop and Lens builds use this same migration. Check the [input digests](Fixtures/carousel-inputs.json) for the source and migrated graphic, scenes, prefabs, animations and dependencies.
3. Copy [WheelReference.cs](Runtime/WheelReference.cs) to `Assets`, [Carousel.js](Interop/Carousel.js) to `Inputs` and [ExportCarousel.cs](Editor/ExportCarousel.cs) to `AgentScripts`. Run the exporter in a clean batch Editor. It signs a Lens and builds a separate desktop player. Exit Unity. Assign the output path to `OUTPUT` and run the local build you just produced.

```sh
"$OUTPUT/Wheel.app/Contents/MacOS/Carousel Trial" -batchmode -force-metal -noaudio \
  -screen-width 1280 -screen-height 720 -logFile "$OUTPUT/capture.log"
```

4. Check for one line reading `Wheel recorded 26 frames and 0 errors`. The player writes one array per sample in `wheel.ndjson`. Open the generated project in Lens Studio with the SPECS Simulator. Run

```sh
node tools/accept.mjs "$OUTPUT/Project" carousel "Wheel measured" "Wheel measured" 99000
node tools/release-summary.mjs --write
node --test tests/carousel-measures.test.mjs
```

[The comparison](../tools/carousel-measures.mjs) checks the pinned player stream and all 702 values. It reports real frame intervals separately from the 30 Hz game clock. See the [menu walkthrough](../Manual/Projects.md#try-a-card-carousel) for the difference between the two input drivers.

### Compare the API clients

1. Use a separate Unity project at `.work/Unity67/Room`. Install Input System, Unity UI, XR Hands and the bridge. Copy the following files from [Runtime](Runtime) to `Assets` and put [Ridge.mixer](Fixtures/Ridge.mixer) in `Assets/Resources`.

   `RigCapture.cs`, `RoomTrial.cs`, `RoomStudy.cs`, `GeometryTrial.cs`, `FilterTrial.cs`, `CastTrial.cs`, `SaveTrial.cs`, `DeviceLayoutTrial.cs`, `FormationTrial.cs`, `ValleyTrial.cs`, `PanelTrial.cs` and `NodeTrial.cs`.

2. Copy [RigTrace.js](Interop/RigTrace.js) and [NodeTrace.js](Interop/NodeTrace.js) into `Inputs`. Put [RigTrials.cs](Editor/RigTrials.cs) and [NodeTrials.cs](Editor/NodeTrials.cs) into `AgentScripts`. Run both scripts separately in batch mode. Keep the two generated folders.
3. Launch the Rigs player with `-batchmode -force-metal` and save the log as `capture.log`. Leave audio enabled in this player for the silent clip and mixer checks. Launch it again with `-screen-quality Low -force-metal -screen-width 384 -screen-height 288 -screen-fullscreen 0 -noaudio` and save `window.log`. This second run needs a window to compare IMGUI coordinates. Look for both `player.phases` and `player.values` in each of the nine scene folders.
4. Keep Lens Studio muted. Use [accept.mjs](../tools/accept.mjs) to record each project separately. The [player comparison](../tools/player-measures.mjs) checks each phase and sample. The independent [node comparison](../tools/node-measures.mjs) checks 48 frames of generated tracking data, including loss and reacquisition. This last check needs no matching macOS player or glasses.

```sh
node --test tests/match-game.test.mjs tests/rig-measures.test.mjs tests/node-measures.test.mjs
```

## UI Toolkit and managed code

[AccessorTrial](Runtime/AccessorTrial.cs) compares a Unity 6.7 macOS player with a signed Lens in 79 phases. [Inspect the grid](../Manual/Elements.md#inspect-the-grid) to compare two layouts. The [report](simulator/accessor.json) includes the ordered measurements, input file digests, per-phase counts and method usage. Values must be finite and equal, including every recorded UTF-16 code unit. The results describe scripted state and geometry. They do not measure visual equivalence, generated sound quality or the timing of real hand input.

1. Use a private, empty Unity 6000.7.1f1 project in `.work/Unity67/Accessors`. Install the bridge, the default runtime theme at `Assets/UI Toolkit/UnityThemes/UnityDefaultRuntimeTheme.tss`, and the Unity Pipeline package. Use the standalone macOS target.
2. Copy [Dial.cs](Panels/Dial.cs), [Counter.cs](Panels/Counter.cs) and the five UXML and USS files alongside them into `Assets/AccessorCases`. Keep their relative names. Copy [ToneGenerator](Runtime/ToneGenerator.cs), [BranchTrial](Runtime/BranchTrial.cs), [AccessorTrial](Runtime/AccessorTrial.cs) and [AccessorCapture](Runtime/AccessorCapture.cs) into the same folder.
3. Place [AccessorTrace.js](Interop/AccessorTrace.js) under `Inputs` and [AccessorExport.cs](Editor/AccessorExport.cs) under `AgentScripts`. Run the export through Unity Pipeline in a clean batch Editor. Keep the temporary test paths free. The export makes an offline locale set and UI panel, builds the signed project and writes a separate macOS reference player.
4. Run the player in batch mode with Metal. Check the `Accessor DPI` line in `capture.log`. This physical panel uses the reference DPI as its fallback on displays without a density reading. The layout assertions expect one pixel per panel unit. Compare its phase boundaries and values against the Lens Studio run. Wait for `Accessor | 1245 checks, 4188 measurements PASS`. [The verifier](../tools/accessor-measures.mjs) rejects a changed input, missing phase, truncated stream or any differing measurement. Keep the generated players, logs and scene assets private.

The [compression tests](../tests/compression.test.mjs) also exercise independent encoders, invalid input and output limits. The [property tests](../tests/property-binding.test.mjs) check method and property lookup. The [control tests](../tests/panel-ranges.test.mjs) exercise direct and ray selection separately from the exported client.

## Jobs101 and collection storage

Start with the [Jobs101 guide](../Manual/Jobs.md). Use a **new** project at `.work/Unity67/Streams` with Unity 6000.7.1f1, Collections 6.7.0, Mathematics 1.4.0, Burst 2.0.0 and the bridge. Set **Product Name** to **PolySpecsStreams** and enable **Allow ‘unsafe’ Code**. Use the macOS player, a clean batch Editor, a single clean scene and signing. Store private builds outside version control.

1. Check out [the source revision](https://github.com/Unity-Technologies/EntityComponentSystemSamples/tree/5f77d4d2ac20d9367506e2ec49bd5618cd21756c) separately. With the Editor closed, run the following from the PolySpecs root. This verifies 41 pinned files and installs the capture scripts. It stops if a destination file exists.

```sh
LAB="$PWD/.work/Unity67/Streams"
node tools/jobs-sources.mjs /path/to/EntityComponentSystemSamples "$LAB/Assets/JobsSource"
node tools/jobs-setup.mjs --client
```

2. In the lab run [StreamExport.cs](Editor/StreamExport.cs) and [SeekExport.cs](Editor/SeekExport.cs) with Unity's `script eval`. Each prints a new directory. Set `STREAM` to the absolute StreamCase directory and `SEEK` to the absolute SeekCase directory. The latter contains a player with the four scenes. The scene preparation changes the two population counts and bounds in temporary copies. It adds an observer and leaves Unity’s game scripts alone.
3. Run both players. Each writes to fresh files beside its app bundle. Use the commands below to copy only the clock values into the Lens drivers. The Unity position and selection records remain on the Mac.

```sh
"$STREAM/Stream.app/Contents/MacOS/PolySpecsStreams" -batchmode -force-metal -noaudio -logFile "$STREAM/capture.log"
"$SEEK/Seek.app/Contents/MacOS/PolySpecsStreams" -batchmode -force-metal -noaudio -logFile "$SEEK/capture.log"
node tools/jobs-setup.mjs --clocks "$SEEK"
```

4. Run `SeekExport.cs` again to sign the four Lenses in the same directory. Check all four signatures and the stream signature. Run `node tools/jobs-setup.mjs --finish "$SEEK"` to clear the build marker. A new measurement needs a new player export.
5. Open the stream project in Lens Studio. Pause the preview and run the first capture below. Open one Step project at a time and run the second capture with `N` set to 1 through 4. Close each preview before continuing.

```sh
MARK="Stream | 2185 checks, 5171 measurements PASS"
node tools/accept.mjs "$STREAM/Project" stream "$MARK" "$MARK" 95000
N=1
MARK="Seek $N | 180 updates, 56 actors captured"
node tools/accept.mjs "$SEEK/Step$N/Project" "seek$N" "$MARK" "$MARK" 95000
```

The [verifier](../tools/jobs-measures.mjs) reads both recordings. Every sampled position and selection must agree within 1 mm. For all sampled search inputs the chosen position must also be a nearest target in its own recording. Step 1 exposes only the actor poses. Run `node --test tests/jobs-measures.test.mjs` to exercise the verifier, including the case where both players return the same incorrect answer. Use the measured frame intervals to judge speed. The clock passed to the game advances by 1/30 second per update.

## XR Interaction Toolkit Examples

Start with [the six exercises](../Manual/Stations.md) for controls and reach. Use Unity 6000.7.1f1 on macOS with the standalone player target, URP 17.7, Input System 6.7, a clean batch Editor, signing enabled and the installed bridge. Keep private projects and exports outside version control. The two [6.7 source upgrades](../tools/upgrade-fixture.mjs) below run before the first Unity import. They verify the original and resulting C# hashes. Omit `--apply` to validate the migration without changing a file.

1. Check out the [pinned examples](https://github.com/Unity-Technologies/XR-Interaction-Toolkit-Examples/tree/881f7e197c7b0958621ebd1a05f249bbe254d36f) at `.work/Unity67/Stations`. Run `node tools/upgrade-fixture.mjs Stations --apply`. This migrates the key collection in Keychain to EntityId. Keep the supplied samples. Use XR Interaction Toolkit 3.7.0, XR Hands 1.10.0, OpenXR 1.16.1, XR Management 4.5.4 and the installed PolySpecs XR package. The [source manifest](stations.lock.json) pins 547 files, including the material imports made by Unity.
2. Copy [StationsBuild.cs](Editor/StationsBuild.cs) to the project's `AgentScripts` folder. After import, run `node tools/station-measures.mjs --prepare` at the repository root. It verifies the files and installs the six pose sequences in the project's `Inputs` folder. Set `PROJECT` to the absolute project path and use `unity command --project-path "$PROJECT" script eval --result-only -- --file AgentScripts/StationsBuild.cs --timeout 625`. Each scene gets a temporary rig placement and scale. The exporter checks the scene bytes after the build.
3. Open one exported project at a time in Lens Studio. With `N=04`, run `node tools/accept.mjs "$(cat "$PROJECT/Builds/latest-station$N.txt")/Project" "station$N" "Station $N | " "Station $N | " 143000` from the repository. Repeat with 01, 02, 03, 08 and 09. Close each preview when finished. Run `node tools/station-measures.mjs` and `node --test tests/station-receipts.test.mjs` to check the inputs, outcomes and timings. Each input stores frame, hand slot, camera-relative x, y and z in millimetres, pinch state and roll. These checks measure scripted tasks in the Simulator.
4. For a physical test, run `node tools/station-measures.mjs --clear-inputs`, then `node tools/station-measures.mjs --live`. Repeat the Unity export. Use the **new directory returned by Unity**. The latest-station pointers deliberately stay on the recorded builds. Confirm signature verification and that the reports omit the usage ID. Check reach, hand loss and sustained timing on the glasses.

### Compare selection and skinned mesh data

Use a separate run for each row. Install the two C# clients from [Runtime](Runtime) in the named Assets folder and the JavaScript file from [Interop](Interop) in `Inputs`. Copy the exporter from [Editor](Editor) into `AgentScripts` under the name given. Use the same batch command as above with that exporter. It builds the Lens and a matching macOS player from one temporary scene.

| Project and label | Runtime files | Exporter and destination | Observer | Player |
| --- | --- | --- | --- | --- |
| Stations · xr-selection | SelectionCases / SelectionTrial.cs and SelectionCapture.cs | GrabSelectionTrials.cs → SelectionExport.cs | GrabSelectionTrace.js → SelectionTrace.js | Selection.app |
| Warriors · deformation | SkinCases / DeformationTrial.cs and SkinCapture.cs | DeformationTrials.cs → SkinExport.cs | SkinTrace.js | Skin.app |

Run the executable under the player's `Contents/MacOS` with `-batchmode -force-metal -noaudio -logFile "$RUN/capture.log"`, where `RUN` is the absolute directory containing the app. Keep the binary `selection.values` or `skin.values` alongside the log. Move the clients and their enclosing folder to `AgentScripts` before the original scene tests. Keep a single copy of each folder. For each row, open `$RUN/Project` and use the command below. Set `LABEL` to the row's label and `MARKER` to `Selection | 193 checks, 1427 measurements PASS` or `Deformation | 221 checks, 5390 measurements PASS`.

```sh
node tools/accept.mjs "$RUN/Project" "$LABEL" "$MARKER" "$MARKER" 99000
node --test tests/station-receipts.test.mjs tests/character-receipts.test.mjs
```

### Compare Warriors with a macOS player

1. Copy `InputSystem_Warriors_Project` from [the selected revision](https://github.com/UnityTechnologies/InputSystem_Warriors/tree/b7945bd71c7d47cc1876dd1d046c811fa3a311a4) into `.work/Unity67/Warriors`. Use Cinemachine 2.10.5. Run `node tools/upgrade-fixture.mjs Warriors --apply` to port its Kawase render pass to Render Graph. Include the missing `TMPro.cginc` and `TMPro_Properties.cginc` from TMP Essential Resources. The [manifest](warriors.lock.json) identifies the exact inputs. The migration affects one render feature. All 24 other C# files remain unchanged.
2. In the private project, place [CharacterPlayer](Editor/CharacterPlayer.cs), [CharacterCapture](Runtime/CharacterCapture.cs) and [WarriorsTrials](Editor/WarriorsTrials.cs) under `AgentScripts` and [WarriorsTrace](Interop/WarriorsTrace.js) in `Inputs`. Also copy `CharacterCapture.cs` into Assets for the reference build only. Run the CharacterPlayer exporter as above. Remove the temporary Assets copy from the private project before exporting the Lens.
3. Under the returned `Warrior-…` directory, create `Record-badges`. Set `OUT` to its absolute path. Run the macOS player with `-force-metal -screen-fullscreen 0 -screen-width 800 -screen-height 450 -polyMeasureCharacter "$OUT" -logFile "$OUT/Player.log"`. Wait for `Character comparison complete`. Save the path relative to Builds, including `/Record-badges`, in `Inputs/character-source.txt`.
4. Run WarriorsTrials. Open the exported `00/Project` in Lens Studio. Set `MARKER="Warriors | 144 updates, 25 poses captured"` and run `node tools/accept.mjs "$RUN/00/Project" warriors "$MARKER" "$MARKER" 127000` with `RUN` set to the returned Pilot directory. The [comparison](../tools/warrior-measures.mjs) checks character movement, the player label and 83,050 vertex samples. It does not test the whole game or verify the final postprocessed image.

## Two-handed games

Follow [Games](../Manual/Games.md) for the controls and project settings. The [manifest](playthrough.lock.json) pins the upstream revisions, the tested script, assembly, scene, prefab and action files, and the original hashes for migrated files. Import both projects under `.work/Unity67` and keep copyrighted assets and generated Lenses there. Use the installed SDK for both the interactive and recorded exports.

1. In `Playroom`, install the Input System test framework and add [the test assembly](PlayMode/PolySpecs.RouteTests.asmdef), [RouteChecks](PlayMode/RouteChecks.cs), [SensorChecks](PlayMode/SensorChecks.cs) and [InputClockChecks](PlayMode/InputClockChecks.cs). Copy the [route list](Fixtures/playthrough.json) to `Inputs/Playthrough.json`. Keep MazeLevel0 and MazeLevel1 in that order at the start of the build list. Run the Play Mode tests and retain all six reference files from the same test run. The tests supply keyboard states, read scores and sample object positions. They leave all game scripts and scenes unchanged.
2. In `Paddle`, build a standalone macOS player with [MatchCapture](Runtime/MatchCapture.cs) in a runtime assembly that references the game. Use [PaddlePlayer](Editor/PaddlePlayer.cs) with a clean build path. Launch the local player with `-batchmode -nographics -noaudio -polyMatchCapture`. Repeat three times with `-polyLoadScreen` to pause the scaled clock from the mode request through activation. Move each run’s `observations.ndjson` and `fixed.ndjson` before the next launch. In [matchclock.json](Fixtures/playthroughs/matchclock.json), store the three paused observations under `rows` and the two entries of `repeats`. Store the additional ordinary run under `unpaused`. Keep the pinned ordinary reference for [matchroom](Fixtures/playthroughs/matchroom.json). Use its recorded rows in order, including the goal, restart and menu transitions. Remove the capture component and its source before building the Lens. The player submits menu choices by UI Toolkit events and operates the paddles from a virtual keyboard. The Simulator uses hand rays to click the UI and drag the two controls.
3. For a signed comparison, enable API recording with `apiUsageFrame = -1` for manual emission and include [RouteTrace](Interop/RouteTrace.js) or [MatchTrace](Interop/MatchTrace.js) as a preview extension. For a Playground scene, precede RouteTrace with `const polyRoute=` followed by the game entry, extended with the rate, seed and reference clock, serialized as compact JSON and terminated by a semicolon. Keep [all reference observations](Fixtures/playthroughs) separate from the exported game. The Playground replay receives the initial times and input plan. A threshold in a step can stop the input when the target score is reached.
4. Build into `Builds/Pilot-<32 hex digits>/<two digit index>`. The package ID is `dev.polyspecs.tests.` followed by the label in the input file, or `matchroom` and `matchclock` for PaddleGameSO. For `matchclock` only, precede MatchTrace with `const polyHoldLoadClock=true;`. The observer includes the initial Update and pauses game time while the requested mode loads. It receives no expected poses, scores or scene activation times. Set each `Builds/latest-<label>.txt` to its absolute build directory. In Lens Studio, run [accept](../tools/accept.mjs) through the corresponding `Route | <label> controls complete` or `Match | three modes complete` marker. Use a separate build without the extension and with API recording disabled on glasses.
5. [The comparison](../tools/playthroughs.mjs) checks all outcomes, object identity by name, active state, recorded intervals, source hashes and managed API use. Its motion comparison retains position and angle differences even when scores match. Time measured at the entry to each Simulator callback includes scene loads after the first five ticks. Wall time is independent of the fixed 30 Hz simulation input. Run `node --test tests/playthroughs.test.mjs` from the repository root.

[Sensor timing](Fixtures/sensor-timing.ndjson) uses 54 cases and ten physics steps per case. Verify the crossing step and callbacks with both solvers. [Clock observations](Fixtures/unscaled.json) include paused, half-speed, normal and double-speed frames. The test supplies elapsed render intervals and checks Unity’s reported scaled and unscaled time at both update stages.

## Replay a full Unity player run

For these four comparisons keep the macOS player, reference captures and signed Lens in the same private lab until verification finishes. Run the Editor scripts in batch Edit Mode. Launch each built app through its executable under `Contents/MacOS` and check its exit status. Open one Lens at a time in the Simulator. Pass the matching label and final log line to [accept.mjs](../tools/accept.mjs). The recorder joins each run to the player **after** capture. Keep the individual game and camera runs for a separate Editor comparison.

### Check scene transitions and time

Use the empty stage in the Rigs lab described below. Import only one row at a time. The [player comparison](../tools/player-measures.mjs) checks the length and order of both streams and compares the clock as integer words.

| Label | Copy from Runtime to Assets | Copy from Interop to Inputs | Evaluate in Editor |
| --- | --- | --- | --- |
| `hierarchy` | `HierarchyTrial.cs`, `HierarchyWitness.cs` and `TreeCapture.cs` in `TreeCases/` | `TreeTrace.js` | [HierarchyTrials.cs](Editor/HierarchyTrials.cs) |
| `duration` | `FrameTrial.cs` and `ClockCapture.cs` in `ClockCases/` | `FrameSeriesTrace.js` as `ClockTrace.js` | [FrameTrials.cs](Editor/FrameTrials.cs) |

Run the resulting `Tree.app` or `Clock.app` with `-batchmode -nographics -noaudio`. Keep `tree.values` or `clock.values` beside the app. Check [503 hierarchy measurements](simulator/hierarchy.json) or [2,176 time measurements](simulator/duration.json) after the signed replay. A clock word is a piece of one value. Count the 63 time checks separately.

### Compare the same level sequence

- **Camera selection** — In Rigs, copy [ViewCapture.cs](Runtime/ViewCapture.cs) into `Assets`. Evaluate [PlayerViews.cs](Editor/PlayerViews.cs). Run its app in batch mode with graphics enabled. From the repository root, run `node tools/view-measures.mjs "ViewPlayer-<id>/ShotSeries-<id>"` with the two new directory names under `Rigs/Builds`. The tool writes the level schedule into `Inputs/ViewTrace.js`. Evaluate [RelayTrials.cs](Editor/RelayTrials.cs). Record as [relay](simulator/relay.json) and check both camera identity and pose.
- **Game outcomes** — In the Playroom lab copy [SequenceCapture.cs](Runtime/SequenceCapture.cs) into `Assets` and [playthrough.json](Fixtures/playthrough.json) to `Inputs/Playthrough.json`. Evaluate [SeriesPlayer.cs](Editor/SeriesPlayer.cs). Run its app with `-batchmode -polySequence`. Run `node tools/sequence-evidence.mjs "Sequence-<id>/Trace-<id>"` with the resulting directory names under `Playroom/Builds`. Evaluate [SequenceTrials.cs](Editor/SequenceTrials.cs) with the generated input schedule in place. Record as [sequence](simulator/sequence.json). Inspect the input, scores, motion and every frame interval, including scene changes.

## Compare Cinemachine, players and vehicles

Use a separate URP project at `.work/Unity67/Rigs` with product name **Rigs**, the standalone macOS target and the [recorded versions](camera-projects.json). Import **Shared Assets**, **2D Samples**, **3D Samples** and **Input System Samples** through Cinemachine's Package Manager page. Keep the sample scripts, controls, scenes and packages intact. Keep imported assets and generated builds private.

1. Install the bridge archive and Test Framework. Save an empty scene at `Assets/Stage.unity` and create `Builds` in the project root.
2. Place the [Axle](Runtime/AxleTrial.cs), [Window](Runtime/WindowTrial.cs), [Sky](Runtime/SkyTrial.cs) scripts and [the runtime assembly definition](Runtime/PolySpecs.AxleLab.asmdef) in `Assets/AxleLab`. Copy [AxleChecks](PlayMode/AxleChecks.cs) and [its test assembly](PlayMode/PolySpecs.AxleTests.asmdef) to `Assets/AxleTests`. Copy [CrewChecks](PlayMode/CrewChecks.cs), [CourseChecks](PlayMode/CourseChecks.cs) and [their test assembly](PlayMode/PolySpecs.CrewTests.asmdef) to `Assets/CrewTests`.
3. Copy the [Axle](Interop/AxleTrace.js), [Crew](Interop/CrewTrace.js), [Course](Interop/CourseTrace.js), [Drive](Interop/DriveTrace.js), [Magnet](Interop/MagnetTrace.js), [Sky](Interop/SkyTrace.js), [Window](Interop/WindowTrace.js) observers to `Inputs` with their original names. Run the three test classes separately in batch Play Mode. Save their NUnit results in the repository as `.work/nunit31/axle.xml`, `crew.xml` and `course.xml`.
4. Open the clean stage in batch mode. Evaluate [Axle](Editor/AxleTrials.cs), [Window](Editor/WindowTrials.cs), [Sky](Editor/SkyTrials.cs), [Camera](Editor/CameraTrials.cs) as Editor scripts. The last script compiles 20 neutral camera builds and three input replays. The verifier checks 121 input file hashes and the installed Unity package versions.
5. Open one exported project at a time in Lens Studio. Use the matching label and end marker from [the verifier](../tools/rig-evidence.mjs) with `node tools/accept.mjs "$BUILD/Project" "$LABEL" "$END" "$END" 69000`. For `cameras00` through `cameras19`, use `Course | 60 frames captured`. The other labels are `windows`, `sky`, `axle`, `crew`, `drive` and `magnets`. Run timing checks alone. Recheck the published results offline with `node --test tests/rig-evidence.test.mjs`.

[Read the limits](../Manual/Multiplayer.md#read-the-camera-comparison) before comparing runs. A scene can finish with a different camera pose. The viewer shows those differences even if the program ran without errors. The separate gameplay runs check actions, player ownership and camera targets. Only the viewport and sky tests compare rendered samples against Unity.

## Reproduce camera checks

1. Open the starter or Playground and try [Field Notes](../Manual/Cameras.md). In Playground, run `FieldNotesChecks` in Play Mode. It writes screenshots to `Playground/Builds/Tests`. Check that the album stays unchanged as the camera pulls back and releases all three prints on reset.
2. In the separate `.work/SampleLab` Unity 6 URP project with the SDK installed, run `python3 tools/camera-lab.py --local-only` from the repository root. Use the 3D Universal Renderer for the Stack trial. Save an empty scene, refresh scripts and stay in Edit Mode.
3. Run the staged Editor scripts for `Optics`, `Targets`, `Commands`, `Batch`, `PaletteInfo`, `Pipeline`, `Aperture`, `Shift` and `Stack`. For example, evaluate [StackTrials.cs](Editor/StackTrials.cs) from `AgentScripts/StackTrials.cs` in the project. Each successful build records `Builds/latest-<name>.txt` using a lowercase name. The tests use explicit game camera surfaces.
4. For each build, open `Project/PolySpecs.esproj` in Lens Studio. Run `node tools/accept.mjs <Project> stack "Stack | 30 pixels" "60 frames |"` with the actual Project folder. Repeat with the corresponding slug and checkpoint for each trial. The script verifies the SPK signature and records the Simulator results. Keep only reviewed reports and first-party fixtures.
5. With the [pinned source checkouts](camera.lock.json) available through `tools/upstream.py`, omit `--local-only` and run `python3 tools/camera-lab.py --check` after staging. Repeat the Editor and Simulator steps for [Mosaic](Editor/MosaicTrials.cs) and [Looking](Editor/LookingTrials.cs). These tests supply independent geometry and a simple image pass. Keep upstream source, exported code and private projects outside the public tree.
6. Run `node --test tests/optics.test.mjs tests/field-notes.test.mjs`. The portable tests exercise generated programs, target lifetimes, command cleanup and six input rates. The Node photo adapter supplies synthetic pixels. Pixel comparisons of actual Lens cameras require Lens Studio.

The Shift trial samples 252 points across four Unity projections. The reference run matched 245 within 0.03 per channel. The other seven samples were on silhouettes. Each matched a mixture of two real Unity colors from the center and four one-pixel neighbors within 0.035 per channel. The test rejects a difference in a solid area or more than seven such edge blends. The URP overlay test samples five points at each of six steps. The batch test checks ten pixels on five frames and confirms that no extra GameObjects are created.

## Compare camera output and mesh updates

Use a disposable Unity 6000.7.1f1 Universal 3D project with URP 17.7, the bridge, a saved empty scene and no other scripts driving cameras. Start in Gamma. Select the PC pipeline and add the mobile renderer at index 1 after the default renderer. Set grading to Low Dynamic Range and LUT size to 32.

1. Copy the named trial classes from [Runtime](Runtime) into `Assets`. Include [RenderListFeature](Runtime/RenderListFeature.cs), [RenderStampFeature](Runtime/RenderStampFeature.cs) and [PaintCards.compute](Runtime/PaintCards.compute) directly under `Assets`. Copy their matching JavaScript traces from [Interop](Interop) to `AgentScripts` at project root.
2. Run the corresponding scripts in [Editor](Editor) in batch Edit Mode with a graphics device. For example, run `unity command --project-path "$PROJECT" script eval --result-only -- --file AgentScripts/ViewTrials.cs --timeout 440` after copying the script there. Check `accepted` and `signatureVerified`, open the generated project in Lens Studio, and use the output folder named in `Builds/latest-<label>.txt`. Use the same Simulator preset for every run.
3. Run `node tools/accept.mjs "<output>/Project" <label> "<start>" "<end>" 180000` from this repository. Wait for the result before switching projects. Keep each reference with its own build. Change the pipeline settings for the last two runs as shown.

| Editor script | Label | Start | End | What to compare |
| --- | --- | --- | --- | --- |
| [View](Editor/ViewTrials.cs) | viewstudio | Camera volume | 66 C# checks PASS | Local and global overrides, priorities and profile ownership |
| [RenderRequest](Editor/RenderRequestTrials.cs) | renderrequests | Render requests | 60 frames | Stacks, standalone cameras and nested draws |
| [RenderStamp](Editor/RenderStampTrials.cs) | renderstamp | Render stamps | 60 frames | Four color attachments and pass inputs |
| [RenderList](Editor/RenderListTrials.cs) | renderlist | Render lists | 60 frames | Material, depth and stencil changes |
| [VertexStream](Editor/VertexStreamTrials.cs) | vertexroom | Vertex streams | 60 frames | Two renderers sharing geometry and a compute update |
| [LensOptics](Editor/LensOpticsTrials.cs) | lensoptics | Room sampled | Room sampled | Distortion, fringe and Panini projection |
| [ColorRoom](Editor/ColorRoomTrials.cs) | colorgamma | Room sampled | Room sampled | Gamma with low dynamic range grading |
| ColorRoom | colorlinear | Room sampled | Room sampled | Linear with low dynamic range grading |
| ColorRoom | colorhdr | Room sampled | Room sampled | Linear with high dynamic range grading |

Run `node --test tests/camera-evidence.test.mjs tests/vertex.test.mjs`. The [comparison code](../tools/camera-evidence.mjs) checks individual samples and the recorded extrema. Inspect the [measured swatches](../Manual/Volumes.md#inspect-the-recorded-colors) for differences. HDR grading uses the same SDR test colors. The [attachment test](simulator/renderstamp.json) records the missing shadow data separately. Color matches cannot establish shadow quality or timing on glasses.

### Preview a shared mesh

Use Playground in batch mode with a graphics device. Start [LiveGeometryTrials](Editor/LiveGeometryTrials.cs) with Play to Lens stopped and Wi-Fi access disabled. Open the private project under the folder in `Playground/Builds/latest-live-geometry.txt`. Collect the Simulator log and start [LiveGeometryChecks](../Playground/Assets/BridgeChecks/PlayMode/LiveGeometryChecks.cs) in Unity Play Mode while the collector is running.

```bash
dir="$(cat Playground/Builds/latest-live-geometry.txt)"
node tools/lens-preview.mjs "$dir/Project" RunAndCollectLogsTool '{"mode":"refresh","previewName":"Simulator","maxWindowMs":105000,"untilText":"Live shared geometry and vertex stream PASS"}' > "$dir/geometry.log.json"
node tools/verify-live-geometry.mjs "$dir/geometry.log.json"
```

Stop the host after the test. The [loopback result](live-geometry.json) covers eight acknowledgements for 4,608 vertices, including six mesh updates and one new asset snapshot. Use `--write` on the verifier only after reviewing the result. Keep the host, pairing data and raw logs private. Run `node --test tests/live-meshes.test.mjs` to check interrupted transfers and resynchronization.

## URP renderer features

Use the [setup guide](../Manual/RendererFeatures.md) to try Harbor Grade. The published renderer comparisons used the 3D Universal Renderer in a separate, saved and clean `.work/SampleLab` project with URP 17.2.0, Linear color and PolySpecs installed. Use Render Graph for new Unity 6.7 tests. The classic cases require the earlier URP project. Keep its package cache, copied Unity examples and generated Lens projects private.

1. Run `python3 -B tools/feature-lab.py palettedial`. This verifies the [URP sample file hashes](feature-sources.json), stages the local examples, test scripts and shader, and selects a [trial](renderer-cases.json). Refresh the project in Unity. Use `--check` to verify the staged inputs.
2. Run `AgentScripts/FilterTrials.cs` in that project in Edit Mode. The script adds features to the in-memory renderer, records three Unity reference draws, builds the companion Lens and restores the renderer and pipeline mode. Leave the settings unsaved during the test.
3. Open the generated project identified by `Builds/latest-palettedial.txt`. In the repository, run `node tools/accept.mjs <Project> urp-palettedial "camera and pass targets PASS" "targets PASS"` with the actual Project directory. Compare this [report](simulator/urp-palettedial.json) with the [compatibility mode run](simulator/urp-classicdial.json).
4. Repeat with the other case names and matching `urp-` labels. For negative tests try `cubic`, `hdr`, `distant`, `ramp` and `minimum`. Expect a blocking PS194 and no package. Run `node tools/compare-filters.mjs` and `node --test tests/renderer-features.test.mjs tests/render-graph.test.mjs` to check the recordings and replay the first-party fixtures.

The 31 cases compare 2,214 sampled colors and 468 callback values. The nine image trials also compare all 6,144 pixels on frames 14, 48 and 84. Start with `paletteinput`. Then run `edge`, `curve`, `kernel` and `combined` with each of the prefixes `palette` and `classic`. The two rendering paths use the same camera and three Strength settings. Each image stores 64 bottom-up scanlines as [run-length encoded RGB](../tools/rgb-rows.mjs). The comparison checks every pixel within two channel steps and cross-checks 48 readings in each frame. The [benchmark](../Manual/Benchmark.md) also requires the filter to change edges while preserving flat regions. The mask sweep and persistent color copies have separate checks.

To exercise two cameras and hand input, install all three SDK tarballs, stage the URP checks and run `python3 -B tools/guide-lab.py --project .work/SampleLab`. Run [HarborTrials](Editor/HarborTrials.cs) in SampleLab. Its generated Field Notes scene uses the guide’s `HarborFade` code with the same feature. The [Simulator check](simulator/harbor.json) compares material strength on both cameras, then tests the three photos and reset. Use `node tools/accept.mjs <Project> harbor "60 frames on the viewfinder and game screen PASS" "three distinct captures and reset PASS" 79000`.

## Reproduce navigation checks

Run the first two commands in the checkout for the bundled movement comparisons. The host driver additionally enables the native tests. Use a C++20 compiler, CMake 3.20 or newer and matching Node headers. On machines where the default headers path below is missing, supply the directory containing `node_api.h`.

```sh
node tools/navigation-motion.mjs
node --test tests/navmesh.test.mjs tests/glowbrook.test.mjs
headers="$(dirname "$(dirname "$(command -v node)")")/include/node"
python3 Playground/Packages/com.polyspecs.bridge/Native~/build-navigation.py .work/nav-sdk --targets host --node-include "$headers"
node --test tests/native-navigation.test.mjs
```

The straight walks compare eleven values per frame, including exact booleans and path status. The maximum allowed error for continuous values is 0.00003 in the corresponding units. The automatic crossing cases compare eight fields. They require matching link occupancy, landing and path flags at every frame. At a wide tile seam they allow 1.7 mm along the path axis and 0.024 m/s in that component of velocity. See [the tests](../tests/navmesh.test.mjs).

1. Open Playground and run `GlowbrookChecks` in Play Mode. The test loads the real Arcade scene. It records the start, hover, far island and win in `Playground/Builds/Tests`.
2. For the other comparisons use a separate Unity 6000.7.1f1 project named `.work/SampleLab` with the three matching SDK tarballs, AI Navigation 2.0.17, Timeline 6.7.0 and the Unity Test Framework. Fetch the two pins and stage only the selected components.

```sh
python3 -B tools/upstream.py Unity-Technologies/NavMeshComponents UnityTechnologies/ATerribleKingdom
python3 -B tools/nav-lab.py
python3 -B tools/nav-lab.py --check
```

3. Save a clean empty scene. Run `NavWalkChecks`, `NavLinkChecks` and `NavCrowdChecks` in Play Mode. These write `Builds/nav-walk.json`, `Builds/nav-link.json` and `Builds/nav-crossing.json`. Keep those measurements separate from the simulated outputs.
4. Use Unity Pipeline in SampleLab to evaluate `AgentScripts/NavTrials.cs`, `WalkTrials.cs`, `CrossingTrials.cs`, `BakeTrials.cs`, `SourcesTrials.cs` and `IslandsTrials.cs`. Each script needs a saved scene without other navigation data. Inspect the saved scene again after switching tests. The scripts use temporary additive scenes and write `Builds/latest-*.txt`.
5. Open each generated Lens Studio project and check the PASS marker listed in its Simulator report. Keep the Islands source and build private. The public fixtures contain only the original PolySpecs probes, methods, test scenes and Unity reference values.

## Compare clean Arcade exports

Run [BuildArcade.cs](Editor/BuildArcade.cs) in Playground and [verify the matching starter](#check-the-project-download). Do this before opening any of those projects in Lens Studio. With the reviewed [Arcade results](arcade.json) and [starter receipt](starter.json) in place, run

```sh
python3 -B tools/verify-arcade.py /path/to/PolySpecsArcade
```

The [comparison](arcade-exports.json) includes every generated Lens project file, asset, method and scene. Both builds must verify their own signed packages and satisfy the 25 MB limit. The comparison excludes the package envelope, local logs and build report from byte equality. Development keys can differ across installations. Pass `--write` to record a release after every file matches.

## Reproduce cloth checks

Run [ChimeChecks](../Playground/Assets/BridgeChecks/PlayMode/ChimeChecks.cs) in Play Mode to check a wrong bell, three notes, hover exit and reset. For the installed sample, include [ChimeTrace.js](Interop/ChimeTrace.js) in SampleLab’s `Inputs` before [ConsumerTrials](Editor/ConsumerTrials.cs). Open the generated `kit-chimes` project, then run

```sh
node tools/accept.mjs "$(cat .work/Unity67/SampleLab/Builds/latest-consumer.txt)/kit-chimes/Project" kit-chimes "60 frames |" "3 cloth contacts, ray, calm and poke reset PASS" 120000
```

[The local tests](../tests/chimes.test.mjs) drive the release program at nine rates spanning 15–120 Hz and a variable schedule with a 125 ms stall. A separate check disables the solver and verifies that pressing Left cannot score. Both the Arcade runner and the tests look for `.work/cloth-sdk/host/cloth_driver.node`. Set `POLYSPECS_CLOTH_DRIVER` to use another build.

The [cloth guide](../Manual/Cloth.md) uses data from an independent Unity macOS player and Lens Studio’s Simulator. The observer reads the position and normal channels from the rendered Lens mesh after deformation. Neither the reference positions nor the recorded playback controls are inputs to the Lens.

Run `node --test tests/cloth.test.mjs` to verify all five receipts, recompare the 50 Hz and component captures, and check the six interactive replays. The two native tests require a host build. From the repository root, use CMake and the headers for your version of Node.

```sh
python3 Playground/Packages/com.polyspecs.bridge/Native~/build-cloth.py .work/cloth-sdk --targets host --node-include "$(node -p 'require("path").resolve(process.execPath, "../../include/node")')"
node --test tests/cloth.test.mjs
```

To make new captures, start a disposable Unity project at `.work/ClothLab` with the bridge installed. Use a clean, saved scene in a batch Editor and the macOS build target.

1. Copy `ClothMotion.cs`, `ClothCapture.cs`, `ClothApiTrial.cs` and `ClothApiCapture.cs` from `Validation/Runtime` into `Assets/ClothTests`. Copy `ClothTrace.js` and `ClothApiTrace.js` from `Validation/Interop` into `AgentScripts`.
2. Run `Validation/Editor/ClothPlayer.cs` and `ClothSettingsPlayer.cs` as Unity Pipeline evaluation scripts. Run `python3 tools/cloth-reference.py .work/ClothLab` from the repository. Each player must reproduce the same bytes twice for its clock.
3. Run `Validation/Editor/ClothTrials.cs`. For each of `30`, `50`, `60`, `90` and `api`, find the corresponding project in `Builds/latest-cloth-<key>.txt`. Open its `Project/PolySpecs.esproj` in Lens Studio.
4. Run `node tools/accept.mjs <project-folder> cloth-<key> "Cloth" "vertices sampled" 220000` for the API run. Use `"positions and normals sampled"` as the final marker for the four mesh runs. Review the exported package, the raw Simulator log and the receipt before replacing any baseline.

The four motion tests cover 377,520 positions and the same number of normals. One frame outside tolerance fails the comparison. Each clock uses the same 110 animation steps, so elapsed times differ. No timing or thermal claim follows from these recordings.

## Reproduce Humanoid motion

Use Unity 6000.7.1f1 and the checked-in Stride Sync scene in Playground. Run both Play Mode tests in [StrideChecks](../Playground/Assets/BridgeChecks/PlayMode/StrideChecks.cs). RetargetMotion records the two native Animator outputs, and LaunchWithHands verifies the release inputs and finish. Exit Play Mode with one clean, saved scene open.

1. Run [StrideTrials](Editor/StrideTrials.cs) through Unity Pipeline. It checks that sampling preserves the author’s scene, hierarchy, transforms, preview count and undo group. Copy the resulting `Playground/Builds/Tests/stride-proof.js` to `.work/Unity67/SampleLab/Inputs/StrideProof.js` before running [ConsumerTrials](Editor/ConsumerTrials.cs).
2. Run [BuildArcade](Editor/BuildArcade.cs) and `node tools/arcade.mjs --write` to record the uninstrumented scene. Install the three packaged tarballs in SampleLab and run ConsumerTrials there.
3. Open each project in Lens Studio before its corresponding command. Scripted poses exercise a canceled pinch, a ray launch and a poke, then verify both arrivals and reset.

```sh
node tools/accept.mjs "$(cat Playground/Builds/latest-arcade.txt)/stride-sync/Project" stride-sync
node tools/accept.mjs "$(cat Playground/Builds/latest-stride-proof.txt)/Project" stride-motion "two Avatars, one clip" "finish and reset PASS" 88000
node tools/accept.mjs "$(cat .work/Unity67/SampleLab/Builds/latest-consumer.txt)/kit-stride/Project" kit-stride "two Avatars, one clip" "finish and reset PASS" 88000
node tools/stride-motion.mjs --capture
```

The capture compares the actual generated scripts of both Playground exports with the published [example](../Examples/stride-sync). To repeat the six timing schedules without either editor, run `node tools/stride-motion.mjs`. It uses the checked-in [Unity poses](stride-unity.json), includes both loop boundaries and treats opposite quaternion signs as the same rotation. The contact metric is the maximum distance from the first planted foot position during each half cycle. These are Unity world-space measurements, independent of device tracking accuracy.

## Reproduce Playables checks

1. Open the Playground project. Run `PocketRailChecks` in Play Mode. This records the two screenshots and measured poses in `Playground/Builds/Tests`. From the repository root run `node tools/compare-rail.mjs`. To refresh a reviewed Unity capture, run the same command with `--write` and inspect the reference diff. The tool verifies the C# source, test and scene builder fingerprints.
2. Evaluate [RailTrials.cs](Editor/RailTrials.cs) from a single saved, clean Playground scene, open the generated Lens Studio project and run the command below from the checkout. The test uses a [public input trace](Interop/RailTrace.js). A separate `ConsumerTrials` run exercises the three installed tarballs.
3. For the custom track checks, use a separate Unity 6000.7.1f1 project named `.work/SampleLab` with the three SDK tarballs, Timeline 6.7.0, uGUI, the Input System and Test Framework. Save an empty scene. Review the [component list](playables.lock.json) and the licenses for the three upstream sources. Stage only the listed C# files and our probes in the private project.
4. Refresh Unity and run `PolySpecs.Measurements.ClockChecks` in Play Mode to record `Builds/clocks.json`. Evaluate the individual `AgentScripts/*Trials.cs` files staged by `tools/graph-lab.py` in the Unity editor. Each creates a temporary scene, builds it with its own trace and records a `Builds/latest-*.txt` path. Use the Simulator with that project and check the expected marker recorded in the corresponding JSON report. Tracks and Layers need more than 60 frames.
5. Run the portable tests separately. Their public fixtures exclude third-party scripts. The unmodified mixer, track and lever runs require the private lab. Compare the signed package and script hashes before combining results.

```sh
node tools/accept.mjs "$(cat Playground/Builds/latest-rail.txt)/Project" rail-play "five parcels, win and reset PASS" "five parcels, win and reset PASS" 85000
python3 -B tools/upstream.py Unity-Technologies/Unity-Atrio-Demo UnityTechnologies/ATerribleKingdom Unity-Technologies/XR-Interaction-Toolkit-Examples
python3 -B tools/graph-lab.py
python3 -B tools/graph-lab.py --check
node --test tests/playables.test.mjs tests/pocket-rail.test.mjs
```

## Reproduce UI Toolkit checks

- **Ferry Desk** uses the [forms guide](../Manual/Forms.md). Run `FerryDeskChecks` in Playground Play Mode. Use [FerryDeskTrials.cs](Editor/FerryDeskTrials.cs) to read four palette states from Unity and build the [replay](Interop/FerryDeskTrace.js). The simulator must reach “three passes and restart PASS”. Separately select Passenger with the simulated keyboard enabled, enter Mia and press Return.
- **Fields, lists and animation** use a saved private SampleLab scene with the SDK installed. Stage the [pinned sources](#third-party-trials), then run `python3 tools/paint-lab.py`, `python3 tools/entry-lab.py` and `python3 tools/metro-lab.py`. Copy `EntryTrace.js`, `ManifestTrace.js` and `MetroTrace.js` from [Interop](Interop) to SampleLab’s Inputs folder. Refresh Unity. Evaluate the matching [Entry](Editor/EntryTrials.cs), [Manifest](Editor/ManifestTrials.cs) and [Metro](Editor/MetroTrials.cs) scripts. Check each simulator trace against its Unity observations. For Manifest, wait for “Unity viewport and callback positions PASS” after pinning the route.
- **Sky Dial** uses the scene in the starter. Run `SkyDialChecks` in Play Mode and evaluate `Validation/Editor/SkyDialTrials.cs` from Playground to build the input replay. The callback trace is in `Validation/Interop/SkyDialTrace.js`.
- **Data binding** uses `PanelDataTrials.cs` from Playground. The editor drives a second panel for 42 updates before it builds a clean instance with the expected values. `tests/panel-data.test.mjs` runs the exported code with those results.
- **Custom drawing** uses the pinned source projects in a private SampleLab checkout. Run `python3 tools/paint-lab.py`, copy `Validation/Interop/PaintTrace.js` into that project’s `Inputs` folder and refresh Unity. Evaluate `Validation/Editor/PaintTrials.cs`, then run `node tools/compare-paint.mjs --write`. Keep the reference images and project private. The published report contains aggregate errors and build hashes.
- Run the corresponding Lens Studio projects through `tools/accept.mjs`. A software triangle comparison alone cannot establish how the display camera frames the panel.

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

Open **Playground** and choose **Window / TextMeshPro / Import TMP Essential Resources** if the project lacks TMP Settings. Wait for the fonts and materials to import. In **Window / General / Test Runner**, select PlayMode and run **PolySpecs.Checks**. Save any work before running Editor probes. The files under [Editor](Editor) are Unity Pipeline C# scripts with top-level statements. They run in the Editor scripting context. Keep them outside Assets. `BuildArcade.cs` opens each saved scene and restores the original. Then run `node tools/arcade.mjs` to check signed output and the emitted runtime. Use `--write` only to replace the checked-in example data and reports after reviewing results.

Use `GeometryTrials.cs` with `node tools/geometry.mjs`, `SkinTrials.cs` with `node tools/skin.mjs`, and `AnimationTrials.cs` with `node tools/animation.mjs`. These require the latest local build folders. Lens Studio automation requires a local project and Studio integration. Never check in an automation token.

### Compile the guide examples

Run `python3 -B tools/compile-guides.py --list` to check C# code fences in [Manual](../Manual/) without opening Unity. To type-check the examples on macOS, compile Playground with the target Editor. In a separate Input System project, import [Rally.inputactions](Fixtures/Rally.inputactions) into `Assets` and run [RallyGenerate](Editor/RallyGenerate.cs) in batch mode. Keep the two files together. Supply the directories containing the Addressables and AR Foundation assemblies from projects compiled with the same Editor.

```bash
python3 -B tools/compile-guides.py \
  --rally "$INPUT_PROJECT/Assets/Rally.cs" \
  --assemblies "$ADDRESSABLES_PROJECT/Library/ScriptAssemblies" \
  --assemblies "$AR_PROJECT/Library/ScriptAssemblies"
```

The check uses Unity's C# compiler and the real package references. It supplies enclosing declarations for short fragments, reports errors at the original Markdown lines and deletes the temporary library. It does not run the examples or test their behavior in a Lens.

### Compare compiled game logic

Run the Playground Edit Mode suite in Unity 6.7 LTS before using these commands. The tests write fresh Unity references to `Playground/Builds/Captures`. Run the commands at the repository root on that same checkout.

```bash
node tools/control-flow.mjs
node tools/grid-arithmetic.mjs
node tools/shared-storage.mjs
```

- `ControlFlowChecks` compares 24 compiled methods over 176 inputs. Cases include nested loops, branches into a shared body, exception filters, enumeration, mutation and value identity.
- `GridArithmeticChecks` compares results over 1,024 inputs. The comparison retains the bit pattern of finite floats, including signed zero, and treats NaN payloads alike.
- `SharedStorageChecks` compares initialization and 128 updates using generic, dynamic and explicit hash keys. It reads the same bytes through references and pointers. The test uses the Burst module included in Unity 6.7. It checks signed and unsigned native integers independently from pointer slots. Run `node --test tests/shared-storage.test.mjs` to replay the [saved capture](Fixtures/shared-storage/) and the pointer safety checks without opening Unity. To refresh the capture, run the Edit Mode suite, check `node tools/shared-storage.mjs` for 513 matches, then copy `methods.js`, `scene.json` and `expected.json` from `Playground/Builds/Captures/shared-storage/` into the fixture directory.

Use [Lightwell](../Manual/Lightwell.md) for a game-level test. The [input replay](Interop/LightwellTrace.js) cancels a hover, checks hint, undo and reset, solves three boards with 15 ray and 15 poke selections in total, and returns to the first puzzle. It reconstructs connections from the live meshes and their rotations. The timing receipt separates controls and each solution. A successful run that misses the frame budget still counts as a timing miss.

### Compare animation playback

Run the Playground Edit Mode and Play Mode tests in Unity 6.7 LTS. `BlendSpaceChecks` and `AnimationClockChecks` write their captures to `Playground/Builds/Captures`. Run both comparisons from the repository root.

```bash
node tools/blend-spaces.mjs
node tools/animation-clocks.mjs
```

The first compares clip weights and poses on 107 trees. The second compares 654 snapshots, including state membership, times, weights and positions. Both use an absolute tolerance of 0.00001. See [animation coverage](../Manual/Animation.md#verify-the-export) for precision limits.

For a separate Simulator check, run `CueSheetChecks` in Play Mode, then use `Validation/Editor/CueSheetTrials.cs` from the saved batch project. Open the exported project, run the SPECS Simulator and capture the Cue Sheet trace. Keep Unity’s reference outside the Lens. `tools/cue-sheet.mjs` verifies the source hashes and the comparison. Run `node --test tests/cue-sheet.test.mjs` to check the published recording.

### Check runtime sprite images

1. In Playground, run the Play Mode test `PolySpecs.Checks.SpritePressChecks.BuildAndBend`. Keep `Builds/Captures/sprite-press.json` from this run. It contains the C# values and camera samples for six poses.
2. Copy [SpritePressTrials.cs](Editor/SpritePressTrials.cs) and [SpritePressTrace.js](Interop/SpritePressTrace.js) to `Playground/AgentScripts/`. With a single saved scene open in batch mode, run the C# file using Unity's `script eval`. It builds and signs two projects from identical sprite data.
3. Open each generated `Project/PolySpecs.esproj` in turn. From the repository root, select the corresponding label and run the comparison with Lens Studio's Simulator connected.

```sh
BUILD=$(cat Playground/Builds/latest-spritepress.txt)
LABEL=sprite-default  # repeat with sprite-layers
PASS="Sprite Press | atlas, sprite change, override and blend PASS"
node tools/accept.mjs "$BUILD/$LABEL/Project" "$LABEL" "$PASS" "$PASS" 62000
```

Review [the six frames](../Manual/Sprites.md) alongside the recorded results in `Validation/simulator/`. Compare each RGB reading and both timing windows. The first window includes camera readbacks. The final 240 frames measure the animated scene after those readbacks.

### Repeat the Unity UI checks

1. Run `PolySpecs.Checks` in Unity Play Mode. In addition to the scripts’ assertions, ScrollChecks writes `Builds/scroll-reference.json` for [ScrollTrials](Editor/ScrollTrials.cs). Keep the same Unity and uGUI versions.
2. Run [PictureTrials](Editor/PictureTrials.cs), [CanvasMaskTrials](Editor/CanvasMaskTrials.cs), [TransitionTrials](Editor/TransitionTrials.cs), [ChoiceTrials](Editor/ChoiceTrials.cs) and [ScrollTrials](Editor/ScrollTrials.cs) in the Playground project. Retain `scene.json`, `methods.js` and each available `reference.json` in the corresponding fixture. Open one generated Lens project at a time. Use `node tools/accept.mjs <Project> <label> "<expected PASS line>"` with the marker in the matching trace. Check both blend variants of the picture and mask fixtures.
3. With the matching Simulator project open, run `node tools/capture-surfaces.mjs --pictures --write` and `swift tools/compare-pictures.swift --write`. Repeat with `--layers` for the second build. For the mask pair, replace `--pictures` with `--masks` on the capture command and add `--masks` to the Swift command. The tools verify the script digest and record only the generated virtual camera chart.
4. Run `node --test tests/picture-pixels.test.mjs` for an independent PNG check without Unity or CoreGraphics. Run `npm test` for the compiled C# results, hit testing, clone isolation, focus, button transitions, scroll layout, nested masks, selection callbacks and input traces. [Review the comparisons](../Manual/UI.md#compare-unity-ui-renders).

### Repeat the material checks

1. Use [LitTrials.cs](Editor/LitTrials.cs) in Playground. Its isolated camera uses the Mobile quality level for the Unity references. The script restores the previous level. In a standalone Simulator run check both PASS lines from [LitTrace.js](Interop/LitTrace.js). Verify the package and script digests before updating [the signed result](simulator/lit.json) and [the separate linear run](simulator/lit-layers.json).
2. Copy only the generated `methods.js`, `scene.json` and `reference.json` into `Validation/Fixtures/lit`. With that project open, run `node tools/capture-surfaces.mjs --write` and `swift tools/compare-surfaces.swift --write` on macOS. Repeat both commands with `--layers` with the second project open. The capture tool verifies the same input scene and uses the original Unity images for both comparisons. Review each PNG and `node --test tests/lit.test.mjs`. The camera sees only the chart layer. [Compare the images](../Manual/Rendering.md#compare-lit-materials).
3. Run [WristTrials.cs](Editor/WristTrials.cs) once in Playground and again in a local project with the XRI 3.7.0 Hands Interaction Demo. Keep the `../Validation/Interop/WristTrace.js` reference accessible. The script clones the installed sample material if present, replaces the mask with black and draws two procedural quads. It embeds Unity’s measured brightness values in the test script. Run each signed project in the Simulator for at least 77 frames. [WristTrace.js](Interop/WristTrace.js) compares the samples and checks that the two edges differ.
4. In an idle batch Editor on loopback, run [LiveSurfaceTrials.cs](Editor/LiveSurfaceTrials.cs) and open its private host in the Simulator. Capture the Simulator session with `RunAndCollectLogsTool` while running the separate `PolySpecs.Measurements.LiveSurfaceChecks` Play Mode test. After both pass, run `node tools/verify-live-material.mjs <local-log.json> --write`. Close the Simulator and call `PlayToLens.Stop()`. Keep hosts, session logs and pairing material private.

### Compare the score and text layout

Use a disposable, saved Unity 6.7 scene with the SDK archives and TMP Essential Resources. Keep the project, font and reference exports private. The editor scripts below run through Unity Pipeline in batch mode.

1. Put [ScoreCardTrial.cs](Runtime/ScoreCardTrial.cs) under `Assets`. Copy [ScoreCardTrace.js](Interop/ScoreCardTrace.js) to `AgentScripts` in the project root.
2. Run [ScoreCardTrials.cs](Editor/ScoreCardTrials.cs). It records four strings per text generator, closes the reference scene and builds a fresh one. Use the path in `Builds/latest-scorecard.txt` to open `Project/PolySpecs.esproj` in Lens Studio.
3. With Simulator available, run the following from the repository. Set `LAB` to the absolute path of the comparison project.

```sh
node tools/accept.mjs "$(cat "$LAB/Builds/latest-scorecard.txt")/Project" scorecard \
  "8 captions, 80 values matched Unity PASS" "Score Card | 30 scoreboard updates PASS" 54000
```

The [signed run](simulator/scorecard.json) checks character, vertex, line and word counts exactly. Position and preferred-size tolerance is 0.1 point. The timing window spans updates 65–364. Interval 1 ends at update 2, so skip the first 63 intervals. This includes all 30 score changes. The [interactive chart](https://polyspecs.dev/text-input/#compare-the-two-text-modes) shows each interval and the work inside it.

For a deeper comparison, run [TypeTrials.cs](Editor/TypeTrials.cs) in the same project. It measures Unity 6.7’s text generation, editing and selection services. Build the host driver with CMake, a C++ compiler, Node headers and the pinned font libraries. Set `WORK` to a scratch directory outside the SDK and `NODE_HEADERS` to the directory containing `node_api.h`.

```sh
python3 -B Playground/Packages/com.polyspecs.bridge/Native~/build-text.py "$WORK" \
  --targets host --node-include "$NODE_HEADERS" \
  --test-font "$LAB/Assets/TextMesh Pro/Fonts/LiberationSans.ttf"
node tools/text-layout.mjs --compare "$WORK/host/text_driver.node" "$LAB"
```

Use `--record` to update the [aggregate report](text-layout.json). Check its source digests with `node tools/text-layout.mjs`. Geometry and cursor positions allow 1/16 point. The report counts cases over 1/32 point separately. Flags, glyph identities, line breaks and UTF-16 edit results must match exactly. On three elided labels the native Unity cursor API has no reliable result. The test checks clipped glyph data and validates finite cursor positions on the bridge, without comparing those positions to Unity. Tests of cursor preview state do not exercise the device keyboard or a complete IME.

### Compare buffered 2D queries

Repeat the score project setup with [BasinTrial.cs](Runtime/BasinTrial.cs), [BasinTrace.js](Interop/BasinTrace.js) and [BasinTrials.cs](Editor/BasinTrials.cs). Open the project named by `Builds/latest-basin.txt`.

```sh
node tools/accept.mjs "$(cat "$LAB/Builds/latest-basin.txt")/Project" basin \
  "47 overloads, 56 buffered queries" "60 frames |" 28000
```

The [comparison](simulator/basin.json) checks counts, layer identities, overflow into unused slots, three null buffers and distances within 1 mm. Use the [dynamic physics tests](../Manual/Physics.md#read-the-comparisons) for contacts and joints.

## Reproduce particle and comfort checks

1. Run `PolySpecs.Checks.ComfortChecks` in Play Mode. The reference uses Unity’s actual unscaled intervals, which can vary between runs. Run [ComfortTrials.cs](Editor/ComfortTrials.cs) in Edit Mode before copying the new reference. The [test extension](Interop/ComfortTrace.js) supplies only the recorded frame intervals. XRI providers and the compiled script set visual state.
2. Run [SheetTrials.cs](Editor/SheetTrials.cs), [ConfettiTrials.cs](Editor/ConfettiTrials.cs), [FlightTrials.cs](Editor/FlightTrials.cs) and [FormationTrials.cs](Editor/FormationTrials.cs) in Playground. Refresh each local fixture’s `scene.json`, `methods.js` and `reference.json` from the matching export. FormationTrials writes a second file into the flight fixture.
3. With the corresponding companion project open, use `node tools/accept.mjs <Project> sheets "3456 coordinates PASS" "60 frames |"`. This checks the separate SPK signature and captures all four corners from each native mesh. Run `node tools/compare-sheets.mjs`. Check `confetti` with marker `432 collision values PASS` and the same 60-frame finish. For `flight` and `comfort` wait for `1632 motion and UV values PASS` and `72 frames with overlap, pause and reversal PASS` respectively.
4. Run `node --test tests/sheets.test.mjs tests/confetti.test.mjs tests/flight.test.mjs tests/comfort.test.mjs`. In a separate project containing XRI Starter Assets, use [XRConfetti.js](Interop/XRConfetti.js) on the original emitters. [The signed trial](simulator/xr-confetti.json) records mesh counts through the burst and retirement. No third-party art is part of the fixtures.

## Original Unity scenes

The [Unity 6.7 scene audit](sample-audits.json) passes 14 scenes with warnings and reports one missing script on the [outdoor camera](../Manual/Projects.md#check-the-outdoor-camera). For Gem Hunter Match, build all five scenes starting from Init so the player creates the manager at startup. The six XR package demos and both 2D games have separate signed build and 60-frame Lens Studio startup records. Check each record for the Unity and sample versions used. Check the [board](board.json) and [farm](farm.json) records for channel counts and encoding. Each simulator report includes a signed SPK digest and script hash. The warning count in simulator output refers to runtime log messages. Read the audit for Editor diagnostics.

Happy Harvest reaches the crop and inventory checkpoints while its house day cycle throws null-reference exceptions. The benchmark leaves the case open. The unmodified [Simulator run](simulator/harvest-walk.json) and [offline replays](farm.json) include the counts. `node tools/farm.mjs <private project> --write` records the measurements and returns a failing exit status if any callback failed. In `tools/accept.mjs`, append `--record-errors` after the log window to retain a diagnostic report from an observer that supplies an exact count. The command still fails.

| Original sample | Launch | Additional evidence |
| --- | --- | --- |
| XR Hands | [Visualizer](simulator/xr-visualizer.json), [Gestures](simulator/xr-gestures.json) | [Joint motion](simulator/xr-hand-visualizer.json) and [tracking loss](simulator/xr-gestures-poses.json) trials |
| XRI Starter Assets | [Launch](simulator/xr-start.json) | [Far grab, property block and release](simulator/xr-start-input.json) |
| XRI Hands Interaction | [Launch](simulator/xr-hands.json) | [Video timeline and seek](simulator/xr-hands-input.json) |
| XRI World Space UI | [Launch](simulator/xr-ui.json) | [Poke, drag, dropdown and dynamic panel dismissal](simulator/xr-ui-input.json) |
| XRI Spatial Keyboard | [Launch](simulator/xr-keys.json) | [Far focus and 11 edits](simulator/xr-keys-input.json) |
| Gem Hunter Match | [Five scenes](simulator/gem-scenes.json) | [One swipe in Lens Studio](simulator/gem-swipe.json), [level outcomes and replays offline](board.json) |
| Happy Harvest | [Four scenes](simulator/harvest-scenes.json) | [Failed replay](simulator/harvest-walk.json) with two items harvested and managed exceptions. [Inventory and reload offline](farm.json) |

Before an audit or export of either 2D project, run [BakeSamples2D](Editor/BakeSamples2D.cs) in the Unity Editor with graphics and compute support. Start from a saved, clean scene. The script opens the first enabled build scene to initialize the sample’s render pipeline. Keep the Editor ticking until `VfxBaker.Busy` is false. Repeat after a clean import or a change to an effect. Check `VfxBaker.Status`, then run [Audit2D](Editor/Audit2D.cs). The exporter checks for all 23 Gem Hunter effect entries, including 11 flow maps, and all 31 Happy Harvest entries. The latter produce 30 distinct PS155 notices. Missing frames prevent promotion of the build.

For grid math, copy [CoordinateTrial.cs](Runtime/CoordinateTrial.cs) into SampleLab’s `Assets/CanvasLab`, [CoordinateChecks.cs](PlayMode/CoordinateChecks.cs) into `Assets/CanvasTests` and [CoordinateTrace.js](Interop/CoordinateTrace.js) into `Inputs`. Run the CheckGrid Play Mode test, retain the XML in `.work/nunit31/coordinate.xml` and run [CoordinateTrials.cs](Editor/CoordinateTrials.cs). Use the Simulator label `coordinate` and wait for `60 measurements PASS`. The [comparison](simulator/coordinate.json) checks each direction of a 19 × 13 grid, typed lists, integer overflow and changes by reference.

To compare UI Toolkit transitions, install [TransitionTrial.cs](Runtime/TransitionTrial.cs) and [Transition.uss](Runtime/Transition.uss) in SampleLab’s `Assets/CanvasLab`. Copy [TransitionChecks.cs](PlayMode/TransitionChecks.cs) to `Assets/CanvasTests` and [StyleTransitionTrace.js](Interop/StyleTransitionTrace.js) to `Inputs`. Run the CoverLifecycle Play Mode test, save its XML in `.work/nunit31/transition.xml`, then run [StyleTransitionTrials.cs](Editor/StyleTransitionTrials.cs). Use the Simulator label `transition` and wait for `21 measurements PASS`. The [receipt](simulator/transition.json) checks the event sequence and property values, including the reversal and the USS class change.

For Animator timing, run [LoopTrials](Editor/LoopTrials.cs) in Playground. Copy its scene, method and reference files to [the loop fixture](Fixtures/loop/) and open the generated project. Run `node tools/accept.mjs <Project> loop "Loop |" " sampled"` and `node --test tests/animation.test.mjs`. At each frame the comparison checks both event counts, whether the action holds control and whether the Animator is idle.

When a single project changes, run `node tools/sample-pairs.mjs --record-pair gem "$GEM"` after checking both signed builds in the Simulator. This compares the exported scene, script functions, sound content and program bytes outside the input observer. It also verifies the other seven pairs against their own Simulator reports. Each Gem Hunter Match replay must reach an idle board with a fresh set of legal moves after the first cascade.

For the private board, run [MeasureBoardUI.cs](Editor/MeasureBoardUI.cs) in Unity to get independent layout bounds. Then run `node tools/board.mjs "$GEM" --verify` against the signed gameplay build. It checks six cold starts before playing all 20 board runs. For the harvest control, use `node tools/farm.mjs "$HARVEST" --assigned-lights --cold-start` to insert a 2.15-second stall on the first outdoor frame. Use `--assigned-lights --low-rate` for a separate stress test of digital movement, animation events, two harvested items and an inventory reload at 3, 4, 5, 6, 7, 8 and 10 Hz. Both options leave the benchmark records unchanged. After the standard control run, `node tools/farm.mjs "$HARVEST" --assigned-lights --write-stress` repeats all eight schedules and writes [separate results](farm-stress.json). Each must complete all four stages and restore inventory from the same signed build without an exception.

Use [BuildSamplesXR](Editor/BuildSamplesXR.cs) and [BuildSamples2D](Editor/BuildSamples2D.cs) on isolated local imports. The original launch reports have no test extension. The [input drivers](Interop/) run on separately signed copies. The offline tools use the generated JavaScript without native rendering. Run `node tools/board.mjs <gem-project> --verify` to compare every replay against the recorded runs, or `node tools/farm.mjs <harvest-project>` after export. Keep private scenes and binaries outside Git.

### Compare the launch and input builds

Use separate local imports for XR, Gem Hunter Match and Happy Harvest. Run `node tools/sample-pairs.mjs --stage "$XR" "$GEM" "$HARVEST"` with each variable set to a private project directory. The command prepares the input scripts outside Assets and refuses to overwrite a changed file.

1. For XR, write `start ui keys hands visualizer gestures` to `Builds/xr-selection.txt` and run BuildSamplesXR. Repeat with a `+` appended to each key. For each 2D project run BuildSamples2D twice, with `full` then `trace` in `Builds/2d-selection.txt`.
2. Run the launch and input builds in the Simulator and record the [receipts](simulator/) with `tools/accept.mjs`. Use the labels in the table above and wait for the final observer checkpoint. Preserve failed comparisons, including the exception count.
3. Run `node tools/sample-pairs.mjs --record "$XR" "$GEM" "$HARVEST"`. It checks the signed packages against their receipts, compares the scene and methods files byte for byte, then verifies that restoring the standard extension recreates the launch script exactly. Repeat this step before releasing the private exports from disk.
4. Anyone can run `node tools/sample-pairs.mjs --verify` to check the published [hashes](sample-pairs.json) against the observers and Simulator receipts. Program identity and gameplay results are reported separately. A replay with script errors remains a failure even when both programs match.

[Terrain](simulator/terrain.json) compares 1,120 point queries after tile changes, including negative cell coordinates, negative scale, rotated maps, offsets, disabled components and an attached body. [Stencil](stencil.json) compares samples inside, outside and beyond sprite masks. [Motion](simulator/motion.json), [layout](simulator/layout.json), [blend shapes](simulator/morphs.json) and [particle buffers](simulator/drag.json) have separate focused runs.

### Native 3D dynamics

[The CPU comparison](native-physics.json) replays two Unity 6000.2.6f2 captures against the same C++ solver used in the Lens module. All 4,800 positions and rotations agreed within 1 mm and 1° across 120 fixed steps. The [body trace](simulator/rigid.json) and [joint trace](simulator/hinges.json) exercise callbacks, CCD, drives and breaks in Lens Studio. Neither test estimates headset latency.

The native module matched 185 of 185 box corrections within 2 mm and 3° and 1,067 of 1,068 sweep distances within 1 mm. The [random depth trial](simulator/depth.json) checked 4,096 decisions and 2,187 corrections. The [random cast trial](simulator/volume.json) recorded one extra hit on 9,216 sweeps. Retain that exception when comparing versions.

To repeat the native tests, install Clang, Git, CMake and matching Node headers. Run from the repository root. The script fetches the pinned PhysX revision into a private build directory. A locally installed Node may have its headers elsewhere.

```sh
headers="$(dirname "$(dirname "$(command -v node)")")/include/node"
python3 Playground/Packages/com.polyspecs.bridge/Native~/build-physics.py .work/ps-physics \
  --targets host --node-include "$headers"
node tools/compare-native.mjs
node --test tests/native-physics.test.mjs tests/port.test.mjs
```

Run `PolySpecs.Measurements.PortCaptureChecks` in Unity Play Mode. The two tests load a fresh crane from the saved scene or instantiate a copy for each timed release. Keep the original game script and collider callbacks in both cases. Review `port.json` and `port-clone.json` under `Playground/Builds/Captures/` and copy them to [port-unity.json](port-unity.json) and [port-clone-unity.json](port-clone-unity.json). With the native host built, run `node tools/port-motion.mjs --write` to record 240 releases for each of the [saved](port-motion.json) and [cloned](port-clone-motion.json) scenes. PolySpecs presses Drop through XRI after the same number of fixed steps as Unity’s direct Drop call. The pose comparison uses rigidbody positions and rotations before rendering interpolation. The test reads the final pose immediately after the contact step, while the cargo is active. Reading the rigidbody after the next game update can return a zero position and identity rotation for a delivered crate. The diagram rounds positions to millimetres for display and the error calculation uses unrounded positions. Each contact stores the path index, one-based dock number and contact X and Y in millimetres. At 2.36 s two docks report contact on the same fixed step. Scoring waits for both callbacks.

Use `--write` on the comparison command only after reviewing new reference captures. Without a host driver, the general test suite skips native replays. The signed Simulator traces and standalone SPKs use the distributed libraries independently.

### Hinge orientation

The [Unity recording](hinge-frames.json) and [Simulator recording](simulator/hingeframes.json) cover 21 local hinge axes on three rigs. Each rotor has its own anchor. One set starts level, one starts tilted and one uses a lighter load with a longer lever. Check steps 1 to 4 and then every tenth step through 100. This samples the impulse as well as the subsequent swing.

1. Use a clean batch project with the bridge and Unity 6.7. Copy [HingeFramesTrial.cs](Runtime/HingeFramesTrial.cs) into its runtime assembly and [HingeFramesTrace.js](Interop/HingeFramesTrace.js) into `AgentScripts`.
2. Run [HingeFrames.cs](Editor/HingeFrames.cs) with Unity CLI’s `script eval`. The script builds a standalone Lens and simulates a separate copy of the rotors in a Unity physics scene. The path in `Builds/latest-hingeframes.txt` contains the export and `reference.json`.
3. Open the generated Lens project. From the repository root, set `out` to that path and run the comparison. Accept a new reference only after examining both measurements.

```sh
marker='Hinge frames | 63 bodies, 100 fixed steps PASS'
node tools/accept.mjs "$out/Project" hingeframes "$marker" "$marker" 90000
cp "$out/reference.json" Validation/hinge-frames.json
node --test tests/hinge-frames.test.mjs
```

The [verifier](../tools/hinge-frames.mjs) requires all 882 position and rotation pairs in order. It checks quaternion length and treats opposite signs as the same orientation. Position and rotation must each stay within 0.1 mm and 0.1° respectively. The run uses a fixed clock and does not measure display speed.

### Dusk Rally

Run `PolySpecs.Measurements.RallyCaptureChecks` in Unity Play Mode. The tests use a local 2D physics scene. One opens the saved scene for every trial. The second instantiates the disabled course, enables the copy, then discards it after each run. Both let the buggy settle for 20 steps and set the motor speed through the game’s own `SetDrive`. Brake after each of 60 through 150 driving steps and observe 60 more steps. Each capture includes one continuous drive for the forward reference.

Copy `Playground/Builds/Captures/rally.json` and `rally-clone.json` to [rally-unity.json](rally-unity.json) and [rally-clone-unity.json](rally-clone-unity.json). Rebuild Arcade and run `node tools/arcade.mjs --write`. Run `node tools/rally-motion.mjs --write` and `node --test tests/rally.test.mjs`. The report includes source hashes, all 182 outcomes and the rendered trajectories. A fresh translated world receives each timed XRI input. Each group contains 151 approach poses and 91 final poses. The cloned Unity case reuses the local physics world between copies. The CPU runner creates a fresh application for each trial.

All 182 scores, stamp times and brake-zone checks agreed, as did both tire contacts at 484 poses. In 480 of 484 poses all three centres agreed within 1 mm. All four larger gaps occurred with instantiated copies. Signed Simulator input and standalone startup run separately. Neither is a device frame-rate benchmark.

### Dynamics, geometry and screen controls

[Physics](physics.json) compares the portable runtime to isolated Unity Edit Mode simulations. Regenerate the summary with `node tools/compare-physics.mjs --write` after running the corresponding [Editor captures](Editor). Use [the manual](../Manual/Physics.md) to inspect the inputs and limitations.

| Trial | Recorded result | Boundary |
| --- | --- | --- |
| [Mesh surfaces](simulator/surfaces.json) | 792 ray and 1,188 overlap decisions agree | Portable box correction differed by more than 2 mm or 3° on 4 of 185 hits |
| [3D sweeps](simulator/sweeps.json) | 1,620 decisions agree. 1,063 of 1,068 portable distances within 1 mm | Isolated sweeps, no high-speed integration test |
| [2D casts and slides](simulator/slides.json) | 1,080 cast decisions agree, one hit distance differs by more than 1 mm. 56 wall slides agree within 1 mm | Simple slide geometry |
| [Joints](simulator/joints.json) and [effectors](simulator/effectors.json) | 1,900 and 840 recorded poses within 1 mm and 1° | Purpose-built mechanisms |
| [Mutable meshes](simulator/meshes.json) | Copies, shared assets, generated geometry and custom collider shapes | Dynamic triangles, selected channels |
| [Suspension and seams](simulator/road.json) | Wheel springs, edge adjacency, hinges and capsule contacts | Compare 600 poses with `tests/road.test.mjs` |
| [Planar impacts](simulator/impact.json) | Contact filters, continuous impacts, velocities, normals and impulses | Separate Unity Play Mode and host checks |
| [Ray depth](simulator/planes.json) | Ray buffers and collider bounds | 517 depth and layer decisions, 92 hits |
| [Simulation clock](simulator/substep.json) | Substeps, limits and sleep | 81 step cases with a separate contact check |
| [Tiled shapes](simulator/tiling.json) | 5,184 point queries across 36 cases | Auto-tiled boxes and polygons, bordered test sprite |
| [IMGUI](simulator/immediate.json) | Ray, direct touch and drag controls | Synthetic poses. The separate Play Mode test injects UI events into the control drawing code. |

#### PhysicsExamples2D

The [94-scene report](mechanisms.json) covers OldPhysics2D at the pinned revision in [projects.lock.json](projects.lock.json). Each solver ran the original scripts for 11,280 local updates. The 12 [signed Simulator batches](simulator/physics-01.json) completed 5,640 updates and 9,704 native steps. These runs check finite body motion, scene changes, selected meshes and three control edits. [Inspect timing by scene](../Manual/Performance.md#compare-simulator-runs). Of 94 short windows, 48 averaged at least 30 fps. None kept 95% of intervals within 33.3 ms.

The separate motion test disables scripts. The script and native solvers each matched 3,847 of 3,861 dynamic poses in the first Unity capture. The criterion is **every sampled pose within 1 cm and 1° for both solvers across five captures**. Of 54 scenes, 51 met it. All three misses also varied between Unity captures. The [comparison table](../Manual/Physics.md#what-happened-on-unitys-own-examples) lists their maximum spread.

1. Review the pinned code. Run `python3 tools/mechanisms.py --unity67` and `python3 tools/mechanisms.py --unity67 --scripts` to stage separate private projects for Unity 6.7. Keep the projects, source assets and generated builds out of Git.
2. Install the bridge. Run [MechanismTrials](Editor/MechanismTrials.cs) in the data-only project, then [DynamicsTrials](Editor/DynamicsTrials.cs) and [DynamicsBundles](Editor/DynamicsBundles.cs) in the scripted one. Use [DynamicsTrace](Interop/DynamicsTrace.js) for the signed builds.
3. Check each signature and capture the complete Simulator output through `Physics timing complete PASS`. A 60-update scene can include multiple fixed physics steps per update. The [route reader](../tools/route-intervals.mjs) checks the scene order and separates elapsed frame intervals from work inside the bridge.
4. Build the local [Box2D driver](../Playground/Packages/com.polyspecs.bridge/Native~/build-planar.py) with `--targets host` and the Node headers. Set `POLYSPECS_PLANAR_DRIVER` to the resulting `host/planar_driver.node`. Run `npm run test:planar` and `node tools/compare-mechanisms.mjs --unity67 --write`. Compare the aggregate and run reports before publishing.

#### Repeat the 24 short Simulator scenes

The [focused comparison](planar-simulator.json) uses the same scripts and measurements as the 94-scene test. It keeps its own signatures, intervals and solver counts. Run `node tools/planar-replays.mjs` to check the saved results.

1. In the scripted Unity 6.7 project, save any existing `Builds/latest-series.txt` value. Set `AgentScripts/packs.txt` to `1,2,7` and run DynamicsBundles. Record the new absolute output directory as `batch`. Restore the original series pointer and pack selection.
2. From the repository root, prepare an empty scratch directory. This keeps the full-series receipts intact.

```sh
root="$PWD"
scratch=$(mktemp -d "$root/.work/replay.XXXXXX")
mkdir -p "$scratch/Validation/Editor" "$scratch/Validation/Interop"
cp Validation/Editor/DynamicsBundles.cs "$scratch/Validation/Editor/"
cp Validation/Interop/DynamicsTrace.js "$scratch/Validation/Interop/"
```

3. For each of `physics-01`, `physics-02` and `physics-07`, set `label` to that name. Open `$batch/$label/Project/PolySpecs.esproj` in Lens Studio. Run the following once per project with the Simulator active. Close the test window before opening the next project.

```sh
(cd "$scratch" && node "$root/tools/accept.mjs" "$batch/$label/Project" "$label" \
  "physics catalog PASS" "Physics timing complete PASS" 96500)
```

4. From the root, run `node tools/planar-replays.mjs --write "$batch" "$scratch/Validation/simulator"`. This verifies the scene order, package and script hashes, raw frame intervals and native step counts. Review the resulting changes before discarding the scratch copy.

#### Compare a desktop player separately

The [player measurements](planar-player.json) use the same 54 dynamic scenes and pose tolerances as the Editor comparison. The Unity 6.7 macOS player reloads each scene in an isolated 2D world on five passes. The two PolySpecs solvers run on the Mac. This check measures physical state without scripts or artwork. The release benchmark still uses the five independent Editor captures.

1. Complete the data-only `MechanismTrials` run above. In the private `.work/Unity67/Mechanisms` project, copy [PlanarPlayerCapture.cs](Runtime/PlanarPlayerCapture.cs) to `Assets` and [PlanarPlayerBuild.cs](Editor/PlanarPlayerBuild.cs) to `AgentScripts`. Refresh and run the latter in batch Edit Mode with the macOS player target. It builds the original scenes plus a temporary bootstrap and writes `Builds/selected-order.txt`.
2. Close that batch Editor. From the repository root, run the new player with a fresh output directory. Keep the app until the comparison is complete.

```sh
lab="$PWD/.work/Unity67/Mechanisms"
player=$(cat "$lab/Builds/selected-order.txt")
app="$player/Order.app/Contents"
binary=$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$app/Info.plist")
run="$player/$(python3 -c 'import uuid; print(uuid.uuid4().hex)')"
"$app/MacOS/$binary" -batchmode -nographics -noaudio -logFile "$run.log" -polyOrders "$run"
```

3. Check the exit status and all 270 captures. Remove the temporary copy of `PlanarPlayerCapture.cs` and its meta file from this project. Copy [PlanarPlayerExport.cs](Editor/PlanarPlayerExport.cs) to `AgentScripts`, refresh and run it in batch Edit Mode. The exporter reads the app’s serialized scene tables independently of the recorded positions and ranks. It reuses that one build for all 54 exports.
4. With the host driver configured, run `node tools/compare-planar-player.mjs "$run" --unity67`. Add `--write` to record the aggregate. The [comparator](../tools/compare-planar-player.mjs) checks all 1,134 registrations. It pairs bodies once by their unique starting pose and motion type, fails on ambiguity, then compares step one and each tenth step through step 100. Each solver must match every moving body on every pass.
5. Keep the player captures through the saved-scene check below. Then remove the private player, exported scenes and individual captures.

#### Check saved-scene registration and reloads

1. In the same Mechanisms lab, evaluate [EditorSeries.cs](Editor/EditorSeries.cs). Add [WorldChecks.cs](PlayMode/WorldChecks.cs) and [its assembly definition](PlayMode/PolySpecs.RepeatabilityTests.asmdef) together under a temporary Play Mode test folder in `Assets`. Run `PolySpecs.Measurements.WorldChecks.ScenePhysics` three times. Set `AgentScripts/physics-capture.txt` to `plain`, `bundle` and `order` in turn. Each records five loads of all 54 scenes. The last test reverses the bundled load order on alternating passes.
2. Copy [BodyTrace.js](Interop/BodyTrace.js) to `AgentScripts`. Evaluate [SceneOrderExport.cs](Editor/SceneOrderExport.cs) in batch Edit Mode. Check [the direct comparison](scene-order.json) with `node tools/compare-planar-player.mjs "$run" --unity67 --saved`. Use `--write` to record. Keep the plain Editor comparison even if every player step passes.
3. Record both signed projects listed by `Builds/latest-bodies.txt` under [bodies-native](simulator/bodies-native.json) and [bodies-script](simulator/bodies-script.json). The [trace reader](../tools/body-measures.mjs) requires all levels and all steps. These are manual simulation steps. Use a game replay for frame pacing.

#### Short game and material checks

- [Dusk Rally](Editor/RallyCadenceTrials.cs) compares the same controls on both solvers. Place [RallyTrace.js](Interop/RallyTrace.js) beside the trial under `AgentScripts` in an isolated Playground project with the Dusk Rally sample. Use batch Edit Mode with macOS player support. Each build runs Unity build callbacks. Verify that the report matched seven scripts and 15 physics components before timing the Lens. Check all three stops, an overshoot and recovery, the time display and a poke to reset. The [lap fixtures](Fixtures/rally-laps) include a two-step change in brake timing. The [native](simulator/rally-native.json) and [script](simulator/rally-script.json) recordings measure elapsed frames in the Simulator.
- [Gem Hunter Match](simulator/gem-pace.json) times loading, opening the board, the first move and the cascade. The full recording includes startup. See the [frame budget](../Manual/Performance.md#compare-simulator-runs) for the shorter windows.
- [Cargo](simulator/cargo.json) compares serialized fields and dictionary behavior. [Styles](simulator/customstyles.json) compares colors, layout and event order. [Enamel](simulator/enamel.json) compares three Unity renders with sampled Lens pixels while changing materials and clipping. Recheck the original tolerances using `node --test tests/scene-studies.test.mjs`.

### 2D visual comparisons and editable terrain

- [Light masks](lighting.json), [normal maps](normals.json) and [shadows](shadows.json) each compare a Unity render to a separate Lens Studio capture. Run `swift tools/compare-lighting.swift` on macOS, then repeat with `--normals` and `--shadows`. Each case has 48 probe locations, 144 channel measurements and an explicit error threshold. See the fixture directories for the source images. Unmeasured pixels, visual motion and hardware costs remain open.
- The [composite trial](simulator/composite.json) compares generation timing, source identity and overlap results across 14 geometry states. The private farm check also changes one tile, compares the regenerated world-space contours to Unity and restores the original footprint.
- The [line trial](simulator/lines.json) uses seven strips with 262 vertices and 501 indices. [Node checks](../tests/lines.test.mjs) compare the Unity BakeMesh results to the portable buffers with reflected winding. The variable-width loop allows 0.00075 units of drift, other positions allow 0.00001 and colors allow one byte.
- The [noise trial](simulator/noise.json) checks buffer values and quad width with a constant remap. [Field tests](../tests/turbulence.test.mjs) compare mean and RMS speed for 133,152 particles in 24 populations. Individual trajectories and frame rate are outside that check.

Use [AuditXR.cs](Editor/AuditXR.cs) with the named Unity package samples imported into a test project. Use [Audit2D.cs](Editor/Audit2D.cs) in separate local imports of Gem Hunter Match and Happy Harvest. Check the six XR scenes first with `node tools/sample-audits.mjs <xr-folder> --xr`. Run `node tools/sample-audits.mjs <xr-folder> <gem-folder> <harvest-folder> --write` before recording Simulator results for a release. All three projects must report the same package version and binding digest. The check compares per-scene errors with the local diagnostics and allows only the documented missing camera component in the original outdoor scene. Keep the full reports local. Run `node tools/sample-audits.mjs --check` to validate the public summary.

The [effect visibility test](gem-effects.json) counts visible batches on each update across six Preview refreshes and six Simulator launches. A frame can include multiple batches. The JSON keys `holdFrames` and `refractionFrames` store these totals. Open the [signed swipe build](simulator/gem-swipe.json) locally and run `node tools/repeat-effects.mjs <Project> 6 --write`. The tool verifies build and script digests and retains numeric observations. Finish all six Preview runs before starting the Simulator. Each run allows 195 seconds for reload and execution with a 36-second game-time limit. An error, a missing effect or an interrupted swipe fails the run.

Use `python3 -B tools/sample-imports.py --unity67 "<archive folder>"` for the private copies in `.work/Unity67/Gem` and `.work/Unity67/Harvest`. If the downloads are separate, add `--gem-store "<Gem archive folder>"`. The [Unity 6.7 comparison](sample-imports67.json) matched 446 of 453 Gem Hunter Match files and 909 of 920 Happy Harvest files. Twelve materials and six settings assets differ. The test copy also needed a Level1 build settings reference. All scripts, scenes and prefabs match. Use [verify-sample-import.py](../tools/verify-sample-import.py) with `--verbose` to review private paths. Omit `--unity67` for the [separate comparison](sample-imports.json) in `.work/TwoD`. Keep the original packages and imported assets private.

### Reproduce the house light comparison

In the private Happy Harvest test project, copy [HouseReference.cs](Runtime/HouseReference.cs) to Assets, [HouseTrace.js](Interop/HouseTrace.js) to Inputs and [HouseReferenceBuild.cs](Editor/HouseReferenceBuild.cs) to AgentScripts. Run the build script with the Unity CLI in an idle macOS batch Editor with a saved test scene. It copies the two original light hierarchies into a temporary scene, suppresses automatic initialization and calls the original public method. The three additional controls assign existing lights to empty fields on a temporary instance. They test null checks only. The job excludes unrelated Resources prefabs from the component test and restores their paths on exit.

Launch the player named in `Builds/latest-house-reference.txt` with `-batchmode -logFile <absolute path to player.log in that directory>`. Run `node tools/accept.mjs <Lens project> house "null null null ok PASS"` on the export named in `Builds/latest-house.txt`. Record with `node tools/house-reference.mjs --record`. Remove the probe script from the private project's Assets before building the original game. The [component result](house-reference.json) is separate from the [failed game comparison](simulator/harvest-walk.json).

### Replay with assigned lights

This optional control uses a disposable copy of the house scene. It leaves the primary [original run](farm.json) and its benchmark result separate.

1. From the same private Harvest import, build the launch and trace pair, then run `node tools/farm.mjs "$HARVEST" --write`. The original run returns an error for unhandled callbacks after writing the diagnostic report.
2. Run [AssignedLightsTrials.cs](Editor/AssignedLightsTrials.cs) from AgentScripts in the same idle batch Editor, with the saved entry scene open and all effects baked. The script assigns the existing global light, copies two rim lights from the farm and checks the original files and build list on exit.
3. Open the projects listed by `Builds/latest-assigned.txt` and `Builds/latest-assignedtrace.txt` in turn. Run `node tools/accept.mjs <project> assigned-scenes` for the first and `node tools/accept.mjs <project> assigned-walk "items through dual-hand input PASS" "items through dual-hand input PASS" 180000` for the second.
4. Run `node tools/farm.mjs "$HARVEST" --assigned-lights --write` and `node tools/assigned-lights.mjs` after recording the original sample pairs. The [report](farm-assigned.json) binds both signed packages to the original source hashes, generated game methods and input observer. See [launch](simulator/assigned-scenes.json) and [harvest](simulator/assigned-walk.json). The four timing schedules include an isolated in-memory save and restore.

## Repeat the touch checks

Run the Unity Play Mode suite in Playground. `TouchChecks` records the Unity control, Enhanced Touch and action states under `Builds/Tests/touch-reference.json`. `GlasswingChecks` uses a real virtual mouse and touchscreen and loads the editable scene additively. Run [TouchTrials.cs](Editor/TouchTrials.cs) in the Editor scripting context to export the comparison Lens. Its [extension](Interop/TouchTrace.js) runs the synthetic schedule and stops on a mismatch. For the portable checks, run `node --test tests/touches.test.mjs tests/glasswing.test.mjs`.

For live play, run [LiveWingTrials.cs](Editor/LiveWingTrials.cs) in an idle batch Editor. Open the private host on loopback, start a Lens Studio Simulator capture and run only `PolySpecs.Measurements.LiveWingChecks` in Play Mode. The [test extension](Interop/LiveWingTrace.js) checks the visual reply from the Editor. Pass the Simulator JSON to `node tools/verify-live-wing.mjs`, then stop the session and close the Simulator. Keep the host and logs private.

For the separate private script lab, see [the staging tool](../tools/touch-lab.py) and [the isolated scene builder](Editor/UpstreamTouchTrials.cs). The inputs come from the pinned InputSystem and Unity-Atrio-Demo sources. Keep the resulting project and package local. Only the [aggregate test log](simulator/touchlab.json) goes into the SDK repository.

## Verify original library files

The [library comparison](package-imports.json) records file counts and hashes from the private test project. Use original, licensed downloads of Final IK, DOTween and Damage Numbers Pro. Import them in `.work/CompatLab` along with the uGUI 2.0.0 TextMesh Pro resources and examples. Install UniTask at the revision below. Keep the archives and seller assets outside the public repository. After Unity finishes importing, run these commands from the repository root.

```sh
revision=73a63b7f672b88f7e9992f6917eb458a8cbb6fa9
inputs=.work/CompatLab/Inputs
mkdir -p "$inputs"
curl -fsSL "https://api.github.com/repos/Cysharp/UniTask/git/trees/$revision?recursive=1" -o "$inputs/unitask-tree.json"
curl -fsSL "https://raw.githubusercontent.com/Cysharp/UniTask/$revision/src/UniTask/Assets/Plugins/UniTask/package.json" -o "$inputs/unitask-manifest.json"
python3 -B tools/package-imports.py "$HOME/Library/Unity/Asset Store-5.x" \
  /Applications/Unity/Hub/Editor/6000.7.1f1/Unity.app/Contents/Resources/PackageManager/BuiltInPackages
```

The check compares Git blob IDs, the Editor's built-in TMP package, original archive payloads and Unity asset GUIDs. It checks the package manifest before Unity adds a cache fingerprint. Unexpected scripts, assembly files, modified scenes and missing assets fail the check. The original archive hashes stay pinned. Use `--record` only after reviewing changes in the private import. The [2D checks](sample-imports.json) use their own downloads and build settings.

## Third-party trials

Use [Inspect API usage](../Manual/Usage.md) to read the [Roslyn survey](usage.json) and reproduce the source selection. A resolved member name does not certify its overload or any project’s playability.

1. Review each upstream license and pin. `python3 tools/upstream.py Pico-Developer/Unity-Spatial-Samples-ForProjectSwan` fetches one sparse pinned source. Omit the repository argument for the full set. `python3 tools/survey.py` inventories the checkouts.
2. Use `python3 tools/fixtures.py` for filtered, numeric data. Keep the resulting sandbox outside packages. The Editor probes `VerifyPrimitives.cs` and `VerifyScenes.cs` run in a separate disposable project under `.work/SampleLab` with the PolySpecs packages installed. See their guards for input requirements. Run `node tools/matrix.mjs` on the results.
3. Only after reviewing the [exact scripts](behaviours.lock.json), run `python3 tools/behaviours.py` with that disposable project closed. Open it to compile, decline automatic edits to those scripts and use `--check` to verify hashes again. The `VerifyBehaviours.cs` probe and `node tools/behaviours.mjs` compare recorded output. Do not distribute upstream source, generated code or assets as part of a PolySpecs package.

## Reproduce the XR Hands timing comparison

Use a private copy of the original XR Hands 1.10.0 HandVisualizer and Gestures samples in Unity 6000.7.1f1. Install each version of PolySpecs in turn. Keep the device disconnected. Copy [HandFrameTrace.js](Interop/HandFrameTrace.js) into the isolated project's AgentScripts folder as both `Trace-gestures.js` and `Trace-visualizer.js`. Put `gestures+ visualizer+` in `Builds/xr-selection.txt`, then run [BuildSamplesXR.cs](Editor/BuildSamplesXR.cs). Each signed build gets a new directory containing the package, scene, program and Project folder.

Use Lens Studio Simulator on the same Mac. Open the project's generated Project directory. With the local Lens Studio integration connected, save the result of each run separately.

```sh
node tools/lens-preview.mjs "$project" RunAndCollectLogsTool \
  '{"mode":"refresh","previewName":"Simulator","maxWindowMs":150000,"untilText":"Two-hand timing 120 frames PASS"}' > "$log"
node tools/lens-preview.mjs "$project" RunAndCollectLogsTool \
  '{"mode":"close","previewName":"Simulator"}'
```

Alternate the baseline and candidate builds, reversing their order on each repetition. Keep all raw logs and project files private. The timing hook samples 120 translated ticks from update 24 through 143. It uses [Lens real-time counters](https://developers.snap.com/lens-studio/api/lens-scripting/documents/Global_Methods_and_Properties). Each tick includes two XR Hands phases. UI and pointer work is reported for Gestures. A displayed 95th percentile is the middle of the three per-run values. These figures cannot predict a physical frame rate.

A capture manifest has `baseline` and `candidate` version strings and two keys in `scenes`, `gestures` and `visualizer`. Each scene has a `before` and an `after`. Each of those contains `dir`, the build directory above Project, and `logs`, the three log paths for that build. Run `node tools/compare-hands.mjs --capture path/to/manifest.json`. Use `--write` to refresh the checked-in aggregates after review. Run without flags to verify the published records on another machine.

The checker matches the timing hook, signature report, package digest, translated scene input, visible mesh, line and text counts, and expected pass markers. The scene hash ignores bare CanvasRenderer declarations on Gestures nodes without a Graphic. No rendering work is removed for that comparison.

## Reproduce runtime component tests

1. Run both Play Mode checks in `PolySpecs.Checks.SpawnChecks` in Playground. Run `Validation/Editor/SpawnTrials.cs` and `Validation/Editor/FactoryTrials.cs` in Edit Mode. Load each generated Lens project and run `tools/accept.mjs` with the corresponding label and expected checkpoint. The reference arrays and compiled PolySpecs probes in `Validation/Fixtures` also run at five frame rates in `tests/spawn.test.mjs`.
2. For the PICO test, prepare the pinned sparse checkout and a private Unity 6.7 LTS project in `.work/SampleLab` with the local bridge installed. Run `python3 -B tools/shape-lab.py`, allow Unity to compile and run `python3 -B tools/shape-lab.py --check`. The staging script verifies the Git revision and source SHA-256. Keep the external source and generated packages local.
3. Run `Validation/Editor/ShapeTrials.cs` inside SampleLab. It creates a temporary scene, records Unity mesh arrays, removes temporary geometry and exports a new standalone project. Open the project under `Builds/latest-workshop.txt` in Lens Studio. From the repository root, run `node tools/accept.mjs "$(cat .work/SampleLab/Builds/latest-workshop.txt)/Project" workshop "PICO Workshop 12 scripts removed"`. Only the aggregate Simulator report belongs in this repository.
4. In Playground run `Validation/Editor/PrimitiveTrials.cs` and open the generated project recorded in `Builds/latest-primitive.txt`. Check the six shapes with `node tools/accept.mjs "$(cat Playground/Builds/latest-primitive.txt)/Project" primitive "66 Unity values PASS"`.
5. Install all three SDK tarballs in a disposable Unity 6.7 project at `.work/Unity67/SampleLab`. Review [the guide inputs](../tools/guide-lab.py), run `python3 -B tools/guide-lab.py` from the repository root and let Unity compile. Use `--check` to verify the published scripts, the test drivers and the traces. Prepare `Inputs/StrideProof.js` as described in [Humanoid motion](#reproduce-humanoid-motion). With a saved scene open, run `Validation/Editor/ConsumerTrials.cs` and open the kit-pulse project. Use `node tools/accept.mjs "$(cat .work/Unity67/SampleLab/Builds/latest-consumer.txt)/kit-pulse/Project" kit-pulse "both scripts removed PASS" "both scripts removed PASS" 30000`. Also run `kit-field` with the marker `64 poses and scales PASS`, `kit-triangle` with `four outline points PASS` and `kit-pick` with `triangle and two queries PASS`. Run the game projects under the same directory with their respective labels and checkpoints.

Use a clean, saved scene in the disposable SampleLab project. ConsumerTrials returns to that scene and removes the copies it creates, keeping the courses for RallyCaptureChecks and PortCaptureChecks. On the next pass it can retire a previous course if its folder and files still match the recorded hash and the starting scene and build settings do not reference it. HarborTrials also removes its own copy of Field Notes. Before starting another release pass, close superseded previews and follow the [storage instructions](../CONTRIBUTING.md#bound-temporary-storage).

### Compare the installed games

After ConsumerTrials and the `kit-rally` and `kit-port` Simulator checks, copy [CourseCapture.cs](../Playground/Assets/BridgeChecks/PlayMode/CourseCapture.cs), [RallyCaptureChecks.cs](../Playground/Assets/BridgeChecks/PlayMode/RallyCaptureChecks.cs) and [PortCaptureChecks.cs](../Playground/Assets/BridgeChecks/PlayMode/PortCaptureChecks.cs) into a Play Mode test assembly in `SampleLab/Assets/ConsumerChecks`. Reference `PolySpecs`, `PolySpecs.XR`, `PolySpecs.Arcade`, `UnityEngine.UI`, `Unity.InputSystem` and `Unity.XR.Interaction.Toolkit`, with the Test Framework enabled. Run the three Rally tests and both Port tests. They use the generated scenes listed in `Builds/latest-rally-scene.txt` and `Builds/latest-port-scene.txt`. Unity can resolve contacts in a different order between exports and between direct loads and clones. Each pair of recordings has two corresponding `.source` files with SHA-256 hashes of the Unity scene, the signed package and the recording. Repeat these tests after every export. The comparison rejects stale or mixed captures.

Run `node tools/rally-motion.mjs --consumer --write` and `node tools/port-motion.mjs --consumer --write` with the host PhysX driver built. These verify hashes against the Simulator records and run the exact installed JavaScript against the same inputs. The [braking](installed-rally.json) and [crane](installed-port.json) summaries are separate from the Playground results.

## Reproduce collections and job tests

1. In Playground, run the Unity Play Mode tests in `BufferChecks`, `NumericChecks` and `JobChecks`. They record values in `Builds/Tests`. Execute [BufferTrials](Editor/BufferTrials.cs), [NumericTrials](Editor/NumericTrials.cs) and [JobTrials](Editor/JobTrials.cs) with Unity Pipeline script evaluation in Edit Mode. Open each generated project in the SPECS 27 Simulator. Compare the signed reports for [containers](simulator/buffers.json), [mathematics](simulator/numeric.json) and [jobs](simulator/jobs.json). The last test includes five time-dependent observations adjusted for Simulator timing.
2. Run [NumericOracle](Editor/NumericOracle.cs) in the same editor and use `node tools/compare-numerics.mjs --write` at the repository root. This exercises selected overloads against the installed assembly, including mixed signs and swizzles. The [summary](numerics.json) counts invocations separately from method names. It measures finite test inputs. `node tools/math-bindings.mjs --check` verifies the generated member lists.
3. For a test of existing scripts, prepare a separate, private Unity project named `.work/SampleLab` with the SDK, Collections and Mathematics installed. Save an empty scene. Use `python3 -B tools/upstream.py Unity-Technologies/Unity-Atrio-Demo` and `python3 -B tools/path-lab.py` to stage the two pinned scripts and our drivers. Let the project compile. Copy [PathTrace](Interop/PathTrace.js) to `Inputs/PathTrace.js` in that project.
4. In SampleLab set `Builds/path-task.txt` to `scene` and run [PathTrials](Editor/PathTrials.cs) in Edit Mode. Play the generated scene, wait for 128 frames, then run [RecordPaths](Editor/RecordPaths.cs) while still playing. Confirm it reports ready. Stop playback, open the saved empty scene, set the task to `build` and run PathTrials again.
5. Open the exported project in the Simulator. Run `node tools/accept.mjs "<build-directory>/Project" path "3 job-driven particles" "destination PASS" 49000` from the checkout. Run `node tools/path-motion.mjs --write` to verify hashes against the [Simulator receipt](simulator/path.json) and compare [128 frames](path-motion.json) with the same time steps. The sphere and three points are synthetic. The original scenes, scripts, SPK and generated program stay out of this repository.

## Check numerical storage, hashes and inline values

1. Run the Playground Play Mode tests in `PrecisionChecks`, `SeedChecks`, `TableChecks` and `FixedChecks`. Run [PrecisionTrials](Editor/PrecisionTrials.cs), [SeedTrials](Editor/SeedTrials.cs), [TableTrials](Editor/TableTrials.cs) and [FixedTrials](Editor/FixedTrials.cs) in Edit Mode. Verify their respective Simulator runs for [loop exits](simulator/precision.json), [64 objects](simulator/seed.json), [tables and queues](simulator/table.json) and [inline values and sorting](simulator/fixed.json). Copy each signed run’s `scene.json`, `methods.js` and `reference.json` into the matching `Validation/Fixtures` folder. Only publish fixtures containing PolySpecs test code.
2. Run [SequenceOracle](Editor/SequenceOracle.cs) in Playground and `node tools/compare-random.mjs --write` in the checkout. The [state comparison](random.json) exercises 57 calls per stream including full-width integer ranges. The numerical comparison above also covers hash variants, affine transforms and rotation extraction.
3. Run [BoundaryTrials](Editor/BoundaryTrials.cs) in Edit Mode. Copy the resulting `Builds/box-boundaries.json` to [box-boundaries.json](box-boundaries.json). Each direction indicates the side containing the moving box. A one marks a stopped body after one step. The 480 rows vary the two origins and two full box sizes around contact distance. Run `node --test tests/box-boundaries.test.mjs` to compare all four directions and both fixture orders.
4. Use `npm test` to replay the recorded programs, expired container views, byte boundaries and other runtime tests.

## Compare Path Creator and a 2D controller

1. Prepare a private Unity 6000.7.1f1 project at `.work/SampleLab`, with the bridge installed and one saved, clean scene. From the checkout, use `python3 -B tools/upstream.py SebLague/Path-Creator Brackeys/2D-Character-Controller`. Review [the pinned scripts](movement.lock.json) before importing. Run `python3 -B tools/movement-lab.py`, let Unity compile and run it again with `--check`. This stages 14 original files and two PolySpecs test drivers.
2. In SampleLab, copy [CourierTrace](Interop/CourierTrace.js) to `Inputs/CourierTrace.js`. Set `Builds/motion-task.txt` to `scene`. Run [CourierTrials](Editor/CourierTrials.cs) with Unity Pipeline in Edit Mode. Open the generated scene in `Builds/latest-motion-scene.txt`, start Play Mode and run [RecordMotion](Editor/RecordMotion.cs) after 240 frames. Confirm the 240 poses, 181 controller samples including the initial state and 20 path points.
3. Stop playback and reopen the clean scene. Set the task to `build` and execute CourierTrials again. Open the exported project in Lens Studio. From the repository root run `node tools/accept.mjs "$(cat .work/SampleLab/Builds/latest-motion.txt)/Project" courier "crouch, release, jumps and reversal PASS" "crouch, release, jumps and reversal PASS" 78000`.
4. Run `node tools/courier-motion.mjs --write`. It matches the package and script hashes from the [Simulator](simulator/courier.json), checks control points, vertices, normals, tangents, cumulative lengths, positions, orientations and callback changes. The [replay](courier-motion.json) contains measurements of our synthetic scene. Keep the upstream source and compiled exports in the private project.

## Compare custom UI and menu interactions

Run the Playground tests in `PointerDeckChecks` and `TypePanelChecks`. In Edit Mode run [DeckTrials](Editor/DeckTrials.cs) and [TypePanelTrials](Editor/TypePanelTrials.cs) in the same checkout. They save output directories in `Builds/latest-deck.txt` and `Builds/latest-typepanel.txt`. Copy each output's `scene.json`, `methods.js` and `reference.json` to its matching Fixtures folder to refresh the comparison. The Node tests replay only trusted, locally authored fixtures.

```sh
node --test tests/pointer-deck.test.mjs tests/typography.test.mjs
```

Open each corresponding generated Project directory in Lens Studio before running its command.

```sh
node tools/accept.mjs "$(cat Playground/Builds/latest-deck.txt)/Project" deck "ten UI and physics queries PASS"
node tools/accept.mjs "$(cat Playground/Builds/latest-typepanel.txt)/Project" typepanel "1296 Unity labels PASS"
```

For the separate menu integration, use the private, clean SampleLab project with the three installed SDK packages. Retrieve the pinned source with `python3 -B tools/upstream.py UnityTechnologies/open-project-1 Unity-Technologies/FPSSample`. Review [the source allowlist](menu.lock.json) and the two local drivers. Run `python3 -B tools/menu-lab.py` and repeat with `--check`. Copy [the trace](Interop/MenuTrace.js) to `Inputs/MenuTrace.js` in SampleLab and set `Builds/menu-task.txt` to `build`. Run [MenuTrials](Editor/MenuTrials.cs) there with Unity Pipeline. Open the generated project in Lens Studio and collect the result.

```sh
node tools/accept.mjs "$(cat .work/SampleLab/Builds/latest-menu.txt)/Project" menu "ray, poke and frame geometry PASS"
```

Keep upstream code and generated programs private. The [published result](simulator/menu.json) contains counts, hashes and test markers. The synthetic scene and the camera view in the guide are specific to this test.

## Compare action settings

1. Run `PolySpecs.Checks.ControlMapChecks` and `PolySpecs.Checks.PlayerRouteChecks` in Playground Play Mode. Use Unity's Input System test runtime. Run `Validation/Editor/ControlMapTrials.cs` and `Validation/Editor/PlayerRouteTrials.cs` in the saved editor scene.
2. For each export open its generated Project in Lens Studio, then run the matching command below. Review the exported `methods.js`, `scene.json` and `reference.json` before refreshing the corresponding public fixture. The tests in [remap.test.mjs](../tests/remap.test.mjs) run those authored fixtures at several frame rates.

```sh
node tools/accept.mjs "$(cat Playground/Builds/latest-remap.txt)/Project" remap "labels and 4 operations PASS"
node tools/accept.mjs "$(cat Playground/Builds/latest-routes.txt)/Project" routes "120 comparisons PASS"
```

For the component comparison use the saved, private `.work/SampleLab` project with the three SDK tarballs and Unity's default **InputSystem_Actions** project-wide asset. Use Input System 6.7.0, enable its test framework and use the pinned [2D Tech Demos source](actions.lock.json) from `tools/upstream.py`. Run `python3 -B tools/action-lab.py` and `python3 -B tools/guide-lab.py --project .work/SampleLab`. Use `--check` with each command to verify exact inputs. Run the private `PolySpecs.Measurements.RebindChecks` Play Mode test, then `Validation/Editor/ActionTrials.cs`.

For the installed picker, stage the guides with `python3 -B tools/guide-lab.py` and run `Validation/Editor/PickerTrials.cs` in `.work/Unity67/SampleLab` with the same Input System settings. Run the following Simulator commands with the corresponding generated Project open.

```sh
node tools/accept.mjs "$(cat .work/SampleLab/Builds/latest-actions.txt)/Project" actions "right pinch PASS" "right pinch PASS" 41000
node tools/compare-actions.mjs --write
node tools/accept.mjs "$(cat .work/Unity67/SampleLab/Builds/latest-picker.txt)/Project" kit-picker "cancel and disable PASS"
```

The comparison reads the private Unity observations and replays the signed export's script on the desktop. It verifies ten fields at each of 17 observations and compares the parsed save record at each rate. The [report](rebinding.json) contains aggregate results and hashes. Keep the upstream scripts and their generated programs in the private project. Only the original picker, control map and notification probes supply public code fixtures.

## Repeat the control and frame tests

Open a private, clean Unity 6000.7.1f1 URP project at `.work/SampleLab` with the same SDK packages, XRI 3.7.0 and XR Hands 1.10.0. Save one scene. Use a test checkout for generated assets. Keep the original component files and generated Lens projects local.

Start from a desktop URP template with the Mobile and PC quality levels. The profile check renders a 64 × 64 camera target to initialize the selected pipeline. Keep the two nested profiler scopes enabled in `ProfileProbe.cs`. Capture the generated `scene.json`, `methods.js` and `reference.json` together in `Validation/Fixtures/profile` before running the profile acceptance check.

1. From the repository root run `python3 tools/performance-lab.py --local-only`. After Unity imports the files, run the Editor scripts `ProfileTrials.cs`, `DetailTrials.cs`, `SketchTrials.cs` and `MatrixBoardTrials.cs` in the staged AgentScripts directory. Each writes a private build path to a separate `Builds/latest-*.txt` file. The LOD trial uses `detail`. The older `levels` fixture covers scene changes.
2. For unchanged script comparisons, check out the pinned projects in [the upstream list](projects.lock.json). Use [the control list](controls.lock.json), [socket list](sockets.lock.json) and [quality list](performance.lock.json) to verify the paths. Run `python3 tools/performance-lab.py` and `python3 tools/xri-examples-lab.py`. Both accept `--check` to verify the staged bytes.
3. Run `SocketFixture.cs` once in Edit Mode to create the private key assets. Run `PolySpecs.Measurements.ControlChecks` and `PolySpecs.Measurements.SocketChecks` as Unity Play Mode tests. The two recordings supply the expected results to the exported comparisons. Run `ControlsTrials.cs`, `SocketsTrials.cs` and `TiersTrials.cs` in Edit Mode.
4. Open each generated project in Lens Studio Simulator. Run [the acceptance client](../tools/accept.mjs) with the project path, label and expected checkpoint. Use `controls` with `2714 comparisons` and `sockets` with `260 comparisons`. Allow the final PASS message and the 60-frame marker to arrive. Use `node tools/compare-controls.mjs` to run the exported code on four schedules. The comparison verifies the package and script hashes against the corresponding Simulator records.
5. To test the public example separately, run `PolySpecs.Checks.UpdraftChecks` in Playground Play Mode. The installed-package check in [ConsumerTrials](Editor/ConsumerTrials.cs) creates a fresh copy and applies the same [hand trace](Interop/UpdraftTrace.js) as the browser replay. Use the browser trace to inspect behavior. Use Unity and Lens Studio for the actual rendering checks.

### Time an Updraft flight

Use the [Updraft controller](Interop/UpdraftTrace.js) with the public Arcade scene to exercise hover, cancelled drags, two hands, ray and poke input, a midair reset and three deliveries.

1. In Playground, open one saved scene in Edit Mode. Copy [UpdraftTrace.js](Interop/UpdraftTrace.js) into `Playground/AgentScripts/`. Run [IntervalTrials.cs](Editor/IntervalTrials.cs) with Unity's editor script runner. The export enables frame interval logging and restores the original scene.
2. Open the generated project in Lens Studio with the SPECS Simulator selected. From the repository root, run the acceptance client with the Simulator running in a single Studio instance.

```sh
node tools/accept.mjs "$(cat Playground/Builds/latest-intervals.txt)/Project" \
  intervals "3 deliveries PASS" "3 deliveries PASS" 120000
node --test tests/frame-times.test.mjs
```

[The result](simulator/intervals.json) contains every complete block received before the delivery checkpoint. The first update starts the clock. No intervals are trimmed. Check both `meetsRate` and `meetsP95` against the [30 fps target](../Manual/Performance.md#record-a-gameplay-window). Finishing the route only confirms the interaction sequence. Use a longer steady-state recording for sustained performance.

### Compare frame pacing

Compare a game with a camera and one cube, then the same scene with two tracked hands. Run [CadenceTrials.cs](Editor/CadenceTrials.cs) with [CadenceTrace.js](Interop/CadenceTrace.js) in Playground's `AgentScripts` folder. The folder in `Builds/latest-cadence.txt` contains `cube` and `hands`. Use the Updraft export above for the middle run.

Open one project at a time in the SPECS Simulator. Save each log through `Control | 385 updates recorded` or the Updraft delivery marker. Use every complete timing block before the marker. The [recordings](Fixtures/flight/controls.json) keep the startup intervals. Compare 180 intervals after the first 60 in each run to fit the shorter flight.

```sh
node Playground/Packages/com.polyspecs.bridge/Tools~/frame-times.mjs run.log \
  --simulator --skip 60 --count 180 --target 30 --require
```

| Run | Scene | fps | Frame p95 (ms) | Bridge p95 (ms) | Over budget |
| --- | --- | --- | --- | --- | --- |
| 1 | Cube | 29.994 | 35.08 | 0.15 | 75 |
| 2 | With hands | 30.003 | 34.84 | 0.16 | 82 |
| 3 | Updraft | 29.984 | 34.52 | 2.12 | 84 |
| 4 | With hands | 30.028 | 34.89 | 0.17 | 80 |
| 5 | Cube | 29.976 | 34.91 | 0.17 | 91 |

The runs clustered near 30 fps. Each exceeded the frame budget more than 5% of the time, including the cube alone. This comparison measures Simulator update pacing on one Mac. It cannot identify the cause of a missed frame or establish the device frame rate.

## Repeat the terrain and focus checks

Use the same private SampleLab as the control tests. Keep the external projects and their compiled methods out of public fixtures.

1. Stage the pinned sources with `python3 -B tools/terrain-lab.py` and `python3 -B tools/xri-examples-lab.py`. Repeat with `--check` for a read-only comparison. See [Summit](summit.lock.json) and [Focus](focus.lock.json) for the selected files.
2. After import, run the `PolySpecs.Measurements.FocusChecks` Play Mode test. Its 25 rows contain both hand inputs and 28 readings. Run `FocusTrials.cs`, `HighlandTrials.cs`, `GraniteTrials.cs`, `RidgeTrials.cs` and `SummitTrials.cs` in Edit Mode through the Unity Pipeline. Require a signed, accepted build for each.
3. Open the generated projects one at a time in Lens Studio. With the matching preview open, run the following command from the repository root. Replace `focus` with each lower-case name. Verify the PASS line and the 60-frame checkpoint. Keep Controls and Sockets recordings in the same project before regenerating all three comparison reports.

```sh
name=focus
node tools/accept.mjs "$(cat ".work/SampleLab/Builds/latest-$name.txt")/Project" "$name" "PASS" "PASS" 80000
node tools/compare-controls.mjs --write
```

4. Run `python3 -B tools/guide-lab.py --project .work/SampleLab` to extract the guide, then run [ChannelTrials](Editor/ChannelTrials.cs). The [probe](Runtime/GuideChannelProbe.cs) checks a stroke, a second stroke and component destruction. Run the same Simulator command with `name=channel`.
5. Run `PolySpecs.Checks.BreakwaterChecks` in Playground Play Mode. Run [ConsumerTrials](Editor/ConsumerTrials.cs) in a project with the three installed tarballs. For the generated `kit-breakwater` project pass `"three crossings PASS"` as the required and final marker to `tools/accept.mjs`. The [trace](Interop/BreakwaterTrace.js) changes hand input and inspects geometry. It never writes the score.
