# Inspect API usage

Use the public survey or [scan a project](#scan-a-local-project) to find API calls before export. After building, [record a Lens run](#record-calls-in-a-running-lens) to see which overloads and library methods executed.

For methods outside this survey, [search the engine inventory](https://polyspecs.dev/engine/). It covers built-in Unity 6.7 player modules and keeps each overload separate. For a package such as XRI, use the [binding directory](https://polyspecs.dev/bindings/) and its project tests.

## Explore member names

1. Choose a project or open your own report. Try **Unity-Spatial-Samples-ForProjectSwan** for the [PICO mesh example](Objects.md#check-a-real-script).
2. Select a namespace and search for a type or member. For example, search for `Transform.position` to find both accessors.
3. Use **Signed replay** to see which calls ran. **Binding reached** counts calls into the bridge. **C# body entered** counts compiled method bodies that began executing. **No observation** includes every name without either result. When you load a local report, **Outside survey** isolates names the public survey did not include.
4. Choose **Listed** to open the PolySpecs binding. **Unity docs** opens Unity’s member page. **Unity type** opens the owning type. **Unity source** takes you to the declaration in Unity’s C# reference when the scripting index omits it.
5. For an unlisted call, run **Analyze** on the actual scene. A script can contain calls that never run in this build.

Select **Usage** in a namespace such as [UnityEngine.UI](https://polyspecs.dev/bindings/unityengine-ui/) to return here with that namespace selected.

The public [survey](../Validation/usage.json) contains 4,222 C# files in 41 pinned sources. Roslyn resolved 3,536 distinct Unity member names. In this survey environment, 1,808 files had compiler errors. Missing project-specific packages, symbols and generated code can all reduce the count of resolved operations.

| Term | Meaning |
| --- | --- |
| Sources | Pinned repositories with at least one occurrence. A local scan has a single source. |
| Script files | Selected C# files, including files where only some calls resolved. |
| With errors | Files with at least one compiler error in the survey environment. Test the real assembly in Unity before diagnosing a project. |
| Sites | Static uses, including property reads and writes. A call in a loop counts once. |
| Listed | The declaring type and method name appear in the [standalone binding list](https://polyspecs.dev/bindings/). Overloads are grouped. Test arguments, return values, callbacks and performance separately. |
| Unlisted | No exact name match. An editor-only path, translation rule, alias or unused script can make the result irrelevant to the game. Check **Analyze** in the real scene. |

The bindings list matches **3,385 of 3,536** distinct names and **56,371 of 57,125** recorded uses. A name can cover several overloads with different behavior. An unlisted method can also run as compiled C# from a package. For example, the [Focus test](Packages.md#what-ran-in-the-simulator) compiles `TMPro.TMP_Text.set_text(System.String)`. Check the local build report for the overload your project uses. Check the [feature limits](Compatibility.md) and test the call with real inputs.

## Signed calls by area

Each of the 3,536 surveyed member names appears in one row. **Observed** means at least one signed replay in the [Unity 6.7 inventory](../Validation/bindings67.json) reached a binding or entered a compiled C# body. This is cumulative across SDK releases. Each replay identifies the signed package it exercised. Only Unity 6.7 recordings count. The result of the call, other overloads and hardware support require separate checks.

Choose a group to review the 403 names without a recorded call.

- [54 compiled only](https://polyspecs.dev/usage/?replay=idle#explore-member-names). A signed program includes the name. Try the input or game state that would reach it.
- [282 with no build](https://polyspecs.dev/usage/?replay=absent#explore-member-names). The player has a public declaration. Run **Analyze** on a scene that uses it.
- [67 with no matching public declaration](https://polyspecs.dev/usage/?replay=unmatched#explore-member-names). Check the declaring type, package version and access level. A protected override or implicit value type constructor can appear in the source survey.

Each example below appears in the most source projects in its row, with static uses breaking ties. Missing evidence alone does not establish an incompatibility.

| Area | Observed | Share | Example without a recorded call |
| --- | ---: | ---: | --- |
| UI Toolkit | 345 / 400 | 86.3% | [UIElements.Button.set_text](https://polyspecs.dev/usage/?replay=none&member=UIElements.Button.set_text#explore-member-names) |
| Input System | 305 / 320 | 95.3% | [InputSystem.InputControl.ToString](https://polyspecs.dev/usage/?replay=none&member=InputSystem.InputControl.ToString#explore-member-names) |
| XR | 176 / 202 | 87.1% | [XR.Interaction.Toolkit.Inputs.Simulation.SimulatedHandExpressionManager.get_simulatedHandExpressions](https://polyspecs.dev/usage/?replay=none&member=XR.Interaction.Toolkit.Inputs.Simulation.SimulatedHandExpressionManager.get_simulatedHandExpressions#explore-member-names) |
| Unity Mathematics | 176 / 176 | 100.0% | All observed |
| Collections and jobs | 208 / 212 | 98.1% | [Unity.Jobs.JobHandle..ctor](https://polyspecs.dev/usage/?replay=none&member=Unity.Jobs.JobHandle..ctor#explore-member-names) |
| Rendering | 98 / 152 | 64.5% | [Rendering.CoreUtils.CreateEngineMaterial](https://polyspecs.dev/usage/?replay=none&member=Rendering.CoreUtils.CreateEngineMaterial#explore-member-names) |
| uGUI and events | 131 / 138 | 94.9% | [Events.UnityAction.Invoke](https://polyspecs.dev/usage/?replay=none&member=Events.UnityAction%603.Invoke#explore-member-names) |
| Navigation | 78 / 83 | 94.0% | [AI.NavMeshBuildSource..ctor](https://polyspecs.dev/usage/?replay=none&member=AI.NavMeshBuildSource..ctor#explore-member-names) |
| Playables and Timeline | 61 / 66 | 92.4% | [Timeline.TrackAsset.GatherProperties](https://polyspecs.dev/usage/?replay=none&member=Timeline.TrackAsset.GatherProperties#explore-member-names) |
| TextMesh Pro | 38 / 40 | 95.0% | [TMPro.TMP_Text.ForceMeshUpdate](https://polyspecs.dev/usage/?replay=none&member=TMPro.TMP_Text.ForceMeshUpdate#explore-member-names) |
| Core and other APIs | 1,517 / 1,747 | 86.8% | [Application.Quit](https://polyspecs.dev/usage/?replay=none&member=Application.Quit#explore-member-names) |

## Follow a compiled call

Try [TMP text assignment](https://polyspecs.dev/usage/?replay=managed&member=TMPro.TMP_Text.set_text#explore-member-names). A call can be unlisted and still run as compiled C#. **C# body 1 / 1** means one distinct overload was emitted and entered in the test set. It says nothing about how often it ran. A name can use both paths across projects.

For a local scan, the same counts describe the public replays. To verify your own build, [record a frame](#record-calls-in-a-running-lens). To query the public data offline, run

```sh
python3 tools/usage.py --read Validation/usage.json --evidence --presence all --match TMP_Text
```

## Read runtime evidence

Open a namespace such as [UnityEngine.Networking](https://polyspecs.dev/bindings/unityengine-networking/?evidence=1) and turn on **Runtime evidence**. Expand a type and search for the operation you need. A name can represent several overloads. Property reads and writes have separate counts.

| Count | Question it answers |
| --- | --- |
| Public | How many public method declarations did the reference player expose for that name on the declaring type? |
| Compiled | How many appeared in accepted test programs, including code that may never run? |
| Observed | How many appeared at executed call sites or in method bodies entered by the instrumented programs? |

The type summary includes all its public method declarations, even those reached through managed code or missing from the binding list. It excludes fields, inherited declarations and members that Unity marks obsolete with a compile error. Deprecated members that still compile can appear. **No matching public declaration** means the installed player profile did not supply an exact match. An alias or an inherited member can still work. Check the owning type, the selected player target and the build report.

Choose a **Test set** to see which methods ran under that Unity version. The default [Unity 6.7 LTS inventory](../Validation/bindings67.json) includes 554 focused engine tests and 194 [package replays](Packages.md#check-dependency-coverage). The [Unity 6.2 set](../Validation/api-surface.json) has a different mix of tests. A change in the counts alone cannot establish a regression or a fix.

For example, open [UnityWebRequest](https://polyspecs.dev/bindings/unityengine-networking/?evidence=1#type-networking-unitywebrequest), find **method** and check the read and write counts. A call with an invalid argument can reach a method, throw the expected exception and tell you nothing about a valid upload. Compare [observed HTTP outcomes](Requests.md#read-the-coverage-report) and verify the actual operation.

### Compare an export with the public replays

1. Open [Unity engine API coverage](https://polyspecs.dev/engine/). Choose **Open report** and select `report.json` from your Unity 6.7 export. The browser reads the file locally.
2. Select **Needs a test**. For example, a replay may reach a bound overload while your build uses a compiled C# body. The replay shows evidence for that binding. Your C# path still needs its own test.
3. Select **Check report** for overloads marked `seen`, `blocked` or `unavailable`. Read the build issues to distinguish an unresolved call from one handled elsewhere. **Remove** restores the public view.

Only exact signatures from the public method inventory appear here. Fields, package code and methods outside the inventory stay out of these totals. A matching path tells you which public replay to inspect. Use a recording to see which calls your own game made.

## Record calls in a running Lens

Use this check when a game builds but a feature appears inactive. For example, check whether tapping **Save** enters your persistence library and reaches the `File.WriteAllBytes` overload you expect.

1. In **Tools / PolySpecs / Build and Preview**, choose **Standalone game**. Set **Log API use at frame** to a frame after the action, such as `600`. A batch export accepts `-polyApiUsageFrame 600`. This adds code and measurement overhead to that build.
2. Build the Lens. Keep its `report.json` and open its project in Lens Studio. Start a fresh Simulator run and perform the action before the selected frame.
3. Copy the whole block from `[PolySpecs] API map` through `[PolySpecs] API end` into a local text file called `preview.log`. Keep one run per file. If a row is missing, capture again from the full Lens Studio log.
4. With Node.js installed, run the decoder in the **Bridge** package’s `Tools~` directory. This example assumes an embedded package and a build in `Builds/Orbits-1`.

```sh
node Packages/com.polyspecs.bridge/Tools~/api-usage.mjs \
  Builds/Orbits-1/report.json preview.log > activity.json
```

For an installed package, open its folder from Unity’s Project window and use the full path to [api-usage.mjs](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.bridge/Tools~/api-usage.mjs). Set **Log API use at frame** back to `0` for performance tests and release builds.

| Field in activity.json | What it tells you |
| --- | --- |
| `reached` | The Lens reached at least one translated call or field instruction for this public declaration. A call that throws can appear here. |
| `untouched` | No recorded instruction for the declaration ran before the snapshot. Check the input path and try the action again. |
| `entered` | A program function for this public declaration executed. Delegate and virtual dispatch can reach a different body from the one named by a call. A native API may have no managed body. |
| `assemblies` | Emitted and entered method counts per assembly, including private code. Look for the game, the library and any optional modules it uses. |
| `libraries` | The same counts restricted to precompiled libraries. |

The snapshot records one bit per entry. Repeating an action leaves the bit set. To isolate a button press, compare two runs with the same build, one idle and one with the action. Then check the saved bytes and reload them. Reaching an API alone cannot confirm the result. The log omits names, argument values and return values. Treat the local report and expanded JSON as private project data.

### Compare a library with the test suite

The [Unity 6.7 library inventory](../Validation/unity67-library/declarations.json) measures the [installed libraries](Packages.md#check-dependency-coverage). Check `unique.observed` for the number of shared signatures exercised across clients and scenes and `unique.unseen` for the remainder.

The separate [Unity 6.2 regression inventory](../Validation/api-surface.json) groups declarations by type, assembly family and library dependency. Use the same assembly version as your game when checking a signature.

- `features` counts public declarations per type. Check `exercised` for the instrumented clients, `observedScenes` for scene runs and `observedTogether` for the union. `observedMatchedPlayers` restricts the scene count to matching standalone player comparisons.
- `families` splits methods and fields. For example, compare `observedClientMethods` with `observedCombinedMethods` to see what the original projects add.
- `platformDependencies` follows a library’s references into Unity and .NET. `outsideObserved` counts requirements with no observed call or method entry anywhere in the package comparisons.
- `requests` and `readback` isolate their own tests. Calls from unrelated scenes cannot increase those results.

These counts answer which declarations ran. To test their behavior, compare the [request results](Requests.md) or [GPU data](GPU.md) with Unity and include a failure case.

## Scan a local project

Download the [API usage inspector](https://polyspecs.dev/downloads/polyspecs-usage.zip) and extract it. You need Python 3.10+, the .NET 10 SDK and Unity 6.7 LTS (6000.7.1f1). To supply package references, open [PolySpecs Arcade](Arcade.md) in Unity once and let it compile. Your own project can stay closed.

From the extracted **PolySpecsUsage** directory, set the two paths below. Pass the game’s Assets folder and the compiled reference project’s Library/ScriptAssemblies folder.

```bash
python3 -B tools/usage.py --assets "/path/to/My Project/Assets" \
  --assemblies "/path/to/PolySpecsArcade/Library/ScriptAssemblies" \
  --save my-project.json
python3 -B tools/usage.py --read my-project.json --match Touch --limit 20
```

Choose **Open a local report** in the explorer and select `my-project.json`. The browser processes the file locally. Use **Restore public report** to return to the sample data.

- The collector reads C# text and trusted Unity reference metadata. It never opens or executes the scanned project. If your Editor is outside the default Unity Hub folder, pass its `Unity.app/Contents` path with `--unity`. Use the same Editor build that compiled the reference assemblies. The report records this version under `environment.unity`.
- The JSON contains aggregate counts, member names, a digest of the selection and reference versions. Local reports label the input `local`. They omit your project path, source lines, custom type names and call arguments.
- To inspect a saved report, `--read` only needs Python and the extracted inspector. It compares names with the included bindings. The website uses its published bindings.
- The console filters to unlisted names. Use the viewer to search all names and switch between listed and unlisted results.

## Compare namespaces at the command line

```bash
python3 -B tools/usage.py --read Validation/usage.json --group-by-namespace
python3 -B tools/usage.py --read Validation/usage.json \
  --namespace UnityEngine.UI --presence unlisted
```

Use the exact namespace, including `UnityEngine` for core types. Set `--presence listed` or `--presence all` to include matching names. Grouped totals cover the full namespace. On the same inputs, a large change in static uses can come from a single frequently used property. Always check a real scene.

## Reproduce a public result

```bash
python3 -B tools/upstream.py --help
python3 -B tools/usage.py --read Validation/usage.json --match Object
```

Run `python3 -B tools/upstream.py Pico-Developer/Unity-Spatial-Samples-ForProjectSwan` to fetch the pinned PICO sample. Omit the project name to fetch all pinned sources. Use the same reference folder as above.

```bash
python3 -B tools/usage.py \
  --samples Pico-Developer/Unity-Spatial-Samples-ForProjectSwan \
  --assemblies "/path/to/PolySpecsArcade/Library/ScriptAssemblies" \
  --save .work/pico.json
python3 -B tools/usage.py --assemblies "/path/to/PolySpecsArcade/Library/ScriptAssemblies" \
  --save .work/public.json
```

Each public source must match its pinned revision. The collector checks the Git blob of each selected script before reading operations. It skips symbolic links, generated sources, common third-party and editor folders, tests, files above one MiB and LFS placeholders. It groups sources by project root and selects Unity version symbols from the Editor and reference project, together with the Input System and legacy input symbols. It does not reproduce every assembly definition, platform symbol or build-time code generator.

The survey counts resolved invocations, events, property accessors, constructors, operators and method references in executable C# bodies and initializers. It omits direct field accesses, asset dependencies, reflection strings, shaders, network services and runtime call frequency. The [scene inventory](https://polyspecs.dev/validation/) and [actual project trials](Projects.md) answer different questions.

## Turn a result into a test

1. Identify a script attached to an active object or a loaded prefab. Record the input and outcome in Unity first.
2. Analyze the entry scene. Check the exact method and overload in the report. Follow the first blocking diagnostic.
3. Exercise the same action in the standalone Simulator. Compare both the visible state and the value consumed by the next script. Include a cancellation or restart.
4. Repeat on glasses before claiming device compatibility. Match the build identifier and settings, then record frame time, input latency and any visual difference.

For example, a two-finger drag can use `Touch.activeTouches` correctly while still losing the second contact on release. [Step through a real Unity capture](Touch.md#replay-a-touch) to see why storing an array index fails.
