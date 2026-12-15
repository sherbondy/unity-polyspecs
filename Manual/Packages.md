# Third-party packages

Start with your existing Unity project. Keep the package source, assembly definitions and managed DLLs intact. You do not need to register a package or supply a library-specific adapter. PolySpecs compiles reachable player code and supplies the Unity and .NET operations that code calls. You can inspect the result before sending a Lens to SPECS.

## Try a dependency

1. Install the dependency in Unity as usual. Confirm that it works in the active player build, outside any `UNITY_EDITOR` condition.
2. Choose a scene with one observable action. For a tween, record the final position and completion event. For an IK solver, include elbows, knees and the target pose.
3. In **Tools / PolySpecs / Build and Preview**, select **Standalone game**. Set any required [web origins](Requests.md). Check the [player profile](Build.md#choose-a-player-profile) if the package branches on the runtime platform.
4. Run **Analyze**. Review the named member, component and shader diagnostics. Then choose **Build SPK**. Open the export in Lens Studio, select the SPECS Simulator and repeat the action.
5. Compare input, timing, rendered output and the result of the action. Check the same flow on glasses before shipping. Use [Play to Lens](Player.md) to isolate differences between Unity gameplay and standalone execution.

## What ran in the Simulator

Five test clients use the installed implementations directly. The same C# entry point runs in Unity Play Mode and the signed Lens. Each row describes the measured path. No result certifies an entire library.

| Dependency | Exercise | Results |
| --- | --- | --- |
| UniTask | Frame and timed waits, cancellation, WhenAll, WhenAny, a successful HTTPS request and a typed 404 exception | [Async trace](https://polyspecs.dev/reports/pkg-async.json) |
| DOTween | Managed DLL, sequence callbacks, easing, paused updates, manual stepping, Update and LateUpdate | [Timeline trace](https://polyspecs.dev/reports/pkg-timeline.json) |
| Final IK | FABRIK and CCD, target trajectories, rotations and reach errors | [Reach trace](https://polyspecs.dev/reports/pkg-reach.json) |
| Damage Numbers Pro | 3D and canvas number prefabs, motion, opacity, lifecycle and reuse | [Numbers trace](https://polyspecs.dev/reports/pkg-numbers.json) |
| TextMesh Pro | Preferred bounds, line counts, per-character vertex animation and two 256 × 64 text images | [Letter trace](https://polyspecs.dev/reports/pkg-letter.json) |

The [chat](https://polyspecs.dev/reports/controls-chat.json) and [dropdown](https://polyspecs.dev/reports/controls-menu.json) replays also exercise original text controls. The replay counts calls into the installed control methods, including item creation, selection, dismissal, text mesh generation and submit callbacks. Chat uses synthetic keyboard edits. Try the floating keyboard on SPECS to assess selection, input method and focus.

## Compare the scenes

The [original scene survey](https://polyspecs.dev/reports/package-survey.json) covers 48 Final IK demos, five Damage Numbers Pro demos and 31 TextMesh Pro examples. The comparison opens original scene files, checks that they stay unchanged and excludes audio from the standalone export. It adds an observer outside the game code.

**Motion** compares active objects at frames 1, 15, 30, 45 and 60. Each world position must be within 1 mm, rotation within 0.25° and scale within 0.001 of Unity. Unmatched objects count as differences. The comparison uses hierarchy paths with an occurrence number for duplicate names.

**Meshes** also checks every submitted world and canvas mesh in the TextMesh Pro set. It compares positions rounded to 1/1,024 local unit, UVs to 1/65,536, packed colors and triangle indices in order. A different path on a generated child can prevent a match even when its text looks similar. Differences remain visible in the results.

**Limits** include the fixed 60-frame window, one seed, no device input and no full-scene pixel comparison. A matching motion trace can coexist with a different material, screen layout or sound. Missing dependencies and unsupported rendering operations remain in the denominator. Inspect each [build diagnostic](https://polyspecs.dev/diagnostics/) before choosing a project.

## Inspect a build

Open `report.json` in your export directory. These fields answer different questions.

| Field | What to check |
| --- | --- |
| `playerTarget` | The Unity target that supplied player assemblies and preprocessor defines. |
| `managedMethods` | Method bodies included from each assembly. Check that the dependency you expect appears here. |
| `callSites` | Signatures found in the code reachable from your scene, including overloads. |
| `apiReferences` | Public declarations used by the translated build. Generic instances are grouped under the declaration. |
| `issues` | Member and scene diagnostics. Look for the first unsupported call before changing the scene. |

An assembly may contain code your game never calls. A method may also be reachable without executing during a test. The [API inventory](https://polyspecs.dev/reports/api-surface.json) separates these counts. For an unknown dependency, inspect the [Unity bindings](https://polyspecs.dev/bindings/) and test its actual entry points. Keep build logs private if they include customer paths or implementation details.

### Trace a script error

A managed exception can end a callback while the rest of the scene continues. A failed coroutine stops. A moving scene alone cannot confirm that a save, quest or input handler finished. In the Lens Studio Logger, look for the first exception and method. Reproduce that call with the same player target and serialized references. Check for fields assigned inside an Editor-only branch. Unhandled exceptions fail Simulator validation even if later checkpoints complete.

## Check dependency coverage

The inventory reads public methods and fields in the installed player assemblies. It matches signatures, including overloads, against public Unity and .NET declarations used by each library. The client and scene columns report signature overlap across each whole test group, including calls made by other libraries. The columns can overlap. **In neither** is the number of dependencies outside both test groups. A reference in either group still needs runtime verification. Differences in player target and library version can change the counts.

Read the [inventory](https://polyspecs.dev/reports/api-surface.json) alongside the [API usage survey](Usage.md). The latter measures names found in public source projects and groups overloads together.

## Plan for platform differences

- **Managed code.** Closed generics, virtual dispatch and startup callbacks work for tested paths. Runtime assembly loading, emitting IL and general multithreaded execution are outside the player. Test reflection with the exact type names and overloads used at runtime.
- **Async.** The UniTask tests exercise that library’s own builders and player loop. Standalone builds do not yet support standard `Task`, `ValueTask` or `async void` method builders. Check conversions to and from .NET tasks before export.
- **Rendering.** The Lens supplies a different shader and rendering environment. [URP effects](RendererFeatures.md) and [Humanoid motion](Humanoid.md) have their own comparisons. Legacy post-processing that uses compute dispatch and stereo camera buffers can block export.
- **Native plugins.** A managed DLL can still call native functions. Unity player binaries, Burst output and arbitrary native plugins cannot be loaded by the standalone runtime. The optional native modules are built specifically for Lens Studio and SPECS.
- **Distribution.** Keep your installed libraries and their assets in your project. The [test clients](https://github.com/sherbondy/unity-polyspecs/tree/main/Validation/Packages) contain no redistributable copies of those packages.

If a package fails, report the version, exact operation, Unity and Simulator outcomes, and a small reproduction you can share. Include the diagnostic and failing signature. That helps identify the shared engine, compiler or platform behavior to fix.
