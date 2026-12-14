# Inspect API usage

Find the Unity methods and accessors a project uses before trying a standalone build. Explore the public samples or open a local report. The list helps choose the next scene or API to test.

## Explore member names

1. Choose a project or open your own report. Try **Unity-Spatial-Samples-ForProjectSwan** for the [PICO mesh example](Objects.md#check-a-real-script).
2. Select a namespace and search for a type or member. For example, search for `Transform.position` to find both accessors.
3. Choose **Listed** to open the PolySpecs binding. **Unity docs** opens Unity’s member page. **Unity type** opens the owning type when a member has no separate page.
4. For an unlisted call, run **Analyze** on the actual scene. A script can contain calls that never run in this build.

Select **Usage** in a namespace such as [UnityEngine.UI](https://polyspecs.dev/bindings/unityengine-ui/) to return here with that namespace selected.

The public [survey](https://polyspecs.dev/reports/usage.json) contains 4,222 C# files in 41 pinned sources. Roslyn resolved 3,536 distinct Unity member names. In this survey environment, 1,808 files had compiler errors. Missing project-specific packages, symbols and generated code can all reduce the count of resolved operations.

| Term | Meaning |
| --- | --- |
| Sources | Pinned repositories with at least one occurrence. A local scan has a single source. |
| Script files | Selected C# files, including files where only some calls resolved. |
| With errors | Files with at least one compiler error in the survey environment. Test the real assembly in Unity before diagnosing a project. |
| Sites | Static uses, including property reads and writes. A call in a loop counts once. |
| Listed | The declaring type and method name appear in the [standalone binding list](https://polyspecs.dev/bindings/). Overloads are grouped. Test arguments, return values, callbacks and performance separately. |
| Unlisted | No exact name match. An editor-only path, translation rule, alias or unused script can make the result irrelevant to the game. Check **Analyze** in the real scene. |

The public report matches **2,765 of 3,536** distinct names and **54,909 of 57,125** recorded uses. A name can cover several overloads with different behavior. Check the [feature limits](Compatibility.md) and test the call with real inputs.

## Scan a local project

Download the [API usage inspector](https://polyspecs.dev/downloads/polyspecs-usage.zip) and extract it. You need Python 3.10+, the .NET 10 SDK and Unity 6000.2.6f2. To supply package references, open [PolySpecs Arcade](Arcade.md) in Unity once and let it compile. Your own project can stay closed.

From the extracted **PolySpecsUsage** directory, set the two paths below. Pass the game’s Assets folder and the compiled reference project’s Library/ScriptAssemblies folder.

```bash
python3 -B tools/usage.py --assets "/path/to/My Project/Assets" \
  --assemblies "/path/to/PolySpecsArcade/Library/ScriptAssemblies" \
  --save my-project.json
python3 -B tools/usage.py --read my-project.json --match Touch --limit 20
```

Choose **Open a local report** in the explorer and select `my-project.json`. The browser processes the file locally. Use **Restore public report** to return to the sample data.

- The collector reads C# text and trusted Unity reference metadata. It never opens or executes the scanned project. You can supply `--unity` with the path of a trusted Editor's `Unity.app/Contents` folder.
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

Each public source must match its pinned revision. The collector checks the Git blob of each selected script before reading operations. It skips symbolic links, generated sources, common third-party and editor folders, tests, files above one MiB and LFS placeholders. It groups sources by project root and uses Unity 6.2 and input defines. It does not reproduce every assembly definition, platform symbol or build-time code generator.

The survey counts resolved invocations, events, property accessors, constructors, operators and method references in executable C# bodies and initializers. It omits direct field accesses, asset dependencies, reflection strings, shaders, network services and runtime call frequency. The [scene inventory](https://polyspecs.dev/validation/) and [actual project trials](Projects.md) answer different questions.

## Turn a result into a test

1. Identify a script attached to an active object or a loaded prefab. Record the input and outcome in Unity first.
2. Analyze the entry scene. Check the exact method and overload in the report. Follow the first blocking diagnostic.
3. Exercise the same action in the standalone Simulator. Compare both the visible state and the value consumed by the next script. Include a cancellation or restart.
4. Repeat on glasses before claiming device compatibility. Match the build identifier and settings, then record frame time, input latency and any visual difference.

For example, a two-finger drag can use `Touch.activeTouches` correctly while still losing the second contact on release. [Step through a real Unity capture](Touch.md#replay-a-touch) to see why storing an array index fails.
