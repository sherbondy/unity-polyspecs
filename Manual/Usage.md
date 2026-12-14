# Inspect API usage

Find the Unity methods and accessors a project uses before trying a standalone build. Explore the public samples or open a local report. The list helps choose the next scene or API to test.

## Explore member names

Choose **Unity-Spatial-Samples-ForProjectSwan**, then select **Listed**. All 73 resolved names now have entries. Select a name to inspect the reference, or read about the [mesh generator test](Objects.md#check-a-real-script) for an example of a call verified in the Simulator. You can also search for `Touchscreen`, `Transform` or `XRGrabInteractable` across the full set. Open a result to see the source repositories. Follow **Listed** to inspect the binding group.

To isolate one package, select a **Namespace**. Search for `Transform.position` to see the getter and setter together. **Listed** opens the exact PolySpecs member. **Unity docs** opens the published member reference. **Unity type** points to the owning class or struct when there is no separate member link. Older packages show their version in the link. A Unity reference can also appear on an unlisted result. Open a namespace such as [UnityEngine.UI](/bindings/unityengine-ui/) and choose **Usage** to return here with the namespace already selected.

**Member names** and **Listed names** follow the source and namespace selectors. The text and binding filters narrow the rows below. Static use counts are report-wide, so the explorer hides that summary when you choose just one source from a multi-project report.

The public [survey](/reports/usage.json) contains 4,222 C# files in 41 pinned sources. Roslyn resolved 3,536 distinct Unity member names. In this survey environment, 1,808 files had compiler errors. Missing project-specific packages, symbols and generated code can all reduce the count of resolved operations.

| Term | Meaning |
| --- | --- |
| Sources | Pinned repositories with at least one occurrence. A local scan has a single source. |
| Script files | Selected C# files, including files where only some calls resolved. |
| With errors | Files with at least one compiler error in the survey environment. Test the real assembly in Unity before diagnosing a project. |
| Sites | Static uses, including property reads and writes. A call in a loop counts once. |
| Listed | The declaring type and method name appear in the [standalone binding list](/bindings/). Overloads are grouped. Test arguments, return values, callbacks and performance separately. |
| Unlisted | No exact name match. An editor-only path, translation rule, alias or unused script can make the result irrelevant to the game. Check **Analyze** in the real scene. |

In the 0.25.0 inventory, **2,706 of 3,536** distinct names have a standalone entry. Those names account for **54,763 of 57,125** recorded uses. Select [Camera](/bindings/unityengine/#type-camera) for the new projection and rendering groups. Of 68 camera names in the survey, 65 have entries. [Three camera calls](Cameras.md#remaining-camera-gaps) require other approaches.

Choose [UnityEngine.AI](/usage/?namespace=UnityEngine.AI#explore-member-names). All 83 surveyed names in this namespace have entries. Compare the [navigation experiments](Navigation.md#check-the-results) with the [known limits](Navigation.md#limits-and-diagnostics) before deciding which scenes to try.

In [TerrainData](/bindings/unityengine/#type-terraindata), open **Height queries and edits** to compare the read and write APIs. The Unity links open the corresponding scripting reference. Check [the grid limits](Terrain.md#choose-a-tile-size) before porting a large heightmap. For selection state, follow [XRI focus](Controls.md#keep-focus-after-release) from the group to the interactable.

Use [QualitySettings](/bindings/unityengine/#type-qualitysettings) to compare script-visible settings with [measured rendering effects](Performance.md#pick-a-quality-tier). See [XRI interactables](/bindings/unityengine-xr-interaction-toolkit-interactables/) and [interactors](/bindings/unityengine-xr-interaction-toolkit-interactors/) for the two sides of a custom control. The [hands-on example](Controls.md#fly-updraft) tests how those callbacks work together.

## Scan a local project

Use the [source checkout](https://github.com/sherbondy/unity-polyspecs), Python 3.10 or later, .NET 10 SDK and the same Unity version as the [installation guide](Install.md). Open **Playground** once in Unity and let it compile. This supplies the Input System, UI and XR reference assemblies. Your project can stay closed.

From the root of the checkout, replace the last path on the first line with the project’s Assets folder.

```bash
python3 -B tools/usage.py --assets "/path/to/My Project/Assets" \
  --save .work/my-project.json
python3 -B tools/usage.py --read .work/my-project.json --match Touch --limit 20
```

Choose **Open a local report** in the explorer and select the JSON file. The viewer processes the report locally. It does not upload source files or reports. Use **Restore public report** or reload the page to return to the shared data.

- The collector reads C# text and trusted Unity reference metadata. It never opens or executes the scanned project. You can supply `--unity` with the path of a trusted Editor's `Unity.app/Contents` folder.
- The JSON contains aggregate counts, member names, a digest of the selection and reference versions. Local reports label the input `local`. They omit your project path, source lines, custom type names and call arguments.
- To inspect a saved report, `--read` only needs Python and the repository. It compares the names with the bindings from **your checkout**. The website uses its published bindings.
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

After [preparing the sparse checkouts](../Validation/README.md), run a focused survey or repeat it for every pin.

```bash
python3 -B tools/usage.py \
  --samples Pico-Developer/Unity-Spatial-Samples-ForProjectSwan \
  --save .work/pico.json
python3 -B tools/usage.py --save .work/public.json
```

Each public source must match its pinned revision. The collector checks the Git blob of each selected script before reading operations. It skips symbolic links, generated sources, common third-party and editor folders, tests, files above one MiB and LFS placeholders. It groups sources by project root and uses Unity 6.2 and input defines. It does not reproduce every assembly definition, platform symbol or build-time code generator.

The survey counts resolved invocations, events, property accessors, constructors, operators and method references in executable C# bodies and initializers. It omits direct field accesses, asset dependencies, reflection strings, shaders, network services and runtime call frequency. The [scene inventory](/validation/) and [actual project trials](Projects.md) answer different questions.

## Turn a result into a test

1. Identify a script attached to an active object or a loaded prefab. Record the input and outcome in Unity first.
2. Analyze the entry scene. Check the exact method and overload in the report. Follow the first blocking diagnostic.
3. Exercise the same action in the standalone Simulator. Compare both the visible state and the value consumed by the next script. Include a cancellation or restart.
4. Repeat on glasses before claiming device compatibility. Match the build identifier and settings, then record frame time, input latency and any visual difference.

For example, a two-finger drag can use `Touch.activeTouches` correctly while still losing the second contact on release. [Step through a real Unity capture](Touch.md#replay-a-touch) to see why storing an array index fails.
