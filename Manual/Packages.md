# Third-party packages

Start with your existing Unity project. Keep the package source, assembly definitions and managed DLLs intact. You do not need to register a package or supply a library-specific adapter. PolySpecs compiles reachable player code and supplies the Unity and .NET operations that code calls. You can inspect the result before sending a Lens to SPECS.

## Try a dependency

1. Install the dependency in Unity as usual. Confirm that it works in the active player build, outside any `UNITY_EDITOR` condition.
2. Choose a scene with one observable action. For a tween, record the final position and completion event. For an IK solver, include elbows, knees and the target pose.
3. In **Tools / PolySpecs / Build and Preview**, select **Standalone game**. Set any required [web origins](Requests.md). In [Scenes and code](Build.md#choose-a-player-profile), use **Script target** for compile-time platform defines and **Player profile** for branches that read `Application.platform` at runtime.
4. Run **Analyze**. Review the named member, component and shader diagnostics. Then choose **Build SPK**. Open the export in Lens Studio, select the SPECS Simulator and repeat the action.
5. Compare input, timing, rendered output and the result of the action. Check the same flow on glasses before shipping. Use [Play to Lens](Player.md) to isolate differences between Unity gameplay and standalone execution.

## Choose additional source packages

Use this setting when a script calls a Unity package whose player C# you want to compile. Third-party player assemblies are discovered automatically. For example, [SplitScreenCar](Multiplayer.md) uses the Cinemachine and Splines packages.

1. Confirm that the packages are installed in Unity. Copy the IDs from `Packages/manifest.json` or the Package Manager.
2. Open **Tools / PolySpecs / Build and Preview**. Select **Standalone game**. Enter one ID per line under **Additional source packages**.
3. Run **Analyze** on a scene that uses the package. Check PS233 for an ID that supplies no player assembly. PS210 identifies a call that still needs a binding.
4. Run the same camera movement in Unity and the Simulator. Check the lens settings, follow target and timing.

```text
com.unity.cinemachine
com.unity.splines
```

The exporter follows the reachable player methods across assemblies. It keeps generic constraints and references between those assemblies together. It leaves files in the project and Package Cache untouched. See [a two-assembly example](https://github.com/sherbondy/unity-polyspecs/tree/main/Validation/Assemblies) and the [Simulator report](../Validation/simulator/playerdata.json).

Adding source can reveal more dependencies. A compiled camera controller can still request a render pass the Lens cannot draw. The [3D project checks](Projects.md#test-a-large-3d-project) show how to separate these results from playable scenes.

### Follow a callback into a package

Keep the original assembly and register the callback through its public interface. For example, the grab transformer list in XRI accepts a C# implementation of an interface. During export the compiler includes reachable transformer implementations, follows the matching interface methods and keeps state on each instance. Compare a one-hand grab with a two-hand grab, then release one hand. The [selection check](../Validation/simulator/xr-selection.json) exercises the manager and transformer calls.

A Burst direct call can use the matching managed implementation when the player assembly supplies it. This runs translated player code. Native-only function pointers, unmapped engine calls and arbitrary plug-in binaries still need [separate support](NativePlugins.md). Review the first unsupported call in **Analyze**.

### Resolve a moved scene script

A text scene can contain a local MonoScript record left over from an older package. If **Analyze** reports **PS200**, first check that the expected packages are installed and compile in Unity.

1. Save the scene. In the Project window, select the `.unity` asset.
2. Choose **Assets / PolySpecs / Resolve Moved Scripts in a Copy**. Review each component ID and the old and new type names. Pick a new scene path under `Assets`.
3. Open the copy in Unity and run **Analyze** again. Check serialized fields, references, camera targets and gameplay in Play Mode. If code loads a scene by name, use another folder and retain the filename. Replace the original entry in the build profile only after verification.

The tool follows explicit `MovedFrom` metadata and requires one unambiguous destination. It preserves the source, the build profile, prefab links and references from other scenes. For a deleted script or an unknown GUID, restore the original asset and its `.meta` file.

Editor scripts can call `PolySpecs.Editor.SceneScriptMigration.Inspect(scenePath)` to list the candidates. `WriteCopy(scenePath, destination)` requires an unused destination and at least one verified move. Both return an array of descriptions.

### Check type discovery

If your game searches for services by attribute, compare the set of matches in Unity and on the Lens. `AppDomain.CurrentDomain.GetAssemblies()` sees linked player modules. `Assembly.GetTypes()` includes type declarations from those modules and `GetExportedTypes()` filters for visible types. A type found by name still needs its constructor and any methods you invoke to be present in the export. PS229 can flag a virtual or interface call when the compiler cannot find a reachable implementation. Check which concrete types the player creates, including closed generic types found through reflection. Dynamic assembly loading is unavailable.

For reflected properties, make the target type reachable. Supply `BindingFlags` for both visibility and instance or static scope. For overloaded indexers, supply the parameter types. Check the accessor on a derived object too. The [managed code comparison](Elements.md#read-the-comparison) exercises nonpublic properties, overrides, delegates and a Unity.Properties visitor.

The [type discovery test](../Validation/simulator/libraryapi.json) searches for two implementations, reads an attribute and checks public type visibility. It also checks date providers and animation output binding. A [second discovery test](../Validation/simulator/discovery.json) creates three implementations from the reflected type list. It covers a value type, two classes with generic bases and explicit interface calls. Test the actual constructor signature, especially for types that have no public parameterless constructor.

## Load a save with Json.NET

Install `com.unity.nuget.newtonsoft-json` in Package Manager. Put the save class and its converter in a player assembly. For a required field, test both a valid save and one with that field missing. A successful parse alone won't tell you whether the player created the right object.

```csharp
using Newtonsoft.Json;

[JsonObject(MemberSerialization.OptIn)]
public sealed class Checkpoint
{
    [JsonProperty("level", Required = Required.Always)]
    public int Level { get; private set; }

    [JsonConstructor]
    public Checkpoint([JsonProperty("level")] int level) => Level = level;

    public static Checkpoint Load(string json) =>
        JsonConvert.DeserializeObject<Checkpoint>(json);
}
```

Start with `Checkpoint.Load("{\"level\":4}")` and confirm that `Level` is 4. Then try `{}` and handle `JsonSerializationException`. Keep constructors and converters reachable when a contract selects its type at runtime. If your code uses C# `dynamic`, include the runtime binder in the player compilation. The comparison project uses `-r:Microsoft.CSharp.dll` in `Assets/csc.rsp`.

The four clients below compare the exact output of each operation in a Unity 6.7 macOS player and a signed Lens. These counts measure the tested inputs. For a custom contract, compare a round trip of your own saved data too.

| Client | What to test | Matching outputs |
| --- | --- | --- |
| [Ledger](../Validation/Runtime/LedgerTrial.cs) | Json.NET 3.2.2 package, opt-in members, converters, references, error paths and dynamic tokens | [16 of 16](../Validation/simulator/ledger.json) |
| [Quill](../Validation/Runtime/QuillTrial.cs) | Dynamic dispatch, overloaded operators, expression trees and expandable objects | [31 of 31](../Validation/simulator/quill.json) |
| [Census](../Validation/Runtime/CensusTrial.cs) | Generic metadata, reflected constructors, casts and delegates | [31 of 31](../Validation/simulator/census.json) |
| [Archive](../Validation/Runtime/ArchiveTrial.cs) | XML contracts, tables and local storage | [10 of 10](../Validation/simulator/archive.json) |

Use an explicit root type for `XmlSerializer` and keep XML resources local. For documents set `XmlResolver` to `null`. Open game files under `Application.persistentDataPath`. A type lookup can succeed even when the selected constructor needs an unavailable operating system handle.

## What ran in the Simulator

The same C# tests use installed libraries in Unity Play Mode and a signed standalone Lens. Choose a library to see the client source and recorded results. **Entered / built** counts methods in that library that ran at least once and the total included in that build. **Checks** count assertions and **values** count recorded observations. The size link opens the Simulator report.

| Package | Example to start with | What to compare |
| --- | --- | --- |
| UniTask | [Widgets](../Validation/unity67-library/simulator/pkg-widgets.json) | Create controls at runtime and await UI events. Check both delivery and cancellation. |
| DOTween | [Timeline](../Validation/unity67-library/simulator/pkg-timeline.json) and [Flight](../Validation/unity67-library/simulator/pkg-flight.json) | Pause and restart a sequence. Follow moving, rotating and shaking UI Toolkit elements. |
| Final IK | [Detail](../Validation/unity67-library/simulator/pkg-detail.json) | Move the camera and target. Check VRIK poses as visibility and distance change. |
| Damage Numbers Pro | [Numbers](../Validation/unity67-library/simulator/pkg-numbers.json) | Spawn both world and canvas prefabs. Compare motion, opacity, lifetime and reuse. |
| TextMesh Pro | [Focus](../Validation/unity67-library/simulator/pkg-focus.json) and [Atlas](Text.md#inspect-the-font-pages) | Edit text, switch labels and follow a character across material slots. |

For a TextMesh Pro field, [choose between the system keyboard and an XR keypad](Text.md#choose-who-edits-a-textmesh-pro-field). The [chat](../Validation/simulator/controls-chat.json) and [dropdown](../Validation/simulator/controls-menu.json) replays also exercise original text controls. The replay counts calls into the installed control methods, including item creation, selection, dismissal, text mesh generation and submit callbacks. Chat uses synthetic keyboard edits. Try the floating keyboard on SPECS to assess selection, input method and focus.

### Verify the library inputs

The [source report](../Validation/unity67-library/imports.json) checks the files installed in the Unity 6.7 projects against their publisher archives, Unity’s uGUI package and a pinned Git revision. The comparison covers the original code, scenes and prefabs. It also records when Unity rewrites serialized assets and materials during import.

| Dependency | Inputs used by the tests |
| --- | --- |
| UniTask 2.5.11 | 357 files including 156 C# scripts from the [pinned revision](https://github.com/Cysharp/UniTask/tree/2e993ff18f28c931602a07292df0b0804eebef99/src/UniTask/Assets/Plugins/UniTask). |
| DOTween 1.3.045 | Nine module scripts and both installed DLLs match. The package removes its three Editor upgrade files after installation. |
| Final IK 2.5 | 254 scripts, 65 scenes and five prefabs match. The main comparison covers 48 scenes. |
| Damage Numbers Pro 4.55 | 41 scripts, six scenes and 62 prefabs match. The HDRP example runs in a separate project. |
| TextMesh Pro | 120 scripts in uGUI 2.7.0 plus 34 example scripts, 31 scenes and three prefabs match. |

Check the project’s render pipeline after importing a package. Source identity, script behavior and visual fidelity each need a separate check. See the [reproduction steps](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#verify-original-library-files).

## Compare the scenes

The [original scene survey](../Validation/unity67-library/results.json) covers 48 Final IK demos, five Damage Numbers Pro demos and 31 TextMesh Pro examples. The survey retains each signed recording and its package hash until a new capture replaces it. A new SDK version can change the outcome. The comparison opens original scene files, checks that they stay unchanged and excludes audio from the standalone export. An external observer records the run. Switch between a Unity macOS player using Metal and the Unity Editor in Play Mode. Each reference uses its own signed Lens build. For the player runs, [prepare the complete game](Build.md#reuse-a-desktop-player-across-exports) so Unity processes the same scenes and font atlases as the reference player.

Choose the standalone player for shipped behavior, including player-only code and rendering callbacks. Play Mode can run Editor branches and use different font atlas state. A dynamic font can put letters on several pages. Compare the glyph UVs and each material’s mesh when diagnosing a mismatch. **No reference** means Unity could not build the original player scene. **Build blocked** means the Lens exporter found an error. Both outcomes count toward the survey total.

If **Analyze** reports [PS200](https://polyspecs.dev/diagnostics/#PS200), select the reported object and look for **Missing (Mono Script)** in the Inspector. In the Final IK 2.5 **Carry Box** scene, `Dummy` refers to a script absent from the archive we tested. For a text scene, match the missing component’s `m_Script` GUID to the `.meta` file for the original script. Restore the dependency with its metadata, then check the behavior in Unity before exporting. Deleting the component can remove gameplay.

The **Editor** recordings use batch mode. Unity suspends coroutines at [WaitForEndOfFrame](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/WaitForEndOfFrame.html) in that mode. For **Benchmark (Floating Text)**, watch the height of each label. Compare with the standalone player to see the coroutine advance after rendering. Both results count in their respective totals.

To see how font state changes the result, compare **07 - Superscript & Subscript Example** and **20 - Input Field with Scrollbar**. The Play Mode recordings include secondary font pages. Their player recordings use just the first page. Inspect [the material slots](Text.md#inspect-the-font-pages) before attributing an extra mesh to duplicated text.

**Motion** compares active objects at frames 1, 15, 30, 45 and 60. Each world position must be within 1 mm, rotation within 0.25° and scale within 0.001 of Unity. Unmatched objects count as differences. The comparison uses hierarchy paths with an occurrence number for duplicate names.

**Meshes** also checks every submitted world and canvas mesh in the TextMesh Pro set. It compares positions rounded to 1/1,024 local unit, UVs to 1/65,536, packed colors and triangle indices in order. A different path on a generated child can prevent a match even when its text looks similar. Differences remain visible in the results.

In [12a - Text Interactions](https://polyspecs.dev/packages/#player-sample-tmp12a), the sample ends with a smiling face (U+1F60A). The desktop player produces a separate submesh. The recorded Lens has no embedded glyph for this character and displays a square. Check the Noto Emoji setting in a fresh build. Its monochrome glyph can have different metrics from the desktop font. [Include an appropriate fallback](Text.md#check-font-coverage) when shipping emoji or multilingual labels.

In [24 - Surface Shader Example URP](https://polyspecs.dev/packages/#player-sample-tmp24urp), expand the player result and compare frames 1 and 15. All 13 meshes agree on the first frame. At frame 15 the frame counter shows the same FPS, but the last two digits of its millisecond reading differ. The replay records the clock before each update. A script can read [real time](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Time-realtimeSinceStartup.html) later in the frame. The resulting glyph changes count as a mesh mismatch.

**Execution** shows how many compiled method bodies ran in the Lens and how many tracked call or field signatures the scene reached. These counts include the observer and other game code. Expand a row to inspect its trace. Use a [local recording](Usage.md#record-calls-in-a-running-lens) to isolate a package in your own game.

**Limits** include the fixed 60-frame window, one seed, no device input and no full-scene pixel comparison. A matching motion trace can coexist with a different material, screen layout or sound. Missing dependencies and unsupported rendering operations remain in the denominator. Inspect each [build diagnostic](https://polyspecs.dev/diagnostics/) before choosing a project.

**Render pipeline** matters when you reproduce a scene. For the HDRP examples, use a separate Unity project with the High Definition Render Pipeline installed. Set its pipeline asset in Graphics and on the active Quality level. The [HDRP text example](https://polyspecs.dev/packages/#player-sample-tmp28) uses this configuration. A mesh match covers shape, UVs, vertex colors and topology. Check [PS103](https://polyspecs.dev/diagnostics/#PS103) for shader reductions and [PS447](Volumes.md#inspect-an-hdrp-profile) for HDRP effects that the Lens cannot draw.

## Inspect a build

Open `report.json` in your export directory. These fields answer different questions.

| Field | What to check |
| --- | --- |
| `playerTarget` | The Unity target that supplied player assemblies and preprocessor defines. |
| `managedMethods` | Method bodies included from each assembly. Check that the dependency you expect appears here. |
| `callSites` | Signatures found in the code reachable from your scene, including overloads. |
| `apiReferences` | Public declarations used by the translated build. Generic instances are grouped under the declaration. |
| `apiUsageSlots` | The entries in a [runtime usage snapshot](Usage.md#record-calls-in-a-running-lens) for this instrumented build. |
| `apiUsageAssemblies` | The compiled method indices associated with each source assembly and DLL. |
| `issues` | Member and scene diagnostics. Look for the first unsupported call before changing the scene. |

An assembly may contain code your game never calls. A method may also be reachable without executing during a test. The [API inventory](../Validation/unity67-library/declarations.json) separates these counts. For an unknown dependency, inspect the [Unity bindings](https://polyspecs.dev/bindings/) and test its actual entry points. Keep build logs private if they include customer paths or implementation details.

### Trace a script error

A managed exception can end a callback while the rest of the scene continues. A failed coroutine stops. A moving scene alone cannot confirm that a save, quest or input handler finished. In the Lens Studio Logger, look for the first exception and method. Reproduce that call with the same player target and serialized references. Check for fields assigned inside an Editor-only branch. Unhandled exceptions fail Simulator validation even if later checkpoints complete.

To locate the failing script, enable **Development → Stack frame locations** or pass `-polySourceLocations true` for a diagnostic build. In a catch block, call `FailureLocation.Log(error)` to read the first frame from a managed exception.

```csharp
public static class FailureLocation
{
    public static void Log(System.Exception error)
    {
        var frame = new System.Diagnostics.StackTrace(error, true).GetFrame(0);
        if (frame == null) return;

        UnityEngine.Debug.Log(
            $"{frame.GetMethod()} at {frame.GetFileName()} " +
            $"line {frame.GetFileLineNumber()} (IL {frame.GetILOffset()})");
    }
}
```

Use the method and offset when the filename is missing or the line is zero. [PS522](https://polyspecs.dev/diagnostics/#PS522) means the assembly lacks matching portable symbols. File locations are off by default. When requested, they can expose source filenames, line numbers and columns. The exporter strips the directories. Rebuild with the option off before distributing a Lens if those names are private.

If you see [PS521](https://polyspecs.dev/diagnostics/#PS521), the code calls a native library by an absolute host path. The guarded call throws `DllNotFoundException` in the Lens. Exercise the package’s existing catch block and verify the resulting action. For a library that needs to run on SPECS, [compile the native source](NativePlugins.md).

## Check dependency coverage

**Required** counts the public Unity and .NET signatures a library references in its Unity 6.7 player code. **Compiled** counts those present in signed builds. **Package runs** counts those reached in the installed test clients and original scenes. **All runs** also includes independent tests in other projects. **Unseen** counts signatures with no qualifying observation in either group.

A binding call, a field access or entry into a translated method qualifies. A call to an abstract member alone does not. Signatures can occur in several libraries. The last row counts each once. Check [scene results](#compare-the-scenes) separately for motion, rendering and behavior.

### Look up a dependency

Search the [signature index](https://polyspecs.dev/packages/#look-up-a-dependency) by type, member or argument. Pick a library to see what it requires. Choose **Other runs only** to find APIs exercised outside the package test set, or **All unseen** to identify gaps.

Each [index row](../Validation/package-api67.json) contains the signature, library indices, a signed build label and up to two replay references. The first tracks the [installed survey](../Validation/unity67-library/declarations.json), including virtual calls. The second tracks a qualifying observation anywhere in the suite. Each reference gives the program label and zero-based bit in its replay’s `usage.bits`. A missing value appears as `null`.

The [API usage survey](Usage.md) groups overloads by name and measures how frequently projects reference them.

## Plan for platform differences

- **Managed code.** Closed generics, virtual dispatch and startup callbacks work for tested paths. Runtime assembly loading, emitting IL and general multithreaded execution are outside the player. Test reflection with the exact type names and overloads used at runtime.
- **Async.** The [async guide](Async.md) describes `Task`, `ValueTask`, Unity `Awaitable`, async iterators and cancellation. UniTask runs its own builders and player loop. Thread-pool work shares the script thread. Check code that depends on parallel progress.
- **Rendering.** The Lens supplies a different shader and rendering environment. [URP effects](RendererFeatures.md) and [Humanoid motion](Humanoid.md) have their own comparisons. Check [compute kernels and readback](GPU.md) separately. Some camera buffers, render passes and shader features can block export.
- **Native plugins.** A managed DLL can call a [portable C ABI](NativePlugins.md) through `DllImport`. Supply C or C++ source, or matching static libraries for the NDK targets. Check native calls separately from the managed code.
- **Distribution.** Keep your installed libraries and their assets in your project. The [test clients](https://github.com/sherbondy/unity-polyspecs/tree/main/Validation/Packages) contain no redistributable copies of those packages.

If a package fails, report the version, exact operation, Unity and Simulator outcomes, and a small reproduction you can share. Include the diagnostic and failing signature. That helps identify the shared engine, compiler or platform behavior to fix.
