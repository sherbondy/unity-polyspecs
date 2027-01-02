# Test an existing Unity project

Use one reproducible route through a game to find the first point where the Lens and Unity differ. Start with a fresh copy, keep the original gameplay scripts and record every adaptation you make.

For a project with third-party dependencies, compare the [library and scene results](Packages.md). For a large project, [scan Unity API usage](Usage.md) before you choose the first scene. The explorer also shows common calls in the public PICO spatial samples and Unity projects. The scanner cannot see which paths actually run.

For a small project with two hand controls, start with [Football or PaddleGameSO](Games.md).

For a component-based 2D simulation, try [Unity Workshop](PhysicsCore.md#play-workshop). For scripted worlds, [compare the Sandbox examples](PhysicsCore.md#choose-a-test-scene).

## Compare a game input

Select **Match 3** to follow a round from the first swap to the last move. You can also trace a ball through a tilemap or step through movement and health changes in Unity’s design patterns sample. Compare the same observation in Unity’s macOS player and the SPECS 27 Simulator.

### Play Match 3

1. Make a working copy of Unity’s [Game Simulation Match 3 sample](https://github.com/Unity-Technologies/Game-Simulation-Match-3-Sample/tree/7a77506428e699f5bce8ab5e2c1bc3d1f3a966a7). The tested copy uses the original 29 game scripts and both levels. To migrate the project, use a Unity 6.7 project with 2D Sprite and Unity UI including TextMesh Pro. Keep the sample’s asset metadata. The local game needs no cloud simulation service.
2. [Install PolySpecs](Install.md). Enable legacy mouse input or **Both** under Active Input Handling. Open `Assets/Match3/GameScene_Match3.unity` and save a copy. Disable **Match3Bot** in the Hierarchy to take control.
3. On **Match3**, leave **Level SO** at **Level_A** to play for 10,000 points. Assign **Level_B** from **Assets / Match3 / Levels** to clear twelve glass tiles. Each level gives you ten moves.
4. In **Tools / PolySpecs / Build and Preview**, select **Standalone game**, **Game view on screen** and **Pointer Only**. Turn on **Screen poke** and use a screen distance of `0.55` meters. Open the generated project in Lens Studio.
5. Aim at a gem, pinch, move one square and release. For direct touch, slide your fingertip across the same distance and lift it away. An invalid swap costs nothing. A match spends one move, even when falling gems trigger more matches. Wait for the board to settle between swaps.

#### Compare a round

The two automated rounds use Unity’s bot. The hand recording alternates a simulated pinch ray and fingertip drag. Unity’s macOS player checks the same eleven attempted swaps through the game’s own rules. The Lens receives the hand positions through the screen input path. The first swap should leave all ten moves available.

| Round | Moves used | Score | Glass left | Result | Simulator fps | Frame p95 | Slowest frame | Over 33.33 ms |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| [Score](../Validation/simulator/matchmoves.json) | 4 | 10,200 | — | win | 30.89 | 36.82 ms | 1057.14 ms | 56 / 646 |
| [Glass](../Validation/simulator/matchglass.json) | 9 | 6,000 | 0 | win | 28.25 | 30.10 ms | 1005.89 ms | 26 / 694 |
| [Glass with hands](../Validation/simulator/matchtouch.json) | 10 | 5,600 | 10 | loss | 44.05 | 31.19 ms | 505.43 ms | 25 / 925 |

Start with **Glass with hands** to test aiming and dragging. The last column counts frames that took longer than the 30 fps budget. Watch the slowest frame as well as the average. A pause during a swap can disrupt play even when the average exceeds 30 fps.

The comparison covers the board, HUD text, visible gem positions, scale and opacity at selected frames. It also checks which effects are active. It does not compare pixels or individual particles. The replay uses a fixed random seed and a 1/32 second game step. Frame times use the Simulator clock with a 60 fps preview limit. Your board can refill differently when you play.

### Try a tilemap

1. Open a copy of Unity’s [2D Tech Demos](https://github.com/Unity-Technologies/2d-techdemos/tree/6593d544df2ea598e51f5cf1d7165d5ed42ceba7) with Unity 6.7. Install the [bridge](Install.md). Start with **Assets / Tilemap / Brick / Brick**.
2. Play a round in Unity. Track the ball, the first brick it hits and the state after the bottom boundary. Save the scene and choose **Standalone game** with [Game View](Panels.md). Build and preview the Lens.
3. For an input test, open **PaletteSwap** or **Destructible** under **Assets / Tilemap**. Map a [hand ray to the panel](Panels.md#map-a-hand-ray). Change the palette or remove a section of the map. Compare the affected cells as well as the visible sprites.
4. Open **Tiles / Animated Tile**. Watch the waterfall through several loops. To inspect a custom tile, [record the calls](Usage.md) and look for its `GetTileAnimationData` and `GetTileData` methods.

The four exports use all 18 original C# files in the Tilemap folder without edits. The first three comparisons check a digest of the occupied coordinates, tile identities and sprite names on every recorded layer. The waterfall compares eight cells for 180 frames. These checks leave pixel appearance, audio quality and live hand control for visual and device testing.

### Try the design patterns menu

Use [Unity’s Game Programming Patterns demo](https://github.com/Unity-Technologies/game-programming-patterns-demo/tree/edbd64fd5635e567d99cf0cfd4f2f7f37ef9dc97). Keep the enabled scenes in the project’s build order and export **Boot** with [scene changes](Panels.md#ship-more-than-one-scene). The test copy adds conditional compilation around Editor references in three of 177 C# files for a standalone Unity player. It keeps the runtime game logic.

Open **Design patterns** and choose **Command**. The first forward move is blocked. Move right, then forward, then left. Undo twice, redo once, move again and try redo. Check that the new move replaces the undone branch. Return to the menu, choose **MVP**, take damage and reset. Compare the model, label, color and health bar.

The [menu recording](../Validation/simulator/patterns.json) uses 34 pointer presses across 15 example scenes and the menu in a 32-scene build. It skips the duplicate Dirty Flag route. A second recording compares 65 actions. The two health screens exercise the presenter used by this project. A successful comparison here does not establish support for arbitrary MVVM bindings or all features of every screen.

### Try the controls by hand

In **Build and Preview**, turn on **Game view on screen** and **Screen poke**. Set **Screen distance (m)** to `0.55` to put the panel within reach. You can also point and pinch. Use these settings for a standalone build without the replay driver.

| Scene | Screen controls | Screen keys | Try this |
| --- | --- | --- | --- |
| Brick | Movement | Leave empty | Hold a left pinch and move sideways to steer the paddle. |
| Palette Swap | Adaptive | `1 2 Space` | Select 2 and then 1 to switch palettes. |
| Destructible | Pointer Only | Hidden | Press two different areas of the map. |
| Animated Tile | Pointer Only | Hidden | Watch the waterfall. This scene runs on its own. |
| Design patterns | Movement | `Comma Period Space R T` | Tap **Command**, move with a left pinch and try undo and redo. |

### Read the measurements

The first table uses a 30 fps preview limit. The Simulator rates include stalls in each recorded interval. Late means a frame took longer than 1/30 second. The recordings use scripted input. They do not measure SPECS hardware.

| Scene | Lens size | Simulator fps | Frame p95 | Late intervals |
| --- | ---: | ---: | ---: | ---: |
| [Brick](../Validation/simulator/bricktiles.json) | 1.48 MB | 28.96 | 41.43 ms | 104 / 216 |
| [Palette Swap](../Validation/simulator/tilepalette.json) | 1.69 MB | 29.10 | 37.71 ms | 113 / 216 |
| [Destructible](../Validation/simulator/digtiles.json) | 1.44 MB | 27.58 | 40.32 ms | 99 / 216 |
| [Animated Tile](../Validation/simulator/cascade.json) | 1.09 MB | 29.06 | 38.43 ms | 99 / 180 |
| [Design patterns](../Validation/simulator/patterns.json) | 14.70 MB | 29.54 | 39.80 ms | 756 / 2,124 |

### Check the preview limit

A preview limited to 30 fps leaves no headroom for a late frame. To separate that effect from game work, repeat the same input with a 60 fps preview limit. Keep the signed package, resolution and scene unchanged. Restore the normal limit afterward.

The [second recording](../Validation/preview-cadence.json) uses the same signed packages as the first table. Each game produced the same recorded state and actions at both settings. The frame intervals include stalls. Scripted steps advance the game independently of the preview rate. Neither run measures physical SPECS frame times.

| Scene | 60 fps limit | Frame p95 | Late intervals | Slowest frame |
| --- | ---: | ---: | ---: | ---: |
| Brick | 56.15 fps | 22.77 ms | 3 / 216 | 147.33 ms |
| Palette Swap | 57.16 fps | 18.36 ms | 3 / 216 | 116.39 ms |
| Destructible | 49.83 fps | 23.64 ms | 6 / 216 | 238.24 ms |
| Animated Tile | 57.48 fps | 18.71 ms | 2 / 180 | 79.70 ms |
| Design patterns | 50.89 fps | 25.10 ms | 38 / 2,124 | 596.36 ms |

The next table adds [Warriors](Animation.md#test-an-optimized-character), [Prefab Workflows](#try-a-card-carousel), [six XR stations](Stations.md), [three Gem Hunter Match runs](#gem-hunter-match) and [three Input System scenes](Input.md#follow-two-touches). Look at both the average and the slowest frame. A long pause during a grab or a scene change can disrupt play even at a high average.

**Reading the columns** — The first two rates show measured frames per second under each preview limit. The remaining columns describe the 60 fps run. The Gem Hunter rows use the 60 fps recordings from the [gameplay table](#gem-hunter-match) and a second run at 30 fps. The other scenes ran at 30 fps first. For the 30 fps target, look for an average of at least 30 and at most 5% late intervals.

| Interaction | 30 fps limit | 60 fps limit | p95 at 60 | Late at 60 | Slowest at 60 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Warriors](../Validation/simulator/warriors.json) | 26.47 fps | 43.99 fps | 20.34 ms | 3 / 144 | 495.40 ms |
| [Prefab Workflows](../Validation/simulator/carousel.json) | 19.55 fps | 25.85 fps | 57.94 ms | 17 / 192 | 1611.47 ms |
| [01 · Controls](../Validation/simulator/station01.json) | 22.75 fps | 27.10 fps | 41.52 ms | 34 / 154 | 999.03 ms |
| [02 · Grabs](../Validation/simulator/station02.json) | 26.47 fps | 29.89 fps | 36.76 ms | 37 / 204 | 236.52 ms |
| [03 · Two hands](../Validation/simulator/station03.json) | 22.68 fps | 25.01 fps | 60.03 ms | 34 / 67 | 231.52 ms |
| [04 · Pegboard](../Validation/simulator/station04.json) | 20.47 fps | 21.94 fps | 69.57 ms | 79 / 80 | 261.51 ms |
| [08 · Claw](../Validation/simulator/station08.json) | 24.20 fps | 25.25 fps | 45.20 ms | 307 / 354 | 218.19 ms |
| [09 · Door](../Validation/simulator/station09.json) | 27.75 fps | 33.35 fps | 47.82 ms | 12 / 159 | 186.13 ms |
| [Score](../Validation/simulator/matchmoves.json) | 24.72 fps | 30.89 fps | 36.82 ms | 56 / 646 | 1057.14 ms |
| [Glass](../Validation/simulator/matchglass.json) | 20.78 fps | 28.25 fps | 30.10 ms | 26 / 694 | 1005.89 ms |
| [Glass with hands](../Validation/simulator/matchtouch.json) | 28.42 fps | 44.05 fps | 31.19 ms | 25 / 925 | 505.43 ms |
| [Local multiplayer](../Validation/simulator/tandem.json) | 28.25 fps | 52.35 fps | 27.50 ms | 3 / 96 | 125.34 ms |
| [Two touches](../Validation/simulator/touchpad.json) | 27.97 fps | 53.03 fps | 26.26 ms | 3 / 96 | 135.33 ms |
| [UI and game input](../Validation/simulator/turnstile.json) | 27.75 fps | 52.48 fps | 24.04 ms | 2 / 96 | 126.91 ms |

## Prepare a baseline

1. Play the scene in Unity. Record the starting camera, a meaningful action, an observable result and how to restart. For a board game, record the move counter before and after one valid swipe.
2. Install the [three packages](Install.md) in a separate checkout. Open the normal entry scene. Verify the scenes in the active build profile and save any intended changes.
3. For an orthographic project, follow [2D games](Panels.md). For an existing interaction rig, follow [XRI sample rigs](Rig.md). Check scripts that rely on a particular controller profile or XR loader.
4. Open **Tools / PolySpecs / Build and Preview**. Start with **Standalone game**. Turn on **Include build scenes** for scene transitions. Leave **Include audio clips** on with [Adaptive encoding](Audio.md#fit-a-soundtrack).
5. Select **Analyze**. Expand the first error to find its source. Check [diagnostics](https://polyspecs.dev/diagnostics/) and [Unity bindings](https://polyspecs.dev/bindings/). Rerun after each fix. An unreachable implementation, an unassigned object and a missing binding need different fixes.

### Compare cameras

The [camera trials](Cameras.md) use the original [Robodash](https://github.com/Unity-Technologies/2d-gamedemo-robodash) camera and canvas scripts and the [Gamekit3D](https://github.com/Unity-Technologies/Gamekit3D) mirror component. Test scenes supply a small color chart, a separate overlay material and a reflective plane. The seven source files are unchanged. Only their camera behavior is covered.

Resize a feed and look at the outermost pixel. Then put a colored cube partway through the plane of a mirror. Confirm the reflection flips horizontally and that the portion below the plane disappears. Compare the [resize test](../Validation/simulator/mosaic.json) and the [mirror test](../Validation/simulator/looking.json).

### Capture effects

With the project in Edit Mode, click **Bake Visual Effect Graphs**. Wait for the completion message. For a project with several scenes, include those scenes before starting the bake. The baker uses an isolated preview, captures frames and caches results by graph and selected exposed inputs. Run the bake again after a clean import or removing the Unity Library folder. Rebuild after changing these dependencies.

The baker looks ahead for delayed emissions, discards empty lead-in frames from the texture atlas and records the wait separately. Effects that sample the sorting layer can include a second texture for distortion. Check the color, timing and background as you move the camera. Repeat the bake after editing an effect or its source textures.

PS154 means the exported effect lacks usable frames. Bake before packaging and check that the effect emits visible particles in the preview. PS155 marks planar playback. View-dependent effects, graph feedback and output events can differ. Keep essential game state independent of emitted particles. PS156 flags output event handlers that still need Unity or an adapter.

### Reuse an effect with different values

When you return a `VisualEffect` to a pool, decide which properties should survive reuse. Disabling a pooled object can leave an override in place. Set or reset it each time you take the object from the pool. This example uses a float exposed as `EffectSizeMultiplier`.

```csharp
using UnityEngine;
using UnityEngine.VFX;

public static class RewardEffect
{
    static readonly int Size = Shader.PropertyToID("EffectSizeMultiplier");

    public static void Show(VisualEffect effect, bool bonus)
    {
        if (bonus)
            effect.SetFloat(Size, 2f);
        else
            effect.ResetOverride(Size);

        effect.Reinit();
    }
}
```

Set the graph’s default size and use `OnPlay` for its initial event. [VisualEffect.Reinit](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/VFX.VisualEffect.Reinit.html) sends that event as part of the reset. Run **Bake Visual Effect Graphs**, then trigger a bonus and an ordinary reward on the same instance. Check that the ordinary reward returns to its default size and that other active instances remain unchanged. The [Gem Hunter Match recording](../Validation/simulator/bubbles.json) exercises three instances of the game’s pool, reuses the first, switches graphs and checks exposed values and spawner state. It compares script observations. Review the appearance in motion separately.

The baker looks for literal writes to float, integer, boolean and vector properties. It recognizes names, direct `Shader.PropertyToID` calls and simple static read-only IDs. For each starting state it tries up to 12 variations, starting with single changes. For values computed from game state, author representative settings on a scene object or prefab included in the export. Bake again after changing the script or the graph. [PS520](https://polyspecs.dev/diagnostics/#PS520) flags missing combinations or a search that reached its limit. A property read can succeed even when a new visual state has no recorded frames. Use a [Particle System](Effects.md) for continuously changing emission.

### Build from a script

Save this file under an **Editor** folder. Open the entry scene and use **Tools / Trial / Build silent game**. This example preserves the original materials and assets and allows the package budget to lower texture resolution if needed.

```csharp
using System;
using System.IO;
using PolySpecs.Editor;
using UnityEditor;
using UnityEngine;
using BuildOptions = PolySpecs.Editor.BuildOptions;

public static class TrialBuild
{
    [MenuItem("Tools/Trial/Build silent game")]
    public static async void Run()
    {
        var options = new BuildOptions
        {
            packageId = "dev.example.trial",
            includeBuildScenes = true,
            includeAudio = false,
            screenControls = ScreenControls.Adaptive,
            textureLimit = 2048,
            fitTextures = true
        };
        try
        {
            await VfxBaker.PrepareAsync(options);
            if (VfxBaker.Empty > 0)
                Debug.LogWarning($"Review {VfxBaker.Empty} empty effect captures.");

            var preflight = LensBuild.Analyze(options);
            if (preflight.Failed) throw new Exception(preflight.ToJson());

            var path = Path.GetFullPath("Builds/Trial/" + Guid.NewGuid().ToString("N"));
            var result = LensBuild.Build(path, options);
            if (!result.accepted || !result.signatureVerified)
                throw new Exception(result.ToJson());

            Debug.Log($"Signed {result.packageBytes} bytes in {path}");
        }
        catch (OperationCanceledException) { Debug.Log("Effect bake canceled."); }
        catch (Exception error) { Debug.LogException(error); }
    }
}
```

Keep Unity in Edit Mode until the build finishes. Passing the same options to [VfxBaker](https://polyspecs.dev/api/vfxbaker/) and `LensBuild` keeps the scene selection consistent. Capture needs a graphics device with compute shader support. Await the task so the Editor can advance the effects. Use `force: true` to replace cached frames.

The equivalent [command line](Build.md) settings include `-polyBuildScenes true`, `-polyAudio false`, `-polyTexture 2048` and `-polyControls Adaptive`. For specific extra scenes, pass a quoted, semicolon-separated list of project paths to `-polyAdditionalScenes`. Use `-polyAspect` and `-polyKeys` to override panel inputs. A strict build rejects warnings and disables automatic texture retries.

## Test an XR or character project

For a spatial project, open the isolated [XR Examples](Stations.md) and keep the existing XR Origin and interaction manager. Start with two socket colors, then try simultaneous contact and a joystick. For a game on a panel, [use Warriors](Animation.md#test-an-optimized-character) to check character deformation, an attached weapon and a pause effect.

## Test a navigation script

Use [Glowbrook](Navigation.md) for a complete playable example. To check an existing component, separate the request, the calculated route and the agent’s response. Project a known hit onto the floor, check the area filter and path status, then measure motion before and after crossing a gap.

The [Islands run](../Validation/simulator/islands.json) exercises four unchanged scripts from [NavMeshComponents](https://github.com/Unity-Technologies/NavMeshComponents) and four from [A Terrible Kingdom](https://github.com/UnityTechnologies/ATerribleKingdom). The private lab places them in a new scene with its own walkway, agent, Timeline and input. [File hashes](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/navigation.lock.json) identify the exact sources.

- `ClickToMove` receives a camera ray from a scripted pinch. `AgentLinkMover` traverses a gap under script control. `RandomWalk` chooses a reachable point.
- `NavMeshPrefabInstance` moves a registered surface, releases it on disable and registers it again on enable.
- The custom Timeline behavior, clip, mixer and track set an agent destination. The test checks that the agent actually moves.

This exercises the eight components in isolation. The repository includes the test rig and file list. Source projects, imported assets and their full game scenes stay outside the package. For runtime geometry, check [renderer and collider collection](../Validation/simulator/sources.json) and the [rebuild test](../Validation/simulator/bake.json).

## Test a sequence

Start with [Pocket Rail](Playables.md) for a complete game that uses two AnimationClips. Then choose a smaller sequence in your own project. Keep its script, bindings and tracks together. Change one input at a time and compare a target transform and one visible state such as a label. Toggle a mask, release a grab, seek past a marker and play through a loop.

Three isolated tests reuse unchanged C# files from existing Unity projects. The [source inventory](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/playables.lock.json) records 22 file digests. The test scenes and drivers are specific to PolySpecs.

- [Unity Atrio Demo](https://github.com/Unity-Technologies/Unity-Atrio-Demo/tree/6700475f4f5b2bb85e1b3c4aa7a5e3ad8b09e925) supplies `DefaultAnimationStarter`. The [graph test](../Validation/simulator/mix.json) checks that a bound clip advances while three original mixers from A Terrible Kingdom drive time, light and an image.
- [A Terrible Kingdom](https://github.com/UnityTechnologies/ATerribleKingdom/tree/02dab94353b3e6c3b6ab9a52200458d44b888d72/Assets/DefaultPlayables) supplies five sets of behaviors, mixers, clips and tracks. The [Timeline run](../Validation/simulator/tracks.json) compares 1,968 values including text changes, transform tweening and exposed references. Check for a stale target by changing the reference and evaluating again.
- [XRI Examples](https://github.com/Unity-Technologies/XR-Interaction-Toolkit-Examples/tree/881f7e197c7b0958621ebd1a05f249bbe254d36f) supplies `InteractionAnimator`. The [lever test](../Validation/simulator/lever.json) follows the selected hand’s strength through a director, animation, activation and signal. On a dropped hand, the lever must release and return to the start.

These checks exercise selected scripts. The full projects have separate scene, shader, input and performance requirements. For the original XRI scenes and their limits, see [the sample audit](Compatibility.md#original-sample-projects).

## Compare a custom panel

The [UI Toolkit walkthrough](Toolkit.md) uses a game with two hand-driven controls. To check unrelated drawing code, the private comparison uses three unchanged [Bagel Express source files](https://github.com/Unity-Technologies/BagelExpress/tree/4edba1ebcea3a424b98e88bdc59aceb19739e805/Assets/UI/Runtime) in a separate test panel. `PainterShapes` draws a rounded rectangle, a star, an ellipse and a circle. `PerfGraph` maintains a 120-sample display. `DataSourceUtility` finds an object through a nested source path.

1. Render a 960 × 540 Unity panel into a render texture. Record the callback count, resolved data, graph cursor, width and sample count on each of 150 frames.
2. Change the width, detach the painting callback, remove the element and add it back. Check for stale geometry. The shape region is empty on frames 34 and 46.
3. Repeat the run against the signed export at 30, 60 and 120 Hz and with changing time steps. Rasterize the exported triangles at six times the linear resolution, then compare against Unity at the original size.
4. Separately, run the generated project in Lens Studio Simulator. Check all four projected panel corners and the final graph state.

In the [five frame comparisons](../Validation/painting.json), the visible shapes had 99.79% pixel overlap and the graph had at least 99.86%. Overlap is the intersection of marked pixels divided by their union. The [Simulator checks](../Validation/simulator/paint.json) cover logic and framing. Pixel comparisons use a software renderer. The harness supplies data and a test scene. The complete project, device colors, frame rate and graphics driver behavior remain outside this result.

### Test a shop and a particle material

Use the same [Bagel Express checkout](https://github.com/Unity-Technologies/BagelExpress/tree/4edba1ebcea3a424b98e88bdc59aceb19739e805) to isolate gameplay and drawing. From the PolySpecs repository root, set `BAGEL` to that checkout and unpack the [Unity package bundle](Install.md) in `Builds/Unity`.

```sh
python3 -B tools/stage-player.py Orders --source "$BAGEL" --sdk Builds/Unity
python3 -B tools/stage-player.py Wisp --source "$BAGEL" --sdk Builds/Unity
```

Open each generated project under `.work/Unity67` in Unity 6.7 batch mode. Run its exporter using the [paired player instructions](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#reproduce-a-paired-player-test). After closing the Editor, record the desktop player with `node tools/record-player.mjs --run Orders` or `--run Wisp`. In Lens Studio, run the signed export from the same directory.

| Exporter | What to compare |
| --- | --- |
| `OrdersExport.cs` | Collect from the register twice. The second collection should be empty. Upgrade the first shop, unlock another, save and recreate the game object. Check the balance, shop levels, localized labels and restored player name. |
| `WispExport.cs` | Draw a quad with the original SeasonParticles graph, material and HLSL. Change the global clock, override it on a material instance, then add and remove the stylesheet. Compare layout, material identity and 63 RGBA samples per stage. |

Wisp uses the game's URP asset, renderer and Gamma color space. Confirm the initial quad is visible before interpreting transparent pixels in the [15-stage comparison](../Validation/simulator/wisp.json). These tests isolate selected parts of the game. They don’t establish a frame rate or a match for the complete shop interface.

## Change a control during play

For a complete sample, [open Rebinding UI in Unity 6.7](InputMenus.md#try-the-unity-sample). Change movement and firing, save and restore the bindings, then play with the new controls.

For a small scene, start with [the picker](Rebinding.md). Then compare your menu against the [six-component replay](../Validation/simulator/actions.json). The test uses the original Input System 1.14.2 **RebindActionUI** and **ProjectWideActionsExample**, two movement scripts, **Brick** and **TilePaletteSwap** from [Unity’s 2D Tech Demos](https://github.com/Unity-Technologies/2d-techdemos). A local harness connects these components to simple geometry, a tile palette and a directional animation. The test supplies simulated controls and tells the harness when to start a rebind, refresh a label or reset a binding. The components receive their callbacks from the Input System.

1. Read **Move** from the project asset. Move right and confirm the cube, both Rigidbody2D objects and the directional state change. Tap the next palette key.
2. Press Space. Start rebinding **Player / Jump** and hold Q. The caption changes. The first press selects Q. Release it and press again to jump.
3. Save overrides, reset to Space, reload and cancel another change. Check that an empty override disables the slot.
4. Rebind to a gamepad button and finally to a right-hand pinch. Try both hands. Only the right hand should trigger the remapped action.

The [published receipts](Rebinding.md#test-coverage-and-limits) cover those components and specific paths through an original test scene. The upstream projects, original scripts and generated third-party programs remain outside the public packages.

## Test a menu with two hands

This private test puts original Unity scripts on a small world-space Canvas. It uses the selection handler, button subclass, selectable element and an attribute from [Chop Chop](https://github.com/UnityTechnologies/open-project-1) alongside the generic UI frame from [FPSSample](https://github.com/Unity-Technologies/FPSSample). The [input adapter](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/InputReader.cs) supplies move, aim and held state. The five files listed in the [input manifest](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/menu.lock.json) are unchanged. This exercises shared UI components, without shipping the games or their art.

![The two-button test after the blue frame resizes in Lens Studio](../docs/public/images/menu-panel.jpg)

1. Start with **Loop** selected. Move to **Step** and submit once. Check both the selected object and the callback count.
2. Change the border’s width and offset, then resize the panel. Check the original and resized frame against Unity’s positions, triangle order and per-vertex colors.
3. Move off the selected control with the pointer held. The upstream handler suppresses a submit in that state. Release and repeat. Returning from pointer to keyboard selection should restore focus.
4. Aim the left ray at **Loop** and pinch. Poke **Step** with the right index finger, then pull back. Watch for one new click on each button.

The [Simulator trace](../Validation/simulator/menu.json) uses synthesized hands. It checks two 16-vertex frames, the menu state, screen queries, hover targets and final click counts. For a smaller case, [inspect the overlapping hits](UI.md#read-a-screen-pointer) in the browser. Physical hand comfort and the behavior of other menus still need testing.

## PICO Spatial UI

The [PICO Spatial Samples](https://github.com/Pico-Developer/Unity-Spatial-Samples-ForProjectSwan/tree/e4699563f3b39da61488295f482395e4e5329403) include a room where two hands can select a shape, set a count and add objects. The [validation setup](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#reproduce-local-assets-and-spatial-ui) uses that room and the original UI scripts.

1. Place the room on a horizontal surface with a left pinch.
2. Drag the slider with one hand while changing the selected shape with the other. The pointer that started the drag should keep it.
3. Spawn three cylinders, then three cubes. Press **Home** and check that the six shapes disappear and the original control values return.

The test adapts camera scale, placement and pointer input for SPECS. A [touch adapter](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/SpatialTouchAdapter.cs) connects [Enhanced Touch](Touch.md#identify-the-sending-hand) to the room. The lab omits platform and editor components, uses the built-in physics on copies of the shape prefabs and reloads this scene for Home. Check the eight corner markers and the Home icon before interacting. The PICO lobby is outside this test.

[Unity Play Mode and offline replays](../Validation/workflows.json) and [Lens Studio Simulator](../Validation/simulator/spatial.json) exercise this sequence with scripted hands and a supplied surface. The result covers the room interaction. PICO runtime compatibility, visual equivalence and on-device placement are unmeasured. The upstream project stays separate from the SDK.

## Compare movement step by step

Press Play on the recording or jump to a specific input. The upper marker follows a closed 3D curve viewed from the front. The lower marker shows a 2D character, its collider and the direction it faces. A ring marks Unity’s position. The mint dot shows the exported position.

The replay uses 240 rendered steps at 60 Hz and 180 controller steps at 50 Hz. The lower marker holds the last controller pose after the input sequence finishes. Errors use all three coordinates for the path and both coordinates for the body. They measure calculated positions in a scene where one unit is one meter. They do not measure tracking accuracy.

1. **Crouch** moves to step 14. The crouch callback fires once. The controller releases at step 24.
2. **First jump** and **Second jump** move to steps 38 and 103. Step through the arcs with the arrow keys on the slider. Both runs send the same jump command.
3. **Turn** moves to step 84. The character reverses its horizontal scale. Both programs recorded five ground callbacks across the whole run. The ground sensor can report contact on consecutive parts of a jump, so a callback count alone cannot tell you how many jumps were made.

The test keeps the original [Path Creator runtime and examples](https://github.com/SebLague/Path-Creator/tree/619c4c39d8a5a5d85914cc4c315121c288c32327) and [Brackeys 2D Character Controller](https://github.com/Brackeys/2D-Character-Controller/tree/0741917081cb442418b137dc6608eeeba6030de8) unchanged. PolySpecs supplies a six-waypoint path, primitive objects and a driver for movement, crouch and jump. This covers 14 source files and 95 translated methods in one generated test scene.

- [Recorded coordinates](../Validation/courier-motion.json) compare Unity with the exact exported program running on the desktop. Maximum differences were under 0.6 µm for the path, 0.4 µm for the body and 0.00027° for path orientation. Playback coordinates are rounded to eight decimals.
- [Simulator run](../Validation/simulator/courier.json) samples the recorded curve by distance at the Simulator’s own frame times. It also checks the controller, facing and callback counts at the fixed steps it observes.
- [Reproduce the checks](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#compare-path-creator-and-a-2d-controller) with the pinned source files. The trial does not test Path Creator’s editor tools or any complete game.

## Atrio path effect

Start with the two scripts that move the follower and particles. This isolates job scheduling, native data and transforms from the original demo’s lighting, art and rendering requirements.

1. [Replay the comparison](Compute.md#replay-a-path-job). Advance to the last frame and check that all four positions converge. Try the same comparison halfway through the curve where the particles are apart.
2. Check the [Simulator log](../Validation/simulator/path.json) for 1,024 baked components, 60 follower positions and three moving particles. This export uses the original path and relay scripts, one destination and no path noise.
3. To repeat the experiment with your own points, follow the [recording instructions](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#reproduce-collections-and-job-tests). Record a new baseline before comparing a changed curve.

This validates a small effect in a separate scene. The complete Atrio demo has no standalone result.

## Try a card carousel

Unity’s [Prefab Workflows UI Demo](https://github.com/UnityTechnologies/PrefabWorkflows_UIDemo/tree/7dea6d18e89608cd025a8e32f807b2c6d053e51d) puts character portraits, skill icons, a world-space carousel and a screen-space menu in one scene. It exercises DOTween, TMP, prefab references and particle graphics together.

1. Open a copy in Unity 6.7 with the Built-in pipeline, uGUI 2.7, Post Processing 3.5.4 and DOTween. Use **Both** for Active Input Handling.
2. Apply the [uGUI migration](../Validation/Fixtures/ugui27.patch) to move the particle graphic to [OnPopulateMesh(VertexHelper)](UI.md#draw-a-custom-graphic). The original Mesh override no longer compiles with this uGUI version. This one script changes in both the desktop and Lens projects. The other twelve game scripts and the final scene are unchanged.
3. Open `DemoScene_UI_final`. Build a 16∶9 game view with a 1,024-pixel texture limit. Bind Left Arrow, Right Arrow and Return to three panel buttons. Rotate past both ends, activate each card and check that the selected character, skills, medal animation and activation prompt stay together.

| [Carousel recording](../Validation/simulator/carousel.json) | Values compared | Simulator fps | Frame p95 | Late intervals |
| --- | ---: | ---: | ---: | ---: |
| 5.49 MB | 702 / 702 | 19.55 | 73.50 ms | 76 / 192 |

The [desktop observer](../Validation/Runtime/WheelReference.cs) sends commands to the original action methods. The [Lens observer](../Validation/Interop/Carousel.js) sends key presses through the game’s Update loop. Both advance simulation at a fixed 1/30 second. The table measures actual delivery intervals for 192 updates, including stalls. Each of the 26 samples compares IDs, fingerprints of labels and icons, button color, visibility, emitter state and the carousel’s forward direction. This test checks menu behavior. Check the rendered particles and material appearance separately before using the scene on SPECS.

## Run the 2D platformer

Use [Unity’s 2D Platformer](https://github.com/UnityTechnologies/2D_Platformer_Template_Multiplayer/tree/5958c09cf8b6375ff685fa43c9e3038cf6c3c178) to test whether a small change in input timing affects a whole jump. The **Pines** test uses the single-player `SampleScene` and its original gameplay scripts. The network tutorials and soundtrack are outside this test.

Point `PLATFORMER` at the pinned checkout before opening it in Unity. In the PolySpecs repository, [unpack the SDK](Install.md) into `Builds/Unity` and stage the scene.

```sh
python3 -B tools/stage-player.py Pines --source "$PLATFORMER" --sdk Builds/Unity
```

1. Open `.work/Unity67/Pines` with Unity 6.7. Let Package Manager resolve the dependencies, including the In-Editor Tutorials package. Open **Assets / Scenes / SampleScene**. In Play Mode use **A** and **D** to move and **Space** to jump.
2. For a repeatable comparison, follow the [platformer test steps](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#repeat-the-platformer-run) with `PinesExport.cs`. The [input recording](../Validation/Players/Pines/Runtime/PinesTrial.cs) sends virtual keyboard events to both players. It queues **A** on updates 16–18, **D** on 19–75 and **Space** on 35–65. The platformer handles collisions, animation, pickups and camera movement.
3. For a separate interactive build, reopen **SampleScene**. The exporter saves its recorder in **PinesClient**. In [Build and Preview](Games.md#choose-a-layout), enable **Game view on screen**, choose **Movement** and enter `Space` under **Screen keys**. Use the stick to steer and press the jump button with the other hand. Keep the 4:3 game view and accelerated 2D physics for comparison.

The [160-update recording](../Validation/simulator/pines.json) comes from an earlier 0.70 candidate. It includes a turn, a jump, five pickups, a collision and the character’s return to the start. It ends before controls recover. All 4,880 values met the [comparison tolerances](../tools/pines-measures.mjs). The Simulator delivered [15.65 fps](Performance.md#compare-two-players) across those 160 updates. This misses the 30 fps target. Use this scene to check behavior. Inspect sprite lighting, camera framing, effects and responsiveness on your own build before sharing a Lens.

## Start a wave

[Unity’s Onslaught](https://github.com/Unity-Technologies/Onslaught/tree/46df271368d79a64e064713efb2cbabbe97697f4) uses the controller stick to aim and a ray to choose where to move. A short run through the start pad tests input, a navigation destination, a trigger, the first enemy wave and firing together.

1. In a copy of the sample, open **Assets / Scenes / VR**. Allow Unity’s API Updater to migrate the Editor-only calls in `NavMeshSurface.cs` to `NavMeshEditorHelpers.CollectSourcesInStage`. Keep the baked navigation surface, input mappings and layer names. Check that the game manager has the player prefab and start trigger assigned.
2. Set **InputAbstraction** to −200 under **Project Settings → Script Execution Order** in both builds. Give it controller data before gameplay reads the edges. Keep the original game scripts. The [staging script](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/stage-sentry.py) lists the source revision and project settings used for this comparison.
3. Choose **Standalone game** and **PhysX**. Aim at the start pad and send a single stick click. When the first wave spawns, change aim and fire two bursts. Check the shot times, player health and muzzle position alongside the wave counter.

The [Simulator run](../Validation/simulator/sentry.json) recorded eight shots and 12 enemies. It used a fixed head pose aimed at the pad and generated controller input. The [macOS player recorder](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/SentryTrial.cs) supplied the corresponding commands through the game’s AR input methods. The two builds retained the same movement, wave and firing code. This test ends after 360 updates. It does not measure a full wave or aim accuracy with physical hands.

## Test a menu and a first move

[Unity Royale](https://github.com/Unity-Technologies/UIToolkitUnityRoyaleRuntimeDemo/tree/9b5006d2580101b4d08d59d03d7dadc697d75311) combines a UI Toolkit card tray with animated characters and a moving 3D camera. Use it to test a scene change, a drag and the first deployment together.

1. Use a copy of the project. The original targets Unity 2020.3. Resolve the UI Toolkit and Cinemachine migration in Unity first. Check that the title screen can load **Main** and deal cards. Keep the Addressables catalog with the project.
2. Put **TitleScreen** before **Main** in Build Profiles. Export from **TitleScreen** with **Include build scenes**, **Game view on screen** and **Screen poke** enabled. Review inferred asset keys and shader warnings.
3. Start a match. Drag an affordable card onto an open part of the board. Check that the cost changes once, the tray refills and the unit starts moving. Repeat with a second unit before testing a whole round.
4. Compare the scene load and combat separately. Inspect the units at close range for lost highlights, shadow differences and particle effects.

A development build of the migrated project reached its first deployment in the Simulator. The signed package was 21.51 MB with a 512-pixel texture limit. The run averaged 24.66 fps across 514 intervals, below the 30 fps target. Depth of field was absent, and the exporter simplified bloom and additive particle materials. This exploratory run is outside the release benchmark. Real-time play on SPECS remains unverified.

## Test a large 3D project

Start with an unmodified copy of the game. Keep Git LFS assets and the project's package lock. Play the entry scene in Unity first. For a useful comparison, record a specific action that crosses a scene boundary, such as starting a race from a menu.

1. [Install the bridge](Install.md) in a working copy. Keep the original scripts and enable the same scenes in the same order.
2. Open the first enabled scene. In **Tools / PolySpecs / Build and Preview**, choose **Standalone game** and **Include build scenes**. Analyzing only the menu misses dependencies used after loading a level.
3. For these two projects, add `com.unity.cinemachine` and `com.unity.splines` under [Additional source packages](Packages.md#choose-additional-source-packages). Choose **Analyze**.
4. Inspect the first blocked call in each system and the material warnings. When the build succeeds, compare the full action, visuals and audio with Unity.

The [project reports](../Validation/game-analysis.json) cover all enabled scenes. The checks used Unity 6000.2.6f2, URP 17.2.0 and the desktop player scripts. The C# files under `Assets` match the linked revisions. Counts describe diagnostics across a project, which can include multiple uses of the same unsupported API.

| Source and entry scene | Scenes | Objects | Blocking diagnostics |
| --- | ---: | ---: | ---: |
| [Boat Attack](https://github.com/Unity-Technologies/BoatAttack/tree/ce42648c851706a836582c66c1e2a67583223234) · `Assets/scenes/main_menu.unity` | 4 | 7,221 | 0 |
| [3D Game Kit](https://github.com/Unity-Technologies/Gamekit3D/tree/74cb9a7c5ecc0be5c13533e33a23f11162c8e599) · `Assets/3DGamekit/Scenes/Start.unity` | 3 | 33,525 | 0 |

Both projects pass analysis with material and lighting warnings. Check water, character shading and shadows on the target display. If Cinemachine references the legacy Post Processing Stack, include the installed `com.unity.postprocessing` package in the managed roots. Compiling that code does not translate custom effects to [URP volumes](Volumes.md).

For a large game, keep the full catalog within 65,536 serialized objects and the loaded set within 32,768 objects, including templates. Count overlapping levels together when loading scenes additively. The 3D Game Kit catalog fits because its main scenes load one at a time.

### Boat Attack

**Allow time for a slow test.** The [signed Simulator run](../Validation/simulator/regatta.json) covered the menu, four boats, one lap, fourth place, a rematch and acceleration after restart. All 61 scripts under `Assets` and the four enabled scenes matched the original revision. The package measured 22,295,293 bytes.

The lap took 75.9 seconds on the game clock. The full run took 33 minutes 44 seconds for 2,262 frames in Lens Studio, about 1.1 frames per second on the test Mac. Treat this as a gameplay check. Real-time performance on SPECS is unmeasured. The exported scene reported 1,187 material fallback warnings (PS103). Six views showed changing imagery. Water, vegetation, boat surfaces and lighting still need comparison with Unity.

Use the four enabled scenes in their original order. Check **Game view on screen** to keep the perspective game camera. Under **Screen controls**, choose **Driving**. For the four-scene build, set the texture limit to 128. This small texture budget affects the entire game, including the interface.

Pinch with your right hand to choose a race in the menu. Once the countdown finishes, pinch with your left hand and move it up to accelerate. Move left or right to turn while maintaining throttle. Pull back to brake or reverse. Release to return the stick to neutral. Use the right pointer again for **Rematch**.

### 3D Game Kit

This project is a stress test. A signed 10.66 MB Lens used 121.35 MB of extra files served from the test Mac. The Simulator reached checkpoint five. Frames 450–750 took 454 seconds, about 0.66 fps. The full transition to Level 2 remains unverified. The [benchmark](Benchmark.md) leaves this scenario open.

## Check the original 2D projects

The [Unity 6.7 import comparison](../Validation/sample-imports67.json) checks both projects against their original Asset Store archives. All 102 scripts, 10 scenes and 143 prefabs matched byte for byte. Twelve materials and six settings assets changed during import and setup. Check the render pipeline, default volume, UI panels and build scene list. The [Unity 6.2 comparison](../Validation/sample-imports.json) covers the other Happy Harvest package used for the gameplay tests.

## Gem Hunter Match

Get [Gem Hunter Match from Unity](https://assetstore.unity.com/packages/templates/packs/gem-hunter-match-2d-sample-project-278941) separately. Keep the original scripts, prefabs and scenes. In Build Profiles, verify that the Level1 entry points to the imported scene. The test project needed that reference restored. Review Unity’s material and pipeline conversions for both 2D samples.

- Start from the game’s entry point. Opening a level on its own in Play Mode runs an Editor-only fallback. The player requires the manager created during startup. All three levels pass separate analysis. Enter them through the game menu so their manager exists.
- Open **Init** with **Main**, **Level1**, **Level2** and **Level3** enabled. Use a portrait game view. Keep the texture limit at 2048 for comparison.
- If Unity reports that Advanced Text Generator cannot use `Curse Casual SDF`, inspect the font referenced by `UI/MainUI.uss`. PolySpecs measures the static face with Unity’s Standard generator and reports PS195. Check wrapping and baselines before changing the font. To use Advanced on a working copy, open **Window → Text → Font Asset Migration**, select that asset and confirm its source is `Curse Casual.ttf`. [Unity’s migration guide](https://docs.unity.com/en-us/engine/6000.7/manual/uitoolkits/uielements/uie-work-with-text/migrate-static-font-assets) explains how to convert it in place. Compare the move counter and goal labels in Play Mode and Preview.
- If PS147 names `GoalGemTemplate`, [check the text shadow](Toolkit.md#check-a-text-shadow) on a populated goal as well as on the loading screen.
- Start the first board, pinch a piece and move it toward an adjacent match. Check the board contents, remaining moves and goal counters after the cascade. Try replay after a win.
- The [simulator](../Validation/simulator/gem-swipe.json) opened the first board, found 85 cells and spent a move by ray swipe. Compare the hold effect and lettering, especially any custom USS rules flagged by PS195.

The [offline gameplay test](../Validation/board.json) used ray input at 15, 30, 60, 90 and 120 Hz. All 20 runs reached a result and replayed the level. These are input schedules without rendering. Six additional launch tests introduce delays of up to three seconds around the initial menu fade. Each checks that all three level buttons appear and the game waits for a selection.

| Swipe choice | Trials | Wins | Out of moves |
| --- | --- | --- | --- |
| Follow the game’s hints on all three levels | 15 | 8 | Level 1 at 90, 120 Hz · Level 2 at all rates |
| Favor legal matches near remaining level 2 objectives | 5 | 4 | Level 2 at 90 Hz |

The [five-scene build](../Validation/simulator/gem-scenes.json) measures 12,590,277 bytes with 269 translated methods at a texture limit of 2048. The [11 clips](../Validation/board.json) include nine stereo tracks. Seven use Vorbis and four use PCM. The exporter reported three translated shader programs and 23 planar effects with no missing bakes. The simulator trace also checked the hold effect and the background distortion pass. Check timing, cascades, text and particle artwork against Unity before judging visual fidelity.

**First interaction.** [Inspect the timing](Performance.md#compare-simulator-runs). The Simulator averaged 30.02 fps from the playable board through the cascade and next legal move search. Frame p95 was 38.57 ms and the longest interval was 115.50 ms. 35 of 123 intervals exceeded the 33.3 ms budget. Including startup, the run averaged 29.22 fps. Start from a cold launch. Press and hold a gem, then swipe it. Look for the hold effect and background distortion. The renderer submitted both effects in [12 recorded swipes](../Validation/gem-effects.json) across Preview and Simulator. The game found 7 to 20 legal moves afterwards. Check the final pixels separately.

## Happy Harvest

Get [Happy Harvest from Unity](https://assetstore.unity.com/packages/templates/packs/happy-harvest-2d-sample-project-259218) separately. Check the installed version under **My Assets**. Unity’s release notes list 1.63 for Unity 6.3 LTS. On Unity 6.7, Package Manager delivered **1.62**, built with 6000.6.0b3.

If `PlasticApp.cs` reports a missing `Localization.Init`, update the Editor’s **Version Control** package to `2.15.0`. The [6.7 import](../Validation/sample-imports67.json) preserves all 68 scripts, 97 prefabs and four scenes. Unity updated nine materials and two settings assets.

Open **MainMenu**. Include **Loader**, **House_Interior** and **Farm_Outdoor**. Under **Screen and input**, set **Screen keys** to `Q E F5 F9` and use **Adaptive** movement. Set the texture limit to 1024. The full-game replay used 1.61. Its [four-scene Lens](../Validation/simulator/harvest-scenes.json) measures 22,531,502 bytes. The [37 tracks](../Validation/farm.json) use Vorbis at up to 24 kHz, including four stereo clips.

- Enter the house, walk through the door and confirm the farm camera follows the character. Keep moving with the left hand while interacting with the right.
- Check fence collision, till a cell, select seeds, plant and water. Check inventory after harvesting, then save and reload.

### Check the outdoor camera

Open **Farm_Outdoor** and analyze the scene before building. In the 1.62 sample, **PS200** points to a missing component on `CM vcam1/cm`. Two hidden children share the name `cm`. The camera points to the one with a valid pipeline. The other has an unresolved `CinemachinePipeline` script.

Select the saved scene and [resolve the moved script in a copy](Packages.md#resolve-a-moved-scene-script). Keep the filename in a separate folder. Replace the original scene in the build profile with the copy. Add `com.unity.cinemachine` and `com.unity.splines` under **Additional source packages**. Check that the camera follows the player through the doorway. The [scene audit](../Validation/sample-audits.json) records the source before migration.

### Set up the house lights

Check the three light references on `DayCycleHandler_House` before exporting. The Editor skips missing lights. A player build calls into them and can throw a null-reference exception. The [Unity 6.7 player comparison](../Validation/house-reference67.json) and [signed Lens](../Validation/simulator/house67.json) both reproduced this in the original 1.62 component and completed the call with all three lights supplied.

The [full-game test](../Validation/simulator/harvest-walk.json) reaches harvest with callback errors. The benchmark requires a clean run on the unmodified project.

To test the complete route, work in a copy of the project.

1. Open **Farm_Outdoor** and copy `DayLightRim` and `NightLightRim` from the day cycle’s lights root. Keep their Light 2D settings and local transforms.
2. Open **House_Interior**. Paste the lights under the transform assigned to **Lights Root** on `DayCycleHandler_House`. Use the same local transforms as in the farm.
3. Assign the existing **Light Global** to **Ambient Light**. Assign the two new lights to **Sun Rim Light** and **Moon Rim Light** respectively. Keep the original day and night lights. All five references should point to distinct, enabled lights in this scene.
4. Save, reopen **MainMenu**, bake the effects and build with all four scenes. Use the same route to check harvest and inventory.

The [signed control](../Validation/simulator/assigned-scenes.json) uses the same 318 compiled game methods. Its [Simulator run](../Validation/simulator/assigned-walk.json) harvested two items with no callback exceptions. The [offline comparison](../Validation/farm-assigned.json) also checked save, reload and inventory at 60, 30 and 10 simulation steps per second and with variable timing. All 16 checkpoints landed on the same frames as in the [original run](../Validation/farm.json).

To reproduce a slow load, run `node tools/farm.mjs "$HARVEST" --assigned-lights --cold-start` on the exported project. The [stress tests](../Validation/farm-stress.json) cover a 2.15-second pause on the first outdoor frame and seven steady rates from 3 to 10 updates per second. Each run must harvest two items and reload inventory without an exception. These tests set the game clock. Measure frame rate separately on a device.

### Check appearance

The build includes five translated shader programs and 31 baked effect entries. A separate terrain check removed and restored a tile. The four restored paths matched Unity’s vertex counts. The largest vertex-to-edge distance was 0.000128 Unity units. Compare animated water, vegetation, lamps, particle noise and object order behind obstacles against Unity. Audio is off in both runs.

## Record the evidence

| Check | Evidence to keep |
| --- | --- |
| Unity import | Editor and package versions, upgraded files, entry scene and build order |
| Standalone analysis | First blocking method, affected object paths and repeated warning codes |
| Signed build | Signature result, actual bytes, texture cap, artifact hash and output mode |
| Simulator | Input sequence, observed game state, timing and any runtime faults |
| Glasses | Visual alignment, latency, thermal behavior, battery impact and reachable interactions |

Use the [validation page](https://polyspecs.dev/validation/#original-unity-projects) for the current artifact sizes and tested routes. The two 2D projects have no physical playthrough here. Source assets, project files and generated trial Lenses remain outside the downloadable SDK.
