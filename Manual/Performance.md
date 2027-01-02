# Profile a Lens and tune mesh detail

Start with a scene you can play twice in the same way. Record the number of delivered frames, the time inside the bridge, and the most expensive named operation. Change one setting and run the same actions again.

## Choose a representative interaction

Aim for **at least 30 fps in the SPECS Simulator** during normal play. At 30 fps the entire frame has about **33.3 ms**. Leave room for rendering and tracking. A short run on the Mac helps you pick a scene to optimize. The [sustained performance check](Benchmark.md) requires separate measurements on glasses.

For release, [Snap’s SPECS performance guide](https://docs.lensstudio.com/publish/performance-and-optimization/optimizing-lens-performance) recommends **45 fps** on the glasses. That gives a frame about **22.2 ms**. Use the [Lens Performance Overlay](https://docs.lensstudio.com/publish/performance-and-optimization/lens-performance-overlay) to check frame time, CPU, GPU and memory. If a run starts fast and settles around 30 fps, check the [power manager and frame factor](https://docs.lensstudio.com/publish/performance-and-optimization/device-power-management) for throttling.

1. Use one Simulator session. Let the scene load and record startup separately. Pick a repeatable action such as [swapping two gems](Projects.md#gem-hunter-match) or landing a flight.
2. Divide completed frames by elapsed wall time. For example, 300 frames in 12 seconds gives 25 fps. A 30 Hz input recording sets the timing of the controls. It cannot tell you how many frames the Simulator rendered each second.
3. Sort the intervals between consecutive frames from shortest to longest. At least 95% should take at most 33.3 ms at the 30 fps target. An average can hide stalls during a pinch or a scene change.
4. If a short run misses the budget, profile that action before attempting a long replay. Compare the same build configuration, camera, resolution and input after each change.

Check the preview frame limit before profiling. If it matches your target, [repeat the same recording at a higher limit](Projects.md#check-the-preview-limit). Keep the original measurement so you can tell how much the preview setting affects the result.

## Read the frame meter

1. Open [Updraft](https://polyspecs.dev/samples/updraft/) from the [starter](Arcade.md). Open **Tools / PolySpecs / Build and Preview** and select **Standalone game**.
2. Enable **Profile frames**. Leave **Draw gizmos** off for the first comparison. Build into a fresh folder and open the generated project in Lens Studio.
3. Let the scene settle. Watch the display at idle and during a flight. Search the Preview log for `Frame meter`. In Updraft, the named sample `Updraft.Flight` includes the movement and landing calculations.
4. Repeat the same route on SPECS. Compare the runs separately. A desktop Preview uses the Mac’s CPU and graphics stack.
5. Disable both development options before packaging. Build again and check the final signed size. The same options are available as [profileFrames](https://polyspecs.dev/api/buildoptions/#profileFrames), [drawGizmos](https://polyspecs.dev/api/buildoptions/#drawGizmos), `-polyProfileFrames true` and `-polyDrawGizmos true`.

| Reading | What it measures | How to use it |
| --- | --- | --- |
| fps | Frames processed per second over the reporting window | Look for a repeatable drop when an interaction starts |
| ms p95 | Elapsed time at the 95th percentile of the current window | Compare with the 33.3 ms budget for 30 fps |
| ms tick | Average elapsed bridge time, including scene synchronization | Compare equivalent runs on the same host |
| ms peak (log) | Longest measured tick in that window | Check scene creation, texture uploads and the first interaction |
| Steps peak | Highest interpreter work count recorded for a tick | Look for script loops and bursts of callbacks |
| Named samples | Call count and total elapsed time for the four largest labels in the logged window | Nested samples include their children. Adding them can count work twice |

The meter measures elapsed time between completed game updates, including time outside the bridge. It updates about once a second. It logs the first window and then every fifth window. The meter cannot separate GPU work, tracking or presentation. Only the tick and named samples time the bridge directly. A low tick time with a low frame rate is a reason to check render cost, the preview host and tracking separately.

## Record a gameplay window

Enable **Development / Log frame intervals** for a standalone build. Leave **Profile frames** off to keep the display clear. From a script, set [recordFrameIntervals](https://polyspecs.dev/api/buildoptions/#recordFrameIntervals) or pass `-polyRecordFrameIntervals true` to [the batch builder](Build.md).

Run the SPECS Simulator and repeat an interaction for at least 15 seconds. Save one uninterrupted log starting with `Frame intervals | begin`. For an embedded SDK, run the following command from the Unity project directory. When installing a local package from disk, use the bridge package folder you selected in Package Manager.

```sh
node Packages/com.polyspecs.bridge/Tools~/frame-times.mjs play.log \
  --simulator --skip 60 --count 300 --target 30 --require
```

- `--simulator` selects Lens Studio’s numbered Simulator messages. Omit it for a single stream of copied messages without channel labels.
- The command allows 60 intervals for startup, then measures the next 300. Choose these counts before the test. If you run out of samples, record longer. The logger writes blocks of up to 24 intervals, so the last partial block can be missing when you stop.
- `frameMs` covers total elapsed time between updates. `tickMs` covers the bridge work inside each update. Compare their medians and 95th percentiles. `slowest` gives the first slowest interval number in the original recording, starting at 1.
- `--require` exits with code 2 if the mean rate is below the target or more than 5% of intervals exceed the frame budget. It checks the original values before rounding. A missing start, gap, duplicate, clock error or incomplete requested window exits with code 1.

The [Lens clock](https://developers.snap.com/lens-studio/api/lens-scripting/documents/Global_Methods_and_Properties) supplies real time independently of game time, replay inputs and fixed physics steps. The report identifies the timer as `ns` or `ms`. Both record integer nanosecond durations. Timing messages contain only counters and durations. Keep the rest of the log private. Turn off logging for the shipping build.

## Compare two builds

Record the same route twice on the same host. Keep the camera, input, render settings and debug options consistent. Switch the order for the second pair to check whether warmup affects the result. Supply one `--baseline` file for every candidate log, in matching order.

```sh
node Packages/com.polyspecs.bridge/Tools~/frame-times.mjs \
  --simulator --skip 60 --count 240 --require \
  --baseline before-1.log --baseline before-2.log after-1.log after-2.log
```

For each pair, `delta` subtracts the baseline from the candidate. Higher `fps` is better. Lower `frameP95Ms`, `tickP95Ms` and `missedFraction` are better. A change of −0.04 in the fraction of late frames means four percentage points fewer. `medianChange` is the median of the paired differences. Check each pair for regressions. With `--require`, every candidate recording must meet both targets.

Use separate files for each uninterrupted capture. The tool checks the channel type, clock resolution and window length. It cannot tell which game, Mac or glasses produced a log. Keep those details with your recordings.

## Time ten minutes on glasses

Save a device log with frame intervals enabled. Start recording before the Lens launches. Play beyond the ten-minute mark to allow for warmup and the last block. To measure elapsed time, replace `--count` with `--seconds` and use the device log directly.

```sh
node Packages/com.polyspecs.bridge/Tools~/frame-times.mjs glasses.log \
  --skip 60 --seconds 600 --target 30 --require
```

The window begins after the first 60 intervals and keeps the entire frame that crosses 600 seconds, even during a stall. A shorter recording fails. Record each [device test](Device.md#record-useful-evidence) separately. The sustained benchmark needs a 2D game and a 3D game, each with its own ten-minute run on SPECS.

Keep the 30 fps run for the [fixed benchmark](Benchmark.md). To evaluate the same recording against Snap’s 45 fps target, rerun the command with `--target 45`. Use `--require` to apply the PolySpecs 95th percentile check at the tighter budget. The sample count can be the same even when the verdict changes. Watch for sustained drops as the glasses warm up.

### See a result on the glasses

In **Build and Preview**, use a standalone build. Open **Development**, enable **Sustained frame test** and choose **600** seconds. Use **Log frame intervals** as well for an independent check. Build and open the project in Lens Studio. Use **Preview Lens** to start a fresh session on the glasses.

The overlay waits 60 update intervals, then counts complete intervals through the one that crosses the deadline. It measures wall time on the Lens clock. It does not rely on Unity time scale, a fixed simulation rate or the frame count in a replay. It reports a bounded histogram of P95 and P99 in 1/30 ms bins. The exact number of late intervals determines the P95 check. A pause discards the current window and starts another warmup when you return.

Play for the full window. Look for **30 FPS target met**, then record the displayed average, P95 and press count. Both an average of at least 30 fps and at most 5% of intervals longer than 1/30 second are required. A low press count can flag an idle run. It cannot prove what happened in the game.

### Verify a saved result

Keep one complete local log per session, starting at launch. To compare the overlay with every interval from the same clock, run this command in a project with the embedded SDK.

```sh
node Packages/com.polyspecs.bridge/Tools~/frame-times.mjs game.log --verify-window --seconds 600 --require
```

The tool compares elapsed time, count, missed deadlines, peak and both percentile bins. It rejects mixed sessions, interrupted windows, absent records and disagreements. A failed timing target exits with status 2. Use `--window` in place of `--verify-window` to read just the displayed summary when raw logging was off. Add `--simulator` to isolate Simulator messages in a Studio log. A Simulator result stays separate from device evidence.

The overlay is optional and only available for standalone testing. Turn it and interval recording off before shipping. The duration accepts whole seconds from 15 through 3,600. Set `BuildOptions.frameTestSeconds` or pass `-polyFrameTestSeconds` to configure batch builds. Use zero to omit the overlay.

## Inspect a flight

This [Updraft recording](../Validation/simulator/intervals.json) follows two hands through a cancelled drag, a midair reset and three deliveries. It includes the first slow interval after startup and every complete log block before the finish. [Reproduce the route](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#time-an-updraft-flight) to compare a change.

The frame interval includes the bridge update. A long frame with a short update leaves time outside PolySpecs to investigate. In a [separate comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#compare-frame-pacing) after warmup, even one cube exceeded the frame budget in more than 5% of updates. Test a simple scene on the same Mac before drawing conclusions about rendering or tracking.

## Compare two players

Follow [a platformer run](Projects.md#run-the-2d-platformer) or compare [a Starter Assets jump](Animation.md#compare-a-jump) frame by frame. Check frame times separately. A matching movement can still feel slow on glasses.

Each row links to the recording for a signed standalone Lens and its Unity 6.7 macOS reference. Size is the signed package. The Simulator timings include every interval in the recorded window. **Late** counts intervals longer than 1/30 s. Check p95 and the slowest interval for stalls.

| Interaction | Size | Compared | Mean fps | Frame p95 | Slowest | Late |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Simple Multiplayer joins, ownership, teleport and respawn](../Validation/simulator/tandem.json) | 1.38 MB | 4,032 values | 28.25 | 45.38 ms | 120.90 ms | 33 / 96 |
| [On-Screen Controls, overlapping contacts and cancellation](../Validation/simulator/touchpad.json) | 1.42 MB | 1,248 values | 27.97 | 42.98 ms | 131.50 ms | 65 / 96 |
| [UI vs Game Input, aim, firing and menu focus](../Validation/simulator/turnstile.json) | 2.71 MB | 2,304 values | 27.75 | 43.88 ms | 155.96 ms | 53 / 96 |
| [Platformer run and pickup](../Validation/simulator/pines.json) | 6.97 MB | 4,880 values | 15.65 | 75.44 ms | 680.43 ms | 160 / 160 |
| [Starter Assets jump and camera](../Validation/simulator/ridgeline.json) | 5.49 MB | 13,920 values | 28.79 | 35.47 ms | 360.31 ms | 89 / 240 |
| [Space Shooter wave and score](../Validation/simulator/starlane.json) | 5.95 MB | 745 values | 24.46 | 51.37 ms | 2014.58 ms | 76 / 303 |
| [Robodash movement and dash](../Validation/simulator/crosswire.json) | 4.57 MB | 2,400 values | 8.46 | 184.24 ms | 5528.43 ms | 145 / 150 |

**Platformer run and pickup** uses a [signed 0.70 preview](Projects.md#run-the-2d-platformer). Its frame times apply to that build.

These are scripted inputs. Space Shooter loads local prefabs before firing. Robodash covers the opening movement and dash. The tests leave the rest of each game and on-device performance unverified.

### Inspect differences

These signed runs have at least one value outside the comparison limits. They are excluded from the matching tests and the [API inventory](Usage.md#signed-calls-by-area). A single frame can contain many values. The fraction measures individual fields, not the share of frames with visible differences.

| Test | Outside limits | What changed |
| --- | ---: | --- |
| [Cubemap sampling across rectangular, square and odd-sized targets](../Validation/observations/horizon.json) | 210 / 18,312 | The wide equirectangular view differs by one level in some 8-bit color channels. |
| [Custom filter materials, parameter order and nested backdrops](../Validation/observations/damask.json) | 140 / 22,008 | Custom material and backdrop composition differ by a single level in some 8-bit color channels. |
| [Tint, opacity, hue, blur and shadows on an offscreen panel](../Validation/observations/scrim.json) | 556 / 23,520 | Intermediate render targets, blur and shadow composition differ by up to two levels in an 8-bit color channel. |
| [Cinemachine Brain update modes and wheel contacts](../Validation/observations/roadster.json) | 5,575 / 7,320 | Wheel speed, tire slip, suspension and vehicle motion diverge in the two Cinemachine cars. |
| [Text generation, wrapping and scaling](../Validation/observations/imprint.json) | 65 / 19,344 | The legacy TextGenerator returns different color or auxiliary vertex fields on zero-area space quads. |
| [Particles released against and inside a solid surface](../Validation/observations/sleet.json) | 8 / 252 | Particles released near a surface can come to rest at slightly different positions. |
| [Wide navigation links and sliced path searches with both query APIs](../Validation/observations/cairns.json) | 8 / 264 | Sliced navigation searches report different node counts on some wide-link paths. |
| [Blit HDR textures through viewports and clipping rectangles. Read back the source and destination after each command buffer.](../Validation/observations/pane.json) | 57 / 7,680 | Point sampling can choose an adjacent texel at a boundary inside a fractional viewport. |
| [Nested CPU samples, shared recorder state and per-frame block counts](../Validation/observations/pendulum.json) | 38 / 322 | The Lens records named CPU samples when frame profiling is on. The unconnected Unity player leaves these markers inactive. |
| [Truncation with changing font size and letter spacing](../Validation/observations/lazuli.json) | 1 / 2,988 | One truncated label with negative letter spacing measures one pixel wider. |
| [Painter2D paths, rounded corners and vector image output](../Validation/observations/sodalite.json) | 403 / 8,848 | Coverage and color differ on some vector image edges and gradients. |
| [Idle touch frames, mouse and key releases, IME settings and invalid indices](../Validation/observations/telltale.json) | 4 / 225 | The two players report different touch capabilities with no fingers down. |
| [TextCore font creation, glyph metrics and adjustment records](../Validation/observations/topaz.json) | 1 / 85 | One glyph metric differs by a single 1/64-pixel step. |
| [Line and curve visuals with a custom interaction data provider](../Validation/observations/raylight.json) | 2 / 431 | The initial curve’s midpoint and endpoint each differ by one float step. Both line renderers and the selection reticles complete the nine phases. |
| [Ray and near-far interactors, hit points and line geometry](../Validation/observations/sunbow.json) | 1 / 834 | The near-far curve’s endpoint differs when the target is hidden. Hover, selection and release events agree. |
| [Imported and runtime vector fills, gradients and textures](../Validation/observations/cartouche.json) | 364 / 7,072 | Gradient and texture channels differ by up to two byte values in the saved and imported vector images. |
| [Parsed SVG paths, clipping and gradient sampling](../Validation/observations/stained.json) | 187 / 5,832 | Curved SVG stroke bounds, edge coverage and gradient colors can differ in vector image readback. |
| [Compute shader heatmap sampled from a render texture](../Validation/observations/furnace.json) | 52 / 1,548 | The heatmap renderer produces a one-level difference in some 8-bit color channels. |

Run `node tools/check-differences.mjs` from the repository root to see the first mismatch in each affected section. The command exits with status 1 while differences remain.

### Check individual systems

Across 342 numeric tests, 485,852 of 530,821 values were equal. The remaining values met each test’s limits. Counts include repeated observations and individual color channels. Alloy separately compares conversion results, exceptions and query output. [Reproduce the tests](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#reproduce-a-paired-player-test).

The following checks measure behavior. For timing, use the game runs above.

#### Shop progression and saved state

Follow a purchase from the counter to the saved balance. Compare the original Bagel Express economy separately from its interface.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Bagel Express recipes, shop upgrades, milestones, rewards and saved games](../Validation/simulator/orders.json) | 2.30 MB | 2,006 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) ×4, [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [PlayerPrefs value types, defaults and reloading serialized inventory](../Validation/simulator/pantry.json) | 1.08 MB | 355 values | None |
| [AssetBundle type filters, subassets, deferred loading and unloading](../Validation/simulator/lading.json) | 1.28 MB | 32 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |

#### Particle systems

Replay deterministic emitters, sample the living particles and inspect billboard geometry as the camera moves.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Particle lifetime, motion, color, recycling and replay](../Validation/simulator/firework.json) | 1.14 MB | 3,000 values | None |
| [Billboard dimensions, camera alignment, roll and stretch](../Validation/simulator/halation.json) | 1.19 MB | 5,790 values | None |
| [Legacy particle and line properties alongside current module settings](../Validation/simulator/spool.json) | 1.14 MB | 238 values | None |
| [Baked vertices, color and bounds after camera motion](../Validation/simulator/nimbus.json) | 1.22 MB | 1,023 values | [PS178](https://polyspecs.dev/diagnostics/#PS178) |
| [Pause, delay, drain and stop across a particle lifetime](../Validation/simulator/cinder.json) | 1.12 MB | 770 values | None |
| [Silent, repeating and single bursts with delayed emission](../Validation/simulator/bellows.json) | 1.11 MB | 2,380 values | None |
| [Simulation and playback rates across child emitters](../Validation/simulator/fusebox.json) | 1.12 MB | 756 values | None |
| [Manual and automatic simulation with startup delays](../Validation/simulator/primer.json) | 1.11 MB | 1,120 values | None |
| [Color over lifetime compared with the source gradient](../Validation/simulator/vellum.json) | 1.12 MB | 10,352 values | None |
| [Gradient keys, fixed interpolation, perceptual blending and color space](../Validation/simulator/gouache.json) | 1.01 MB | 11,376 values | None |

#### Render targets and panel filters

Compare individual pixels and the settings used to produce them. Open comparisons retain the full measured difference.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Cubemap sampling with point and filtered mip levels](../Validation/simulator/solstice.json) | 1.21 MB | 26,322 values | [PS489](https://polyspecs.dev/diagnostics/#PS489), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178) |
| [Inline filter parameters and mutations after assignment](../Validation/simulator/vitrine.json) | 1.59 MB | 451 values | None |
| [Stacked shadow and hue filters through stylesheet changes](../Validation/simulator/frit.json) | 1.59 MB | 326 values | None |
| [Bagel Express particle shader, material overrides, USS and three UV channels](../Validation/simulator/wisp.json) | 2.89 MB | 3,848 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS170](https://polyspecs.dev/diagnostics/#PS170) |

#### Document lifecycle and input

Move elements between live documents, change focus and follow pointer routing through transformed controls.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Panel ownership, sorting, reparenting and attachment callbacks](../Validation/simulator/bindery.json) | 1.40 MB | 240 values | None |
| [Focus and blur as controls move between documents](../Validation/simulator/galleys.json) | 1.35 MB | 182 values | None |
| [Offscreen drawing during removal, restoration and visibility changes](../Validation/simulator/frieze.json) | 1.38 MB | 768 values | None |
| [Repaint scheduling, sorting and geometry during consecutive updates](../Validation/simulator/gesso.json) | 1.40 MB | 3,552 values | None |
| [Focus, input states and transformed bounds across the hierarchy](../Validation/simulator/palisade.json) | 1.42 MB | 1,423 values | None |
| [Nested scroll views and wheel event propagation at the limits](../Validation/simulator/estuary.json) | 1.48 MB | 192 values | [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Custom ContainsPoint overrides, touch cancellation and picking through controls](../Validation/simulator/pinhole.json) | 1.71 MB | 410 values | None |
| [uGUI color transitions, interruptions and forced canvas updates](../Validation/simulator/strobe.json) | 1.18 MB | 172 values | None |

#### UI Toolkit layout and painting

Measure content, border geometry and panel vertices after layout, transform and paint changes.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Background anchors, repeats, cover and contain on changing aspect ratios](../Validation/simulator/collage.json) | 1.44 MB | 987 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Aspect ratios through flex growth, shrink, constraints and absolute positioning](../Validation/simulator/aspect.json) | 1.38 MB | 864 values | None |
| [Restoring stylesheet values after changing or resetting inline styles](../Validation/simulator/overprint.json) | 1.41 MB | 1,260 values | [PS146](https://polyspecs.dev/diagnostics/#PS146) |
| [Paint and layout invalidation after direct edits and style resets](../Validation/simulator/foil.json) | 1.43 MB | 702 values | [PS146](https://polyspecs.dev/diagnostics/#PS146) |
| [Button icon, label and action as images change size or disappear](../Validation/simulator/cameo.json) | 1.37 MB | 383 values | None |
| [Curved panel vertices and nested element transforms](../Validation/simulator/bowsprit.json) | 2.63 MB | 290 values | None |
| [World-space mesh data at different sizes and scales](../Validation/simulator/deckle.json) | 2.62 MB | 1,828 values | None |
| [Screen-space mesh data at different sizes and scales](../Validation/simulator/facing.json) | 2.62 MB | 1,828 values | None |
| [Pixel alignment and transforms at fractional panel scales](../Validation/simulator/inset.json) | 1.37 MB | 520 values | None |
| [Margins, padding, borders and content bounds after pixel alignment](../Validation/simulator/hatch.json) | 1.37 MB | 1,000 values | None |

#### Panel text and selection

Inspect line breaks and selection with the same text and font on each runtime.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [TextField cursor ranges, Unicode and paragraph selection](../Validation/simulator/penmanship.json) | 1.43 MB | 1,974 values | [PS334](https://polyspecs.dev/diagnostics/#PS334) |
| [Label selection, rendered text overrides and visibility](../Validation/simulator/leaflet.json) | 1.38 MB | 194 values | None |
| [Label measurement, wrapping, alignment and truncation with the sample font](../Validation/simulator/letterpress.json) | 3.39 MB | 669 values | None |
| [Caret positions, wrapping, scrolling and password text](../Validation/simulator/linotype.json) | 3.45 MB | 612 values | None |
| [Editable text, viewport, nested layout and padding](../Validation/simulator/typesetter.json) | 3.47 MB | 1,584 values | None |
| [Best-fit font constraints and text measurement across sizes](../Validation/simulator/slab.json) | 3.40 MB | 613 values | None |

#### Properties and compiled calls

Read typed values and check control flow, reflection metadata and guarded native calls.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Property accessors, custom attributes, indices and nested structures](../Validation/simulator/daybook.json) | 1.62 MB | 115 values | None |
| [Property bags for lists, dictionaries, sets and boxed values](../Validation/simulator/journal.json) | 1.38 MB | 77 values | None |
| [Property conversion of enums, nullable values and custom types](../Validation/simulator/shorthand.json) | 1.38 MB | 167 values | None |
| [Primitive TypeConversion limits and boxed property containers](../Validation/simulator/nominal.json) | 1.35 MB | 563 values | None |
| [Signed and unsigned arithmetic, promotion and branch comparisons](../Validation/simulator/widening.json) | 1.00 MB | 210 values | None |
| [Generic parameters, recursive constraints and variance](../Validation/simulator/parchment.json) | 1.03 MB | 141 values | None |
| [Conditional branches, evaluation order, loops and finally blocks](../Validation/simulator/polaris.json) | 1.01 MB | 29 values | None |
| [Exception filters and side effects around unavailable native imports](../Validation/simulator/barograph.json) | 0.99 MB | 9 values | [PS521](https://polyspecs.dev/diagnostics/#PS521) |

#### Tasks, cancellation and ownership

Compare the same async code across subscription, cancellation, failure, destruction and reuse.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [UniTask completion, races, failure recovery and cancellation](../Validation/simulator/broadside.json) | 1.87 MB | 43 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Asynchronous LINQ over changing offers, groups and joins](../Validation/simulator/drizzle.json) | 1.84 MB | 97 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Lazy task creation, completions, interlocked state and scheduler callbacks](../Validation/simulator/turbine.json) | 1.83 MB | 27 values | [PS338](https://polyspecs.dev/diagnostics/#PS338), [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Subscriptions, cancellation, disposal and task tracking](../Validation/simulator/heliograph.json) | 1.91 MB | 33 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [Completion sources and asynchronous enumeration through errors and closure](../Validation/simulator/telegraph.json) | 1.84 MB | 19 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Reflection over UniTask state machines and compiler-generated callbacks](../Validation/simulator/operators.json) | 1.96 MB | 14 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [Scheduled work, frame delays, timeouts and cancellation](../Validation/simulator/concert.json) | 1.42 MB | 9 values | None |
| [Reactive properties bound to a button, cancellation and destruction](../Validation/simulator/ticket.json) | 1.56 MB | 18 values | None |
| [Asynchronous prefab instantiation, parenting and cancellation](../Validation/simulator/ferry.json) | 1.40 MB | 56 values | None |
| [Deferred orders, duplicate suppression, refunds and faulted tasks](../Validation/simulator/escrow.json) | 1.11 MB | 64 values | None |
| [Exception details, serialization and closed comparison interfaces on boxed and constrained values](../Validation/simulator/recovery.json) | 1.74 MB | 97 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |

#### Requests and resource lifetime

Trace request handlers and callbacks through completion, interruption, cancellation and reuse.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [UniTask request completion, cancellation and subsequent requests](../Validation/simulator/postmark.json) | 2.02 MB | 28 values | [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [Deadlines, abort ordering, callbacks and handler disposal](../Validation/simulator/mailroom.json) | 1.88 MB | 50 values | [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [Parallel requests, cancellation and recovery with retained handlers](../Validation/simulator/satellite.json) | 2.03 MB | 35 values | [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [Scripted downloads, chunk boundaries, stream abort and response state](../Validation/simulator/pigeon.json) | 1.87 MB | 127 values | [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS337](https://polyspecs.dev/diagnostics/#PS337), [PS322](https://polyspecs.dev/diagnostics/#PS322) |
| [Handler state at abort for buffers, bundles, files, textures, audio and scripts](../Validation/simulator/packet.json) | 2.22 MB | 98 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS337](https://polyspecs.dev/diagnostics/#PS337), [PS322](https://polyspecs.dev/diagnostics/#PS322) |
| [Resources, archive loading, cancellation and downloaded asset access](../Validation/simulator/itinerary.json) | 2.19 MB | 92 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS337](https://polyspecs.dev/diagnostics/#PS337) |

#### Reflection and diagnostics

Inspect retained player members, generic type handles, method locations and managed exception frames.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Runtime handles, generic definitions, function identity and type lookup](../Validation/simulator/permit.json) | 1.13 MB | 91 values | None |
| [Module tokens for types, fields and methods, including invalid lookups](../Validation/simulator/gazette.json) | 1.07 MB | 76 values | None |
| [Stack frames, nested calls, rethrows and dispatch](../Validation/simulator/logbook.json) | 1.08 MB | 217 values | None |
| [Stack traces across UniTask and retained state machines](../Validation/simulator/tower.json) | 2.11 MB | 35 values | [PS338](https://polyspecs.dev/diagnostics/#PS338), [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS356](https://polyspecs.dev/diagnostics/#PS356), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [Thread stacks, scopes, constructor names and source positions](../Validation/simulator/nocturne.json) | 1.75 MB | 80 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [Nested type visibility, member flags and inherited access](../Validation/simulator/repository.json) | 1.06 MB | 445 values | None |
| [Runtime nested types, arrays and closed generic arguments](../Validation/simulator/monastery.json) | 1.06 MB | 182 values | None |
| [Qualified nested names and case-insensitive lookup](../Validation/simulator/watch.json) | 1.09 MB | 37 values | None |
| [Nested generic types with name, visibility and inheritance checks](../Validation/simulator/emblem.json) | 1.04 MB | 82 values | None |

#### Equality, ordering and buffers

Compare scalar, struct and boxed keys through generic and erased interfaces. Check overlapping reads and writes.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Primitive equality, signed values, flags and enum keys](../Validation/simulator/almanac.json) | 1.13 MB | 435 values | None |
| [Comparable keys, nullable values, sorting and delegates](../Validation/simulator/borough.json) | 1.12 MB | 125 values | None |
| [Scalar and tuple keys through typed and untyped collections](../Validation/simulator/turntable.json) | 1.28 MB | 209 values | None |
| [Asynchronous sequences of durations, tickets, prices and identifiers](../Validation/simulator/shuttle.json) | 1.84 MB | 188 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Synchronous sequences over the same keys and values](../Validation/simulator/express.json) | 1.21 MB | 188 values | None |
| [Nested value types, copies and hash consistency](../Validation/simulator/satchel.json) | 1.09 MB | 204 values | None |
| [Equality and hashing for Unity vectors, colors and points](../Validation/simulator/cartography.json) | 1.08 MB | 324 values | None |
| [Typed and boxed value keys, nested references and nullables](../Validation/simulator/billfold.json) | 1.15 MB | 340 values | None |
| [Asynchronous selection with Unity value comparers](../Validation/simulator/shore.json) | 1.77 MB | 144 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Span copying, overlapping writes and structured records](../Validation/simulator/parcel.json) | 1.10 MB | 252 values | None |
| [Read-only span overlap, offsets, empty spans and misalignment](../Validation/simulator/alignment.json) | 1.05 MB | 127 values | None |

#### Collection views and property paths

Edit lists through their backing collections, view controllers and property bags. Inspect which writes propagate.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Collection change notifications for insert, replace, move and reentrant edits](../Validation/simulator/notice.json) | 1.06 MB | 111 values | None |
| [Dictionary views, key changes, enumeration and invalid updates](../Validation/simulator/wallet.json) | 1.11 MB | 27 values | None |
| [Generic and boxed access to custom list implementations](../Validation/simulator/cupboard.json) | 1.05 MB | 36 values | None |
| [Observable collections and read-only views with listeners](../Validation/simulator/stand.json) | 1.10 MB | 25 values | None |
| [Property bag registration, collection resizing and item access by path](../Validation/simulator/inventory.json) | 1.42 MB | 39 values | None |
| [Paths into custom lists, including missing items and invalid indices](../Validation/simulator/taglist.json) | 1.39 MB | 28 values | None |
| [Sorted dictionaries and set operations through property bags](../Validation/simulator/catalogue.json) | 1.41 MB | 46 values | None |
| [ListView reordering, expansion and live collection changes](../Validation/simulator/roster.json) | 1.40 MB | 205 values | None |
| [Nested ListView data, reset and replacement notifications](../Validation/simulator/casework.json) | 1.55 MB | 35 values | None |
| [ListView through an untyped collection and fixed-size views](../Validation/simulator/bazaar.json) | 1.38 MB | 15 values | None |
| [BindingList edits and notifications from item properties](../Validation/simulator/press.json) | 2.17 MB | 40 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [Dictionary paths with case-sensitive and case-insensitive keys](../Validation/simulator/bookcase.json) | 1.43 MB | 55 values | None |
| [Nested collection traversal, reference retention and typed keys](../Validation/simulator/baskets.json) | 1.41 MB | 35 values | None |
| [PropertyPath text, keys, indices, names and structural equality](../Validation/simulator/docket.json) | 1.33 MB | 53 values | None |
| [Indexed and typed property access through erased interfaces](../Validation/simulator/till.json) | 1.54 MB | 170 values | None |
| [Custom property access, read-only values and invalid writes](../Validation/simulator/turnkey.json) | 1.35 MB | 97 values | None |
| [Boxed and nested structure writeback through read-only parents](../Validation/simulator/vault.json) | 1.40 MB | 42 values | None |

#### Behaviour and canvas scheduling

Check the order of callbacks before measuring the resulting UI state.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Execution order from script metadata during creation and reactivation](../Validation/simulator/broadcast.json) | 1.00 MB | 44 values | None |
| [Canvas rebuild scheduling for native and custom ICanvasElement implementations](../Validation/simulator/studio.json) | 1.16 MB | 59 values | None |
| [Selectable lifecycle with inherited, overridden and suppressed callbacks](../Validation/simulator/chime.json) | 1.19 MB | 94 values | None |

#### TextMesh Pro and game UI

Use the installed packages in new scenes. Compare the rendered text data, font selection and control state.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Damage Numbers Pro amounts, digit meshes, pooling and reuse](../Validation/simulator/revive.json) | 3.42 MB | 34 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [TextMesh Pro markup, material targets and rotated geometry](../Validation/simulator/ribbon.json) | 3.07 MB | 81 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [TextMesh Pro score changes, tint and alpha](../Validation/simulator/podium.json) | 3.07 MB | 95 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [TextMesh Pro keyboard ownership, in-place typing, validation, value changes and clearing](../Validation/simulator/keynote.json) | 3.43 MB | 21 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS324](https://polyspecs.dev/diagnostics/#PS324), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS337](https://polyspecs.dev/diagnostics/#PS337), [PS334](https://polyspecs.dev/diagnostics/#PS334), [PS336](https://polyspecs.dev/diagnostics/#PS336), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Font fallback, mixed text, masking and restoration](../Validation/simulator/watermark.json) | 3.10 MB | 148 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Dynamic font atlas population, additional pages and reuse](../Validation/simulator/magazine.json) | 2.24 MB | 170 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Nested masks, canvas hierarchy and layer changes](../Validation/simulator/scenery.json) | 1.32 MB | 14 values | None |
| [Font families, collection face selection and missing glyphs](../Validation/simulator/lexicon.json) | 2.30 MB | 11 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [Font fallback, submesh materials and glyph geometry on reentry](../Validation/simulator/typecase.json) | 3.98 MB | 72 values | [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Dropdown labels, multiple choices, cancellation, reset and reopening](../Validation/simulator/orchard.json) | 3.18 MB | 205 values | [PS335](https://polyspecs.dev/diagnostics/#PS335), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS153](https://polyspecs.dev/diagnostics/#PS153) |

#### Animation, IK and tweens

Run the original package code with deterministic scene changes and compare the resulting poses and callback order.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Final IK aiming, target changes and release](../Validation/simulator/zenith.json) | 1.28 MB | 114 values | None |
| [Final IK grounding with ray and capsule probes across a ramp and an edge](../Validation/simulator/footbridge.json) | 2.09 MB | 260 values | None |
| [DOTween and UniTask startup, callback order and cancellation](../Validation/simulator/sundial.json) | 2.97 MB | 37 values | [PS355](https://polyspecs.dev/diagnostics/#PS355), [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Camera field of view, tween progress and disposal](../Validation/simulator/ballast.json) | 2.90 MB | 30 values | None |
| [Damage Numbers Pro, TextMesh Pro and DOTween reuse and cancellation](../Validation/simulator/fanfare.json) | 5.02 MB | 38 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [DOTween rigidbody motion in 2D and 3D through restart and completion](../Validation/simulator/gyrostat.json) | 2.76 MB | 241 values | None |

#### Devices and input events

The Input System samples consume recorded device input. A successful replay covers the control path. Hardware availability is separate.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Gamepad controls in Input System Visualizers](../Validation/simulator/gauges.json) | 1.63 MB | 4,608 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Pen position, pressure and tilt in Visualizers](../Validation/simulator/stylus.json) | 1.62 MB | 3,008 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Mouse controls in Visualizers](../Validation/simulator/needle.json) | 1.62 MB | 2,240 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Action values and gamepad events in Visualizers](../Validation/simulator/keylight.json) | 2.15 MB | 1,792 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Unity Remote touch and session events](../Validation/simulator/quiver.json) | 1.95 MB | 480 values | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS510](https://polyspecs.dev/diagnostics/#PS510), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Input remoting, custom layouts and subscriptions](../Validation/simulator/longbow.json) | 1.72 MB | 336 values | None |
| [Gamepad discovery, changes and removal](../Validation/simulator/octave.json) | 1.34 MB | 1,818 values | None |
| [Sensors, screen orientation and device resets](../Validation/simulator/sextant.json) | 1.32 MB | 397 values | [PS509](https://polyspecs.dev/diagnostics/#PS509), [PS510](https://polyspecs.dev/diagnostics/#PS510) |
| [XR input subsystem discovery and lifecycle](../Validation/simulator/bearing.json) | 1.07 MB | 288 values | [PS344](https://polyspecs.dev/diagnostics/#PS344), [PS511](https://polyspecs.dev/diagnostics/#PS511) |
| [Unity XR Interaction Simulator. Dual controllers, head pose, controller to hand transitions, joints, pinch, poke and grab.](../Validation/simulator/trident.json) | 6.20 MB | 4,239 values | [PS110](https://polyspecs.dev/diagnostics/#PS110) |

#### Textures and camera output

Use these checks to separate asset import and lighting from command ordering and camera output.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Texture defaults, samplers and sprite UVs](../Validation/simulator/trellis.json) | 1.18 MB | 2,041 values | [PS489](https://polyspecs.dev/diagnostics/#PS489), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS340](https://polyspecs.dev/diagnostics/#PS340) |
| [LOD groups, renderer ownership and forced levels](../Validation/simulator/portico.json) | 1.40 MB | 695 values | [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Material channels and shader changes](../Validation/simulator/glaze.json) | 1.22 MB | 3,225 values | [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Lights, masks and probe arrays](../Validation/simulator/hearth.json) | 1.20 MB | 3,324 values | [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS496](https://polyspecs.dev/diagnostics/#PS496), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS501](https://polyspecs.dev/diagnostics/#PS501), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Sky, reflection and ambient lighting](../Validation/simulator/daybreak.json) | 1.14 MB | 642 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS441](https://polyspecs.dev/diagnostics/#PS441), [PS498](https://polyspecs.dev/diagnostics/#PS498), [PS451](https://polyspecs.dev/diagnostics/#PS451), [PS345](https://polyspecs.dev/diagnostics/#PS345), [PS103](https://polyspecs.dev/diagnostics/#PS103) ×4, [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Texture conversion, projection and mip lifetime](../Validation/simulator/panorama.json) | 1.23 MB | 11,591 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178) |
| [Forward lighting and volume profiles](../Validation/simulator/atrium.json) | 1.27 MB | 2,541 values | [PS489](https://polyspecs.dev/diagnostics/#PS489), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS500](https://polyspecs.dev/diagnostics/#PS500), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Immediate drawing and texture clipping](../Validation/simulator/chalk.json) | 1.16 MB | 1,539 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS497](https://polyspecs.dev/diagnostics/#PS497), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |

#### Render commands and effects

Compare the output of a command sequence at the point where a game reads it.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Buffer copies and vertex data](../Validation/simulator/cartridge.json) | 1.16 MB | 268 values | [PS182](https://polyspecs.dev/diagnostics/#PS182) |
| [Scissor rectangles, blits and command state](../Validation/simulator/cutout.json) | 1.19 MB | 8,492 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS193](https://polyspecs.dev/diagnostics/#PS193), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Indexed, procedural and indirect draws](../Validation/simulator/stipple.json) | 1.32 MB | 5,957 values | [PS504](https://polyspecs.dev/diagnostics/#PS504), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS193](https://polyspecs.dev/diagnostics/#PS193), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS180](https://polyspecs.dev/diagnostics/#PS180), [PS103](https://polyspecs.dev/diagnostics/#PS103) ×2, [PS347](https://polyspecs.dev/diagnostics/#PS347) |
| [Batched and repeated mesh submission](../Validation/simulator/quilt.json) | 1.12 MB | 4,360 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Ribbon materials, lighting and trail coordinates](../Validation/simulator/laces.json) | 1.16 MB | 4,770 values | [PS113](https://polyspecs.dev/diagnostics/#PS113) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Gem Hunter effect pooling and spawners](../Validation/simulator/bubbles.json) | 1.53 MB | 706 values | [PS514](https://polyspecs.dev/diagnostics/#PS514) ×3, [PS155](https://polyspecs.dev/diagnostics/#PS155) ×4, [PS154](https://polyspecs.dev/diagnostics/#PS154), [PS499](https://polyspecs.dev/diagnostics/#PS499) |

#### Animation and camera motion

Check frame order, animation samples and graph lifetime independently.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Scripted Playable graphs and callbacks](../Validation/simulator/overture.json) | 1.01 MB | 4,771 values | None |
| [Timeline customization, animated properties and seeks](../Validation/simulator/andante.json) | 3.18 MB | 504 values | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS139](https://polyspecs.dev/diagnostics/#PS139) ×2, [PS324](https://polyspecs.dev/diagnostics/#PS324), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Timeline edits and graph rebuilds](../Validation/simulator/montage.json) | 1.25 MB | 6,560 values | [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Humanoid root and target matching](../Validation/simulator/footing.json) | 1.26 MB | 9,296 values | [PS516](https://polyspecs.dev/diagnostics/#PS516), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Animator recording, seeking and playback](../Validation/simulator/rewind.json) | 1.11 MB | 1,335 values | [PS517](https://polyspecs.dev/diagnostics/#PS517), [PS452](https://polyspecs.dev/diagnostics/#PS452) |

#### Player UI and tracking

Follow UI state from layout to rendered samples. Image tracking uses controlled marker poses.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Unity Royale title, menu and settings](../Validation/simulator/coronet.json) | 3.89 MB | 225 values | [PS146](https://polyspecs.dev/diagnostics/#PS146) ×2, [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS340](https://polyspecs.dev/diagnostics/#PS340) |
| [UI Toolkit Shader Graphs and rendered colors](../Validation/simulator/pigment.json) | 2.16 MB | 2,886 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS170](https://polyspecs.dev/diagnostics/#PS170) ×22, [PS519](https://polyspecs.dev/diagnostics/#PS519) |
| [Layout priorities and bounded sizing](../Validation/simulator/kiosk.json) | 1.43 MB | 348 values | None |
| [AR Foundation manager and tracked image events](../Validation/simulator/marquee.json) | 1.10 MB | 1,076 values | [PS507](https://polyspecs.dev/diagnostics/#PS507), [PS452](https://polyspecs.dev/diagnostics/#PS452) |

#### Code and memory

Use the desktop measurements to check compiler, data layout and lifetime behavior.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Value types, references and pointer aliases](../Validation/simulator/caliper.json) | 1.08 MB | 356 values | None |
| [CPU profiler categories and sampler lifetime](../Validation/simulator/metronome.json) | 1.29 MB | 931 values | [PS182](https://polyspecs.dev/diagnostics/#PS182) |
| [Object identity and destroyed references](../Validation/simulator/vestige.json) | 1.04 MB | 1,696 values | None |
| [Binary text assets, encoding and native views](../Validation/simulator/octets.json) | 1.24 MB | 350 values | None |
| [Job dispatch and native container ownership](../Validation/simulator/waybill.json) | 1.09 MB | 2,164 values | None |

#### Particle data and trails

Inspect the values behind a particle effect. Compare stream layout and baked textures separately from simulation timing.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Particle emission, state snapshots and per-particle stream values](../Validation/simulator/vapor.json) | 2.31 MB | 485 values | None |
| [Dependent particle jobs and uneven batches](../Validation/simulator/spindrift.json) | 1.19 MB | 155 values | None |
| [Ring buffer playback, simulation spaces and particle lifetimes](../Validation/simulator/cirrus.json) | 2.27 MB | 228 values | [PS173](https://polyspecs.dev/diagnostics/#PS173) |
| [Particle texture layouts and active vertex streams](../Validation/simulator/mica.json) | 1.23 MB | 1,330 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Shape transforms, emission controls, curves and spread](../Validation/simulator/strata.json) | 1.24 MB | 604 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Baked trail vertices, texture capacity and index data](../Validation/simulator/rivulet.json) | 1.19 MB | 2,304 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |

#### Particle collisions

Set the raycast budget, change colliders and compare the next simulation steps. The samples record contacts and particle movement alongside the collision settings.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Collision quality, raycast limits and particle spacing](../Validation/simulator/caldera.json) | 2.24 MB | 1,248 values | None |
| [Automatic and manual simulation at different particle speeds](../Validation/simulator/geyser.json) | 2.24 MB | 936 values | None |
| [Cached surface hits across frames, quality changes and voxel sizes](../Validation/simulator/glacier.json) | 2.24 MB | 2,880 values | None |
| [Partial raycast batches and a moving collision surface](../Validation/simulator/flurry.json) | 2.24 MB | 816 values | None |
| [Dense and dispersed particles under three collision quality levels](../Validation/simulator/snowline.json) | 2.22 MB | 288 values | None |
| [Cached contacts after collider, layer and emitter changes](../Validation/simulator/downpour.json) | 2.25 MB | 816 values | None |
| [Raycast allocation between simultaneous emitters](../Validation/simulator/squall.json) | 2.24 MB | 1,088 values | None |

#### Mesh construction and spatial data

Compare vertex streams, submesh ranges and the lifecycle of AR managers. Mesh and point cloud tests run without a reconstructed room. Test live geometry on glasses.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Mesh topology, base vertices and index ranges](../Validation/simulator/opal.json) | 1.09 MB | 239 values | None |
| [Vertex buffer layout, attribute offsets, UV channels and colors](../Validation/simulator/schist.json) | 1.14 MB | 421 values | None |
| [Writable MeshData, interleaved buffers and snapshot ownership](../Validation/simulator/gneiss.json) | 1.15 MB | 1,827 values | None |
| [Packed mesh streams, indices and submesh bounds](../Validation/simulator/marl.json) | 1.14 MB | 1,830 values | None |
| [XR mesh identity, change states and transforms](../Validation/simulator/basalt.json) | 1.26 MB | 74 values | None |
| [AR mesh manager settings, prefab binding and shutdown](../Validation/simulator/tuff.json) | 1.30 MB | 42 values | [PS523](https://polyspecs.dev/diagnostics/#PS523), [PS511](https://polyspecs.dev/diagnostics/#PS511) |
| [AR point cloud identifiers, changes and manager lifecycle](../Validation/simulator/chert.json) | 1.28 MB | 58 values | [PS524](https://polyspecs.dev/diagnostics/#PS524) |

#### Bodies and navigation

Observe joint responses and the paths between disconnected islands. The navigation tests include path corners and the work done by each search.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Layer masks and collision filtering](../Validation/simulator/shale.json) | 1.30 MB | 164 values | None |
| [Physics defaults, accumulated forces and body integration](../Validation/simulator/talc.json) | 2.05 MB | 166 values | None |
| [Hinge and target joint motion under changing spring settings](../Validation/simulator/windlass.json) | 1.26 MB | 1,296 values | None |
| [Runtime landing meshes, crossing direction, area masks and courier stops](../Validation/simulator/towpath.json) | 1.39 MB | 227 values | None |
| [Link entry and exit portals, reverse queries and path slices through both navigation APIs](../Validation/simulator/causeway.json) | 1.27 MB | 768 values | None |

#### Rendering settings and texture data

Set render queues, layers and shader passes. Compare the resulting state, then read pixels back after texture transfers and JPEG round trips.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Single, dual and four-channel floating-point render targets](../Validation/simulator/gamut.json) | 1.18 MB | 2,526 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Cube map sampling, mip selection and floating-point readback](../Validation/simulator/latitudes.json) | 1.21 MB | 15,232 values | [PS489](https://polyspecs.dev/diagnostics/#PS489), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178) |
| [Shader lookup through static fields and material properties](../Validation/simulator/lacquer.json) | 1.13 MB | 797 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS182](https://polyspecs.dev/diagnostics/#PS182) |
| [PNG and EXR images encoded from arrays and native buffers](../Validation/simulator/emulsion.json) | 1.35 MB | 3,120 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [JPEG round trips at multiple quality settings through three encoding APIs](../Validation/simulator/halftone.json) | 1.35 MB | 4,031 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Filter queues and sorting layers, copy drawing and stencil state and reject invalid shader slots](../Validation/simulator/gaffer.json) | 1.14 MB | 1,308 values | None |
| [Allocate, resize and reuse URP render targets. Compare object identity, dimensions, scaling, sampling and mip settings.](../Validation/simulator/sash.json) | 1.35 MB | 1,360 values | [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS178](https://polyspecs.dev/diagnostics/#PS178) |
| [Read back scalar and array uniforms across material copies and renderer property blocks](../Validation/simulator/merino.json) | 1.23 MB | 2,124 values | None |
| [Check global shader values across repeated writes, list reads and array snapshots](../Validation/simulator/jersey.json) | 1.23 MB | 816 values | None |
| [Check fractional mip selection and half-float rounding on independent HDR mip levels.](../Validation/simulator/twill.json) | 1.32 MB | 3,120 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS193](https://polyspecs.dev/diagnostics/#PS193), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178) |

#### Playback and data movement

Check graph callbacks, animation layers and scheduled audio. The job tests inspect the data after dependencies complete.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Playable graph traversal, evaluation and stop callbacks](../Validation/simulator/signalbox.json) | 1.03 MB | 1,848 values | None |
| [Controller playback, triggers, mixer layers and additive animation](../Validation/simulator/marionette.json) | 1.08 MB | 760 values | None |
| [Audio scheduling, pause and playback position](../Validation/simulator/rest.json) | 1.17 MB | 1,246 values | [PS372](https://polyspecs.dev/diagnostics/#PS372) |
| [Parallel transform jobs, parent space and read-only scheduling](../Validation/simulator/convoy.json) | 1.18 MB | 1,836 values | None |
| [A bounded flight history with linked-list removal and path drawing](../Validation/simulator/flightpath.json) | 1.11 MB | 697 values | None |
| [Shared static storage, raw memory and element references](../Validation/simulator/strides.json) | 1.03 MB | 360 values | None |
| [Job output through native queues, arrays and hash maps](../Validation/simulator/canals.json) | 1.06 MB | 1,152 values | None |

#### Panel layout and input

Read back both layout and resolved style after changing text, scale or control state. Input tests use isolated devices or idle frames.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Wrapping, axis reversal, margins and absolute positioning](../Validation/simulator/rutile.json) | 1.54 MB | 1,584 values | None |
| [Percentage offsets and line alignment under reversed wrapping](../Validation/simulator/tourmaline.json) | 1.54 MB | 1,584 values | None |
| [Inline style values and layout changes on inventory cells](../Validation/simulator/agate.json) | 1.55 MB | 1,560 values | None |
| [Panel track sizes, spacing and resolved lengths](../Validation/simulator/onyx.json) | 1.60 MB | 2,535 values | None |
| [Animation and transition lists, timing and easing](../Validation/simulator/quartz.json) | 1.43 MB | 489 values | None |
| [Measuring cropped text and positioning an ellipsis](../Validation/simulator/graphite.json) | 3.52 MB | 2,988 values | None |
| [Text overflow in narrow controls](../Validation/simulator/jade.json) | 3.52 MB | 623 values | None |
| [Value animations, easing and completion callbacks](../Validation/simulator/zircon.json) | 1.36 MB | 128 values | None |
| [uGUI scroll events, masking and custom geometry](../Validation/simulator/jasper.json) | 1.41 MB | 175 values | [PS334](https://polyspecs.dev/diagnostics/#PS334), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Input System devices, binding masks and interactive rebinding](../Validation/simulator/hotkeys.json) | 1.49 MB | 1,097 values | [PS334](https://polyspecs.dev/diagnostics/#PS334) |
| [UI Toolkit control state, events and keyboard focus](../Validation/simulator/calcite.json) | 1.48 MB | 612 values | None |
| [Panel scaling across reference and fallback DPI values](../Validation/simulator/fluorite.json) | 1.37 MB | 525 values | None |
| [Dragging a card, moving a pointer manipulator and losing capture during a drop](../Validation/simulator/magnet.json) | 1.69 MB | 392 values | None |
| [Caret positions and selection across clipped labels, alignment, spacing and ellipsis placement](../Validation/simulator/heliodor.json) | 3.52 MB | 2,232 values | None |
| [Measure repeated spaces, negative tracking, bold text and insertion points in a label.](../Validation/simulator/citrine.json) | 3.51 MB | 4,144 values | None |

#### Library calls and managed types

Trace complete call paths through installed packages, font data and event handlers. A matching path describes only the operations recorded by the test.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Final IK interaction events, animation curves and controller state](../Validation/simulator/flint.json) | 1.14 MB | 59 values | None |
| [UniTask player loop scheduling and formatted output](../Validation/simulator/garnet.json) | 1.54 MB | 129 values | [PS356](https://polyspecs.dev/diagnostics/#PS356) |
| [Damage Numbers Pro label rendering, hiding and cancellation](../Validation/simulator/cobalt.json) | 1.13 MB | 52 values | [PS326](https://polyspecs.dev/diagnostics/#PS326) |
| [UniTask subscriptions, cancellation and TextMesh Pro input](../Validation/simulator/obsidian.json) | 3.52 MB | 34 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS324](https://polyspecs.dev/diagnostics/#PS324), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS337](https://polyspecs.dev/diagnostics/#PS337), [PS334](https://polyspecs.dev/diagnostics/#PS334), [PS336](https://polyspecs.dev/diagnostics/#PS336), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Material and UI tweens with DOTween and UniTask](../Validation/simulator/beryl.json) | 2.91 MB | 129 values | None |
| [Damage Numbers Pro label reuse with a runtime font asset](../Validation/simulator/amber.json) | 3.48 MB | 49 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS326](https://polyspecs.dev/diagnostics/#PS326) |
| [RootMotion rotation helpers, shader matrices and property blocks](../Validation/simulator/peridot.json) | 1.12 MB | 3,230 values | None |
| [Event registration, removal and keyboard input](../Validation/simulator/spinel.json) | 3.44 MB | 42 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS324](https://polyspecs.dev/diagnostics/#PS324), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS337](https://polyspecs.dev/diagnostics/#PS337), [PS334](https://polyspecs.dev/diagnostics/#PS334), [PS336](https://polyspecs.dev/diagnostics/#PS336), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Virtual method groups, delegate equality and hashed collections](../Validation/simulator/malachite.json) | 1.10 MB | 124 values | None |
| [Text round trips with unpaired UTF-16 surrogates](../Validation/simulator/feldspar.json) | 1.09 MB | 27 values | None |
| [TextMesh Pro keyboard editing with player-specific compilation](../Validation/simulator/palmtop.json) | 3.43 MB | 36 values | [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS324](https://polyspecs.dev/diagnostics/#PS324), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS337](https://polyspecs.dev/diagnostics/#PS337), [PS334](https://polyspecs.dev/diagnostics/#PS334), [PS336](https://polyspecs.dev/diagnostics/#PS336), [PS231](https://polyspecs.dev/diagnostics/#PS231) |

#### Input devices and events

Trace a control from raw state to a gameplay command. These recordings use virtual devices. No controller vibrates.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Bit ranges, signed samples and offsets inside an input event](../Validation/simulator/vernier.json) | 1.57 MB | 159 values | None |
| [Device discovery, suspension, synchronization and reset](../Validation/simulator/transducer.json) | 1.37 MB | 63 values | None |
| [Keyboard text composition and sensor sampling commands](../Validation/simulator/conductor.json) | 1.69 MB | 27 values | [PS510](https://polyspecs.dev/diagnostics/#PS510), [PS334](https://polyspecs.dev/diagnostics/#PS334) |
| [Command handlers and rumble across two virtual controllers](../Validation/simulator/dynamo.json) | 1.45 MB | 109 values | None |
| [UI button listeners and DualShock motor commands](../Validation/simulator/amplifier.json) | 1.48 MB | 53 values | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS370](https://polyspecs.dev/diagnostics/#PS370) |
| [A registered device layout, composite actions and previous input values](../Validation/simulator/feeder.json) | 1.45 MB | 100 values | None |
| [Player pairing, independent actions and device reconnection](../Validation/simulator/troupe.json) | 1.42 MB | 70 values | None |
| [Custom device callbacks and remapped state events](../Validation/simulator/rotor.json) | 1.41 MB | 32 values | None |

#### XR hands and locomotion

Follow a press, a ray or a change of movement mode through XRI. The input is recorded or generated and does not measure optical hand tracking.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Left and right XR hand devices, pressure thresholds and tracking loss](../Validation/simulator/glissade.json) | 1.47 MB | 245 values | None |
| [XRI button and value readers, action ownership and overrides](../Validation/simulator/arpeggio.json) | 1.39 MB | 105 values | None |
| [Two-hand rotation, vector projection and scale ratios](../Validation/simulator/protractor.json) | 1.04 MB | 314 values | None |
| [Hover, selection, reticle transforms and renderer emission](../Validation/simulator/chromatic.json) | 3.54 MB | 372 values | [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Button travel and release using the XR Examples poke affordance](../Validation/simulator/spinet.json) | 3.43 MB | 1,730 values | None |
| [Focus meshes and teleport affordances from XR Examples](../Validation/simulator/diptych.json) | 3.57 MB | 640 values | [PS405](https://polyspecs.dev/diagnostics/#PS405) ×2 |
| [Locomotion and action ownership from XR Examples](../Validation/simulator/treadle.json) | 3.47 MB | 1,248 values | [PS405](https://polyspecs.dev/diagnostics/#PS405) ×2 |

#### Touch and AR input

Compare gestures and display coordinates. Camera data stays off during these checks. Live camera access needs a separate device test.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Page swipes, child taps, vertical scrolling and pointer capture](../Validation/simulator/slideway.json) | 1.92 MB | 828 values | None |
| [XRI touchscreen gestures, controller reconnection and ray pose](../Validation/simulator/lodestar.json) | 3.99 MB | 2,532 values | [PS405](https://polyspecs.dev/diagnostics/#PS405), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS476](https://polyspecs.dev/diagnostics/#PS476), [PS475](https://polyspecs.dev/diagnostics/#PS475), [PS329](https://polyspecs.dev/diagnostics/#PS329) |
| [AR Starter Assets plane shader, texture tiling and edge fade](../Validation/simulator/calico.json) | 1.23 MB | 696 values | [PS170](https://polyspecs.dev/diagnostics/#PS170), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS329](https://polyspecs.dev/diagnostics/#PS329) |
| [AR camera settings, frame data and CPU image parameters](../Validation/simulator/silverplate.json) | 1.19 MB | 67 values | [PS526](https://polyspecs.dev/diagnostics/#PS526) |
| [WebCamTexture constructors and camera preferences before playback](../Validation/simulator/sunplate.json) | 1.17 MB | 63 values | [PS526](https://polyspecs.dev/diagnostics/#PS526) |

#### UI Toolkit navigation

Try the menus and controls used in settings panels and inventories. Inspect the active control, layout and event order separately.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Tab selection, keyboard focus and button group changes](../Validation/simulator/cabinet.json) | 1.79 MB | 970 values | None |
| [List drag thresholds, drop targets and selection](../Validation/simulator/rucksack.json) | 1.60 MB | 263 values | [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Split panes, collapsible controls and help links](../Validation/simulator/jointer.json) | 1.45 MB | 244 values | None |
| [Nested documents, reparenting and panel order](../Validation/simulator/marquetry.json) | 1.42 MB | 710 values | None |
| [Grouped controls and foldout state in a loadout menu](../Validation/simulator/fanlight.json) | 1.45 MB | 319 values | None |
| [Panel menu actions, navigation, disabled items and cancellation](../Validation/simulator/dovetail.json) | 3.63 MB | 85 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |

#### Localization and assets

Inspect how a language change reaches text, images and custom metadata. The fixtures use local tables.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Locale selection, row and column variants and metadata](../Validation/simulator/dialect.json) | 2.29 MB | 121 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) ×4, [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [Localized assets, async loads and change notifications](../Validation/simulator/swatchbook.json) | 2.32 MB | 94 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) ×4, [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [Shared keys, entry IDs and live table edits](../Validation/simulator/glossary.json) | 2.30 MB | 62 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) ×4, [PS337](https://polyspecs.dev/diagnostics/#PS337) |
| [Text, textures, sprites and collection bindings in UI Toolkit](../Validation/simulator/bookplate.json) | 2.40 MB | 69 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) ×4, [PS337](https://polyspecs.dev/diagnostics/#PS337) |

#### Canvas and type

Compare a projected UI rectangle, the vertices behind a button and the geometry of text across scales.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Screen rectangles, canvas vertices, material slots and UV channels](../Validation/simulator/platen.json) | 1.32 MB | 299 values | None |
| [Immediate mode layout, text measurements and control edges](../Validation/simulator/broadsheet.json) | 1.25 MB | 790 values | [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [TextCore font loading, glyph metrics and atlas pages](../Validation/simulator/specimen.json) | 2.33 MB | 1,190 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |

#### Vectors and images

Compare geometry and sampled pixels separately. Image reads cover specific points in each shape.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Vector paths, tessellation, sprite geometry and mesh UVs](../Validation/simulator/brass.json) | 1.90 MB | 4,040 values | [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [Custom material properties, texture sampling and blit output](../Validation/simulator/indigo.json) | 1.25 MB | 96 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS193](https://polyspecs.dev/diagnostics/#PS193) ×2, [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS179](https://polyspecs.dev/diagnostics/#PS179) |

#### Universal Render Pipeline

Compare pass order and read back rendered buffers. The Render Graph cases use Unity sample features and shaders.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Camera render callbacks and pass lifetime](../Validation/simulator/impasto.json) | 1.22 MB | 35 values | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Full Screen Pass material and exposure changes](../Validation/simulator/verdigris.json) | 1.30 MB | 582 values | [PS193](https://polyspecs.dev/diagnostics/#PS193), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Render Graph compute buffer dispatch and readback](../Validation/simulator/tessera.json) | 1.91 MB | 80 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS347](https://polyspecs.dev/diagnostics/#PS347) |
| [Framebuffer fetch and color attachments](../Validation/simulator/groundglass.json) | 1.31 MB | 388 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS193](https://polyspecs.dev/diagnostics/#PS193) |
| [Multiple render targets and independent color channels](../Validation/simulator/trichrome.json) | 1.38 MB | 1,164 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS193](https://polyspecs.dev/diagnostics/#PS193), [PS182](https://polyspecs.dev/diagnostics/#PS182) |
| [Renderer lists and layer visibility](../Validation/simulator/silkscreen.json) | 1.36 MB | 1,164 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS193](https://polyspecs.dev/diagnostics/#PS193) |
| [Custom culling and color output](../Validation/simulator/matte.json) | 1.35 MB | 1,164 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499) |

#### Scene visibility

Inspect the data a render pass or terrain system uses before drawing.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Camera planes, visible lights, index maps and render callbacks](../Validation/simulator/frustum.json) | 1.30 MB | 1,038 values | [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS500](https://polyspecs.dev/diagnostics/#PS500) |
| [Spot, point and directional shadow matrices and culling planes](../Validation/simulator/eclipse.json) | 1.28 MB | 1,578 values | [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS340](https://polyspecs.dev/diagnostics/#PS340) |
| [Connected terrain tiles, placement and group filters](../Validation/simulator/watershed.json) | 1.22 MB | 37 values | [PS326](https://polyspecs.dev/diagnostics/#PS326) |
| [Terrain patch bounds and level of detail errors](../Validation/simulator/contour.json) | 1.15 MB | 233 values | None |

#### Runtime objects and diagnostics

Check animated properties, asset lookups and the diagnostics that game scripts depend on.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Animation property handles, object references and value transfers](../Validation/simulator/easel.json) | 1.15 MB | 249 values | None |
| [Resource loading, overrides and unloading](../Validation/simulator/posthouse.json) | 1.03 MB | 37 values | [PS226](https://polyspecs.dev/diagnostics/#PS226) ×11 |
| [Native and managed object lookup by type and name](../Validation/simulator/trawl.json) | 1.07 MB | 61 values | None |
| [Custom attribute data, stack traces and log callbacks](../Validation/simulator/colophon.json) | 1.86 MB | 24 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |
| [Object equality, strings and assertion messages](../Validation/simulator/assay.json) | 1.26 MB | 2,016 values | None |
| [Assertion comparers and exception details](../Validation/simulator/plumb.json) | 1.73 MB | 98 values | [PS333](https://polyspecs.dev/diagnostics/#PS333) |

#### Collections and memory

Compare the values returned by managed code using native containers, typed references and vector intrinsics. These tests do not measure native instruction speed.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Allocator handles, native collections and rewindable storage](../Validation/simulator/spindle.json) | 1.30 MB | 114 values | None |
| [Pointer lists, views and copying between native allocations](../Validation/simulator/heddle.json) | 1.10 MB | 92 values | None |
| [Typed references, byte offsets and unaligned data](../Validation/simulator/loom.json) | 1.07 MB | 112 values | None |
| [Arm Neon vector lanes, arithmetic and conversions](../Validation/simulator/warp.json) | 1.30 MB | 8,496 values | None |
| [Arm Neon load and store operations](../Validation/simulator/weft.json) | 1.08 MB | 1,904 values | None |

#### Hand input and UI

[Trace a poke](Hands.md#trace-a-poke) or [check a world-space document](Toolkit.md#poke-a-world-space-document).

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [XR Hands, gestures, processors and borrowed joint storage](../Validation/simulator/gauntlet.json) | 1.12 MB | 3,859 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [XR finger calibration, authored hand poses and live orientation rules](../Validation/simulator/signet.json) | 1.07 MB | 1,469 values | None |
| [XR Input Modality Manager, device acquisition, usage changes and per-hand fallback](../Validation/simulator/beacons.json) | 1.40 MB | 272 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [XR Interaction Simulator, controller packets, eye poses, hand playback and live providers](../Validation/simulator/gimbal.json) | 1.82 MB | 896 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [XR poke travel, pressure, filter thresholds, trigger policy and cancellation](../Validation/simulator/thimble.json) | 3.34 MB | 1,650 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS325](https://polyspecs.dev/diagnostics/#PS325) |
| [XR pointer registration, hover, press, cancellation and drag through a world-space Unity UI canvas](../Validation/simulator/inkwell.json) | 2.84 MB | 841 values | [PS325](https://polyspecs.dev/diagnostics/#PS325) |
| [World-space UI Toolkit poke routing, hover, capture and occlusion](../Validation/simulator/keycap.json) | 3.20 MB | 2,607 values | [PS325](https://polyspecs.dev/diagnostics/#PS325) |
| [World-space uGUI with simultaneous XR ray and poke, slider drag, toggle and cancel](../Validation/simulator/keystone.json) | 3.40 MB | 6,075 values | [PS405](https://polyspecs.dev/diagnostics/#PS405), [PS325](https://polyspecs.dev/diagnostics/#PS325) |
| [Managed graphic, BaseRaycaster and physics overrides, event ordering, cloning and removal](../Validation/simulator/sightline.json) | 1.00 MB | 357 values | [PS110](https://polyspecs.dev/diagnostics/#PS110) |

#### Selection and locomotion

[Test an existing rig](Rig.md#compare-the-input-path) with its own actions.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Ray targeting, select triggers, activation, far anchors, occlusion and sampled curves](../Validation/simulator/prism.json) | 3.19 MB | 3,404 values | [PS325](https://polyspecs.dev/diagnostics/#PS325) |
| [Gaze dwell, target-dependent timing, dynamic snap volumes and collider registration](../Validation/simulator/iris.json) | 3.16 MB | 4,189 values | [PS325](https://polyspecs.dev/diagnostics/#PS325) |
| [Near/far arbitration, curve endpoints, hand anchors, drag and attachment dynamics](../Validation/simulator/bascule.json) | 3.20 MB | 2,312 values | [PS325](https://polyspecs.dev/diagnostics/#PS325) |
| [XR direct sweeps, trigger contacts, sorting, layer changes and recovery](../Validation/simulator/kestrel.json) | 2.61 MB | 1,224 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS405](https://polyspecs.dev/diagnostics/#PS405) ×2 |
| [Near overlaps, swept spheres, cone selection, segmented XR rays, tracked UI models and attachment velocity](../Validation/simulator/searchlight.json) | 2.53 MB | 1,368 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [XR Interaction Manager, grouped sockets, parent inheritance, waitlists and nested registration events](../Validation/simulator/junction.json) | 2.55 MB | 694 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Dynamic interaction groups, overrides, collider updates, target priorities and manual grabs](../Validation/simulator/berth.json) | 2.57 MB | 679 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Two-hand scaling, transfer, predicted visuals, custom drop transformer and throwing](../Validation/simulator/belfry.json) | 2.82 MB | 1,281 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS405](https://polyspecs.dev/diagnostics/#PS405) ×2 |
| [XR body transformations and locomotion providers](../Validation/simulator/mooring.json) | 2.24 MB | 1,900 values | None |
| [Two-hand movement, climbing, gravity and jumping](../Validation/simulator/towline.json) | 3.26 MB | 5,505 values | [PS405](https://polyspecs.dev/diagnostics/#PS405) ×2, [PS325](https://polyspecs.dev/diagnostics/#PS325) |

#### Motion and contact

Check [the contact callbacks](Physics.md#change-a-collision-before-the-bounce) or [follow an agent](Navigation.md#send-an-agent-to-a-target).

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Rigid body forces, impulses and motion](../Validation/simulator/flywheel.json) | 2.01 MB | 15,011 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Batched closest points and immediate contacts](../Validation/simulator/quarry.json) | 2.08 MB | 9,048 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Impact sensors and contact jobs](../Validation/simulator/tumbler.json) | 2.05 MB | 1,980 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Modifiable contacts and continuous collisions](../Validation/simulator/deflector.json) | 2.05 MB | 700 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Sensor, obstacle and rigidbody queries](../Validation/simulator/sounding.json) | 2.04 MB | 2,593 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Fixed joints, anchor calibration and connection frames](../Validation/simulator/winch.json) | 2.03 MB | 2,860 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Queueing and sharing local physics scenes](../Validation/simulator/harbour.json) | 2.06 MB | 75 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS002](https://polyspecs.dev/diagnostics/#PS002) ×2 |
| [Character movement and collision callbacks](../Validation/simulator/scree.json) | 2.04 MB | 2,144 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Runtime mesh cooking and hit interpolation](../Validation/simulator/paver.json) | 2.09 MB | 3,243 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Agent steering, carving settings and transform handoff](../Validation/simulator/excursion.json) | 1.05 MB | 4,659 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Runtime route requests and link ownership](../Validation/simulator/portage.json) | 1.18 MB | 1,888 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |

#### Sprites and 2D physics

Compare a [moving character](Projects.md#run-the-2d-platformer) with [individual shape queries](Physics.md#reuse-a-2d-query-buffer).

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Sprite Land sheets and atlases](../Validation/simulator/canopy.json) | 1.54 MB | 952 values | [PS110](https://polyspecs.dev/diagnostics/#PS110) |
| [Physics Examples 2D movement](../Validation/simulator/switchback.json) | 1.36 MB | 5,100 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Moving platforms, mass and 2D triggers](../Validation/simulator/keel.json) | 1.31 MB | 1,410 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Sprite boundaries, collider tracks and instant Animator transitions](../Validation/simulator/wicket.json) | 1.07 MB | 6,944 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [2D body forces, sleep and coordinate conversions](../Validation/simulator/spinner.json) | 1.19 MB | 2,688 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [2D overlap and sweep queries in Unity collections](../Validation/simulator/sonar.json) | 2.15 MB | 4,822 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Collider queries and 2D contact buffers](../Validation/simulator/dredge.json) | 2.39 MB | 1,181 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Layer, depth and normal filters on paired 2D manifolds](../Validation/simulator/rivet.json) | 1.23 MB | 2,240 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [Inline data ownership, teleports and interpolated 2D motion](../Validation/simulator/sconce.json) | 1.23 MB | 876 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |

#### Scene rendering and camera

Waterline checks the reflection and sky components of Boat Attack in isolation.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Procedural terrain workers and meshes](../Validation/simulator/ravine.json) | 1.17 MB | 7,965 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS338](https://polyspecs.dev/diagnostics/#PS338) ×3, [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Terrain trees, details and texture updates](../Validation/simulator/windbreak.json) | 1.09 MB | 6,318 values | [PS003](https://polyspecs.dev/diagnostics/#PS003), [PS188](https://polyspecs.dev/diagnostics/#PS188), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Boat Attack reflection camera and sky](../Validation/simulator/waterline.json) | 1.27 MB | 1,755 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS180](https://polyspecs.dev/diagnostics/#PS180), [PS345](https://polyspecs.dev/diagnostics/#PS345) |
| [VR Alchemy Lab shaders and texture blending](../Validation/simulator/tincture.json) | 1.14 MB | 30,063 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS179](https://polyspecs.dev/diagnostics/#PS179), [PS347](https://polyspecs.dev/diagnostics/#PS347) |
| [Camera optics and render order](../Validation/simulator/overlook.json) | 0.95 MB | 4,055 values | [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS180](https://polyspecs.dev/diagnostics/#PS180) |
| [Game View textures and PNG pixels](../Validation/simulator/printshop.json) | 1.21 MB | 136 values | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS356](https://polyspecs.dev/diagnostics/#PS356), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |

#### Scripts and layout

Use [the package guide](Packages.md#inspect-a-build) to trace a call to its assembly.

| Test | Size | Compared | Export warnings |
| --- | ---: | ---: | --- |
| [Player-defined subsystems, custom providers, descriptor discovery, proxies and lifecycle](../Validation/simulator/switchboard.json) | 1.24 MB | 286 values | [PS003](https://polyspecs.dev/diagnostics/#PS003) |
| [RectTransform offsets, pivots and anchors](../Validation/simulator/dockyard.json) | 1.08 MB | 1,203 values | None |
| [Text edits and selection](../Validation/simulator/typeset.json) | 1.41 MB | 820 values | [PS334](https://polyspecs.dev/diagnostics/#PS334), [PS336](https://polyspecs.dev/diagnostics/#PS336), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [UTF-8 labels and collection operations](../Validation/simulator/scoreboard.json) | 1.24 MB | 7,632 values | None |
| [Assertions, custom logging and pools](../Validation/simulator/flare.json) | 1.21 MB | 317 values | None |
| [Conversions and LINQ queries](../Validation/simulator/alloy.json) | 1.26 MB | 1,007 conversions, 422 query results | [PS333](https://polyspecs.dev/diagnostics/#PS333) |

### Review export warnings

A warning can flag a difference outside the recorded values. Open a code for the relevant build settings. The counts below cover the timed games. Other tests list their codes alongside the measurements.

| Test | Warnings | Codes |
| --- | ---: | --- |
| Simple Multiplayer joins, ownership, teleport and respawn | 4 | [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| On-Screen Controls, overlapping contacts and cancellation | 1 | [PS110](https://polyspecs.dev/diagnostics/#PS110) |
| UI vs Game Input, aim, firing and menu focus | 5 | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| Platformer run and pickup | 12 | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS448](https://polyspecs.dev/diagnostics/#PS448) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×3, [PS167](https://polyspecs.dev/diagnostics/#PS167), [PS324](https://polyspecs.dev/diagnostics/#PS324) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS180](https://polyspecs.dev/diagnostics/#PS180) |
| Starter Assets jump and camera | 23 | [PS106](https://polyspecs.dev/diagnostics/#PS106) ×6, [PS170](https://polyspecs.dev/diagnostics/#PS170), [PS218](https://polyspecs.dev/diagnostics/#PS218) ×4, [PS425](https://polyspecs.dev/diagnostics/#PS425), [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS324](https://polyspecs.dev/diagnostics/#PS324), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS180](https://polyspecs.dev/diagnostics/#PS180), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS451](https://polyspecs.dev/diagnostics/#PS451), [PS345](https://polyspecs.dev/diagnostics/#PS345), [PS103](https://polyspecs.dev/diagnostics/#PS103) ×3, [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| Space Shooter wave and score | 14 | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS218](https://polyspecs.dev/diagnostics/#PS218), [PS486](https://polyspecs.dev/diagnostics/#PS486), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS361](https://polyspecs.dev/diagnostics/#PS361) ×6, [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS103](https://polyspecs.dev/diagnostics/#PS103) ×2, [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| Robodash movement and dash | 25 | [PS173](https://polyspecs.dev/diagnostics/#PS173), [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS142](https://polyspecs.dev/diagnostics/#PS142) ×5, [PS139](https://polyspecs.dev/diagnostics/#PS139) ×5, [PS118](https://polyspecs.dev/diagnostics/#PS118), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS193](https://polyspecs.dev/diagnostics/#PS193), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS103](https://polyspecs.dev/diagnostics/#PS103) ×8 |

## Compare Simulator runs

Choose a recording and a stage. The blue bars show complete frame intervals. The mint portion measures time inside the bridge. The dashed line marks **33.3 ms**. **Frame p95** is the time that covers 95% of the recorded intervals. Read it alongside the average rate. The two goals are an average of at least 30 fps and at least 95% of frame intervals within 33⅓ ms. The table checks both against the original measurements before rounding.

| Recording | Interaction | Average | Frame p95 | Bridge p95 | 30 fps goals |
| --- | --- | --- | --- | --- | --- |
| [Dusk Rally with native Box2D](../Validation/simulator/rally-native.json) | Drive and park | 30.05 fps | 35.55 ms | 2.71 ms | Average only |
| [Dusk Rally with script Box2D](../Validation/simulator/rally-script.json) | Drive and park | 29.79 fps | 36.80 ms | 5.67 ms | Neither |
| [Gem Hunter Match](../Validation/simulator/gem-pace.json) | Play the first move | 30.02 fps | 38.57 ms | 14.68 ms | Average only |
| [Lightwell](../Validation/simulator/kit-well.json) | Play all three boards | just under 30 fps | 35.93 ms | 2.56 ms | Neither |
| [Rebinding UI](../Validation/simulator/remapping.json) | Remap, reset and play | 30.03 fps | 36.08 ms | 6.53 ms | Average only |
| [Input parameters](../Validation/simulator/parameters.json) | Check 70 values | 29.99 fps | 34.98 ms | 0.28 ms | Neither |
| [IME Input](../Validation/simulator/composition.json) | Compose and commit | 29.92 fps | 36.64 ms | 0.86 ms | Neither |
| [Keyboard layout](../Validation/simulator/keylayout.json) | Read 126 keys | 29.12 fps | 36.22 ms | 0.70 ms | Neither |
| [TMP validation](../Validation/simulator/badge.json) | Validate three fields | just under 30 fps | 39.98 ms | 6.98 ms | Neither |
| [Tide Bell](../Validation/simulator/tide-bell.json) | Two rounds and restart | 30.08 fps | 34.99 ms | 1.44 ms | Average only |
| [Tide Bell from Package Manager](../Validation/simulator/tide-import.json) | Two rounds and restart | 30.03 fps | 35.53 ms | 1.39 ms | Average only |
| [Single placement](../Validation/simulator/surface-single.json) | Three controlled hits | 30.06 fps | 35.20 ms | 1.02 ms | Average only |
| [Multiple placements](../Validation/simulator/surface-multiple.json) | Three controlled hits | 28.66 fps | 50.77 ms | 2.61 ms | Neither |
| [Raycast events](../Validation/simulator/surface-events.json) | Three controlled hits | 30.09 fps | 34.85 ms | 2.52 ms | Average only |
| [Anchored placement](../Validation/simulator/surface-anchors.json) | Three controlled hits | 29.97 fps | 34.93 ms | 2.60 ms | Neither |
| [Anchor storage](../Validation/simulator/surface-cycle.json) | Save, resolve and erase | 29.98 fps | 34.76 ms | 0.40 ms | Neither |

To try the same comparison, use [Dusk Rally](Physics.md#park-at-a-checkpoint). Drive past the first stop, reverse, then park at all three stops. Use the same route with both solvers. Native Box2D reduced the bridge time in this run. Neither recording kept 95% of full frames inside the budget.

In [Gem Hunter Match](Projects.md#gem-hunter-match), select **Play the first move**, then choose **Slowest**. The measurement includes the cascade and the search for the next legal move. Compare that interval with **Open the board** to separate startup costs from recurring work.

In [Lightwell](Lightwell.md), use **Hint, undo and reset** to inspect feedback, then select the third puzzle. The table uses **Play all three boards**, from the first controls through the replay command. **Entire recording** includes startup. The run uses 15 ray selections and 15 direct pokes.

Under **Particle trails**, compare **Fire a shot** with **Impact and cleanup**. The latter covers 61 intervals around the 50-particle burst in Unity’s Rebinding UI game. The same menu includes [Ribbon Flight](RibbonFlight.md). Both play windows omit 24 startup intervals. Use the options with startup to see the complete recordings.

Under **Input System menus**, select **Change controls** and compare the [rebinding steps](InputMenus.md) with the frame chart. **Check parameters** runs the separate 70-value survey. The table excludes the first 24 intervals for each run. Select the corresponding option with startup to see the full recording.

[Keyboard and text](Composition.md) uses simulated callbacks. IME Input excludes 24 warmup intervals. The key lookup and validator windows start with the first interval and cover 126 and 135 intervals respectively. None met both timing targets. The validator run averaged just under 30 fps before rounding.

[Tide Bell](Tabletop.md) starts with 24 warmup intervals. **Play both rounds** includes steering, both wins and one restart. Inspect the first crossing, the restart or the second crossing to find an expensive update. Select **Entire recording** to include startup. Compare **Imported sample** with **Play both rounds** to see the same course after installing the three Package Manager archives. The game advances with elapsed time, so the two recordings can have different frame counts.

The **AR Foundation** recordings cover four placement tests on a controlled surface and a native anchor storage cycle. Each placement run uses a screen tap and two hand rays. Choose **Multiple placements** to inspect the cost of adding objects. A storage timing includes time waiting for the tracker and says nothing about pose accuracy.

Use the [physics scene report](../Validation/mechanisms.json) to choose a small reproduction for one specific problem. For example, `CompositeCollider2D_SupportedColliders` exercises four collider types moving together. The 820-body `Stress_SpawnPyramid` scene is a stress test. It averaged 10.39 fps. Reserve it for profiling.

### Compare library scenes

Select **Library scenes** in the chart. Each test starts an original scene with the same Unity player preparation as the [motion comparison](Packages.md#compare-the-scenes). It uses the Simulator’s live clock, with no input or pose recording. Choose the version with startup to see all 300 intervals. This table measures the last 240 intervals and counts every one longer than 33⅓ ms.

| Scene | Average | Frame p95 | Bridge p95 | Over budget |
| --- | --- | --- | --- | --- |
| [CCD IK](../Validation/simulator/pace-ccd.json) | 30.037 fps | 35.03 ms | 4.23 ms | 88 / 240 |
| [FABRIK](../Validation/simulator/pace-fab.json) | 30.000 fps | 34.64 ms | 3.16 ms | 115 / 240 |
| [Leg IK](../Validation/simulator/pace-leg.json) | 29.976 fps | 34.67 ms | 1.28 ms | 102 / 240 |
| [VRIK (Moving Platform Controller)](../Validation/simulator/pace-vrcontrol.json) | 29.998 fps | 34.73 ms | 8.71 ms | 112 / 240 |
| [Mech Spider](../Validation/simulator/pace-spider.json) | 30.056 fps | 36.61 ms | 14.57 ms | 79 / 240 |
| [DNP_UI](../Validation/simulator/pace-dnpui.json) | 30.002 fps | 34.80 ms | 2.02 ms | 92 / 240 |

For a short reproduction, start with Leg IK. Compare it with Mech Spider to see how much more of the frame goes to bridge work. DNP_UI can add and remove objects without input. Reproduce the damage effects in your own scene before using its timing to predict combat performance.

### Measure a runtime change

The baseline uses [PolySpecs 0.49.0](https://github.com/sherbondy/unity-polyspecs/releases/tag/v0.49.0). The candidate uses the 0.50 vector and transform changes. Both builds use the same prepared Unity player and the same original scenes. These are short Simulator runs. Measure again on the glasses before setting a device budget.

To reproduce the comparison, close the Unity Editor before timing. Run each pair three times, changing which build goes first. Use the same 60-interval warmup and 240-interval window for every run. The chart above shows the first candidate run, including cases where a later run was faster.

This table compares **bridge p95**. Baseline and candidate show the median of the three p95 values on each build. Paired change takes the difference within each pair first, then the median of those differences. A negative change means less time in the bridge.

| Scene | Baseline | Candidate | Paired change | Matching activity |
| --- | --- | --- | --- | --- |
| CCD IK | 8.59 ms | 4.23 ms | -4.45 ms | 3 / 3 |
| FABRIK | 11.43 ms | 3.20 ms | -8.27 ms | 3 / 3 |
| Leg IK | 2.92 ms | 1.28 ms | -1.59 ms | 3 / 3 |
| VRIK (Moving Platform Controller) | 16.70 ms | 8.71 ms | -8.02 ms | 3 / 3 |
| Mech Spider | 27.15 ms | 14.57 ms | -12.58 ms | 3 / 3 |
| DNP_UI | 2.08 ms | 2.02 ms | -0.04 ms | 0 / 3 |

**Mech Spider** averaged at least 30 fps in all three candidate runs. The median rate rose from 25.88 to 30.06 fps. Median frame p95 fell from 43.07 to 35.45 ms, still above the 33.33 ms budget. In **VRIK**, median bridge p95 fell from 16.70 to 8.71 ms while the complete frame still took about 35 ms at p95. Profile the rest of the frame before adding more gameplay.

**DNP_UI** spawned a different mix of objects in every pair. Treat its small timing change as inconclusive.

Matching activity counts pairs with the same number of active objects and running scripts at frames 60, 180 and 301. A match at three frames cannot establish equal work on every frame. Use the [complete recordings](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/library-pairs.json) to check variation in the full frame time. [Repeat the comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#time-the-library-scenes) with input and rendering representative of your own game. These Simulator measurements exclude hand interaction and device thermals.

## Check a Unity API

Find a call your game makes in the [binding explorer](Usage.md#explore-member-names). To compare its behavior, choose a recording below. Each pair uses the same C# test in the Unity 6.7 macOS player and a signed Simulator Lens. The links include the recorded values and hashes of the test sources.

Open a warning code to see what changes during export. A repeated code shows how many times it occurred in that build. Values can match even when a camera pass, a lighting effect or an audio filter has limits outside the test.

| Unity API check | Checks | Exact values | Largest difference | Export warnings |
| --- | ---: | ---: | ---: | --- |
| [In-Game Hints movement and pickup](../Validation/simulator/reach.json) | 21 | 891 / 893 | 9.252e-9 | [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS500](https://polyspecs.dev/diagnostics/#PS500), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Gamepad Mouse Cursor clicks and scroll](../Validation/simulator/menupointer.json) | 34 | 219 / 219 | 0 | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS340](https://polyspecs.dev/diagnostics/#PS340) |
| [Simple Demo with direct device reads](../Validation/simulator/readpad.json) | 93 | 842 / 842 | 0 | [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS500](https://polyspecs.dev/diagnostics/#PS500), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Simple Demo with input actions](../Validation/simulator/directpad.json) | 93 | 842 / 842 | 0 | [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS231](https://polyspecs.dev/diagnostics/#PS231), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS500](https://polyspecs.dev/diagnostics/#PS500), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Simple Demo with an action asset](../Validation/simulator/mappedpad.json) | 93 | 842 / 842 | 0 | [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS231](https://polyspecs.dev/diagnostics/#PS231), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS500](https://polyspecs.dev/diagnostics/#PS500), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Simple Demo with PlayerInput](../Validation/simulator/playerpad.json) | 93 | 842 / 842 | 0 | [PS108](https://polyspecs.dev/diagnostics/#PS108), [PS333](https://polyspecs.dev/diagnostics/#PS333), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS231](https://polyspecs.dev/diagnostics/#PS231), [PS340](https://polyspecs.dev/diagnostics/#PS340), [PS500](https://polyspecs.dev/diagnostics/#PS500), [PS107](https://polyspecs.dev/diagnostics/#PS107), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Virtual mouse and gamepad pairing](../Validation/simulator/cursor.json) | 90 | 61 / 61 | 0 | [PS110](https://polyspecs.dev/diagnostics/#PS110), [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Input event state and controls](../Validation/simulator/packets.json) | 27 | 26 / 26 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Soft and hard device resets](../Validation/simulator/resets.json) | 13 | 165 / 165 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Interactive rebinding and cancellation](../Validation/simulator/reassign.json) | 30 | 44 / 44 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Teleport destination and reticle](../Validation/simulator/beacon.json) | 71 | 54 / 54 | 0 | [PS405](https://polyspecs.dev/diagnostics/#PS405) ×2, [PS402](https://polyspecs.dev/diagnostics/#PS402), [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [XRI hover, select and strength filters](../Validation/simulator/interlock.json) | 28 | 50 / 50 | 0 | [PS405](https://polyspecs.dev/diagnostics/#PS405), [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Poke follow affordance](../Validation/simulator/tactile.json) | 15 | 38 / 39 | 3.553e-15 | [PS405](https://polyspecs.dev/diagnostics/#PS405), [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Custom uGUI geometry and pixel readback](../Validation/simulator/meters.json) | 46 | 265 / 265 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [uGUI sliders and scrollbars](../Validation/simulator/faders.json) | 30 | 189 / 189 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Dynamic uGUI scoreboard](../Validation/simulator/placard.json) | 27 | 145 / 145 | 0 | [PS327](https://polyspecs.dev/diagnostics/#PS327), [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [TMP editing, overflow and layout](../Validation/simulator/caption.json) | 57 | 1,244 / 1,244 | 0 | [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS171](https://polyspecs.dev/diagnostics/#PS171) ×4, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS324](https://polyspecs.dev/diagnostics/#PS324), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS337](https://polyspecs.dev/diagnostics/#PS337), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS334](https://polyspecs.dev/diagnostics/#PS334), [PS336](https://polyspecs.dev/diagnostics/#PS336), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [TMP fallback glyphs and visible quads](../Validation/simulator/emotes.json) | 113 | 80 / 80 | 0 | [PS171](https://polyspecs.dev/diagnostics/#PS171) ×4, [PS327](https://polyspecs.dev/diagnostics/#PS327) ×2, [PS226](https://polyspecs.dev/diagnostics/#PS226), [PS325](https://polyspecs.dev/diagnostics/#PS325) ×2, [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Gamepad navigation and focus](../Validation/simulator/wayfinding.json) | 58 | 1,071 / 1,073 | 2.980e-8 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Pointer capture and drag events](../Validation/simulator/carddrag.json) | 8 | 773 / 785 | 1.192e-7 | [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [UI Toolkit change events](../Validation/simulator/dashboard.json) | 27 | 626 / 626 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Two-way bindings and converters](../Validation/simulator/cargolist.json) | 23 | 118 / 118 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [UI Toolkit styles and property paths](../Validation/simulator/theme.json) | 42 | 186 / 186 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Virtualized roster and selection](../Validation/simulator/teamlist.json) | 26 | 97 / 97 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Style animation and coordinates](../Validation/simulator/badges.json) | 7 | 482 / 567 | 8.583e-6 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [UI Toolkit panel pixels](../Validation/simulator/insignia.json) | 18 | 180 / 180 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Live panel render targets](../Validation/simulator/billboard.json) | 36 | 540 / 540 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Animator transition interruptions](../Validation/simulator/counterplay.json) | 135 | 1,270 / 1,270 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Clip speed and playback direction](../Validation/simulator/tempo.json) | 42 | 924 / 924 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Runtime animation overrides](../Validation/simulator/loadout.json) | 20 | 289 / 292 | 2.384e-7 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Particle sub-emitters](../Validation/simulator/skyburst.json) | 32 | 104 / 104 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Particle jobs and trigger contacts](../Validation/simulator/flux.json) | 16 | 188 / 199 | 8.345e-7 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Submesh colors and property blocks](../Validation/simulator/dyes.json) | 57 | 528 / 528 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [GameObject static flags in a player](../Validation/simulator/properties.json) | 15 | 52 / 52 | 0 | [PS499](https://polyspecs.dev/diagnostics/#PS499) |
| [Same-frame camera reads, copies and blits](../Validation/simulator/shutters.json) | 51 | 109 / 109 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS499](https://polyspecs.dev/diagnostics/#PS499), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Built-in post-processing volumes](../Validation/simulator/afterglow.json) | 216 | 197 / 216 | 3.922e-3 | [PS448](https://polyspecs.dev/diagnostics/#PS448), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Mixer snapshots and source curves](../Validation/simulator/acoustics.json) | 84 | 651 / 666 | 5.960e-8 | None |
| [Filters and reverb](../Validation/simulator/filters.json) | 79 | 1,069 / 1,069 | 0 | [PS374](https://polyspecs.dev/diagnostics/#PS374) |
| [Ray, shape and overlap batches](../Validation/simulator/batchqueries.json) | 262 | 781 / 781 | 0 | None |
| [Mesh combination and tags](../Validation/simulator/geometry.json) | 296 | 3,113 / 3,189 | 5.960e-8 | [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Input System layouts](../Validation/simulator/devices.json) | 173 | 566 / 566 | 0 | [PS510](https://polyspecs.dev/diagnostics/#PS510) |
| [JSON and object references](../Validation/simulator/savegraph.json) | 299 | 1,198 / 1,198 | 0 | None |
| [IMGUI layout and scrolling](../Validation/simulator/sheetgui.json) | 61 | 233 / 254 | 4.292e-5 | [PS231](https://polyspecs.dev/diagnostics/#PS231) |
| [Formation math](../Validation/simulator/formation.json) | 666 | 3,047 / 3,138 | 2.384e-7 | [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Noise and terrain math](../Validation/simulator/valley.json) | 204 | 1,167 / 1,167 | 0 | None |
| [Playable audio sources](../Validation/simulator/soundstage.json) | 70 | 278 / 278 | 0 | None |
| [Timeline cues and mixer playback](../Validation/simulator/theatre.json) | 163 | 304 / 304 | 0 | None |
| [UI Toolkit change propagation](../Validation/simulator/stash.json) | 43 | 660 / 660 | 0 | None |
| [Moving navigation links and surfaces](../Validation/simulator/piers.json) | 130 | 77 / 109 | 4.768e-7 | [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Light probes and lightmap data](../Validation/simulator/daylight.json) | 749 | 494 / 555 | 5.960e-8 | [PS326](https://polyspecs.dev/diagnostics/#PS326), [PS452](https://polyspecs.dev/diagnostics/#PS452) |
| [Scaled render targets and pools](../Validation/simulator/reframe.json) | 63 | 722 / 722 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153) |
| [URP callbacks and camera composition](../Validation/simulator/plates.json) | 263 | 1,043 / 1,043 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Mono XR color targets](../Validation/simulator/luma.json) | 12 | 44 / 44 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Material and command keywords](../Validation/simulator/signal.json) | 95 | 119 / 119 | 0 | [PS182](https://polyspecs.dev/diagnostics/#PS182) |
| [GPU compute keywords](../Validation/simulator/swatch.json) | 14 | 198 / 198 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS347](https://polyspecs.dev/diagnostics/#PS347) |
| [URP Full Screen Pass and animated intensity](../Validation/simulator/inversion.json) | 40 | 160 / 160 | 0 | [PS193](https://polyspecs.dev/diagnostics/#PS193), [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Render Objects depth comparisons](../Validation/simulator/occlusion.json) | 90 | 360 / 360 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS449](https://polyspecs.dev/diagnostics/#PS449), [PS178](https://polyspecs.dev/diagnostics/#PS178), [PS179](https://polyspecs.dev/diagnostics/#PS179) |
| [Full-screen draw and pixel readback](../Validation/simulator/folio.json) | 7 | 1,642 / 1,642 | 0 | [PS153](https://polyspecs.dev/diagnostics/#PS153), [PS193](https://polyspecs.dev/diagnostics/#PS193) ×4, [PS182](https://polyspecs.dev/diagnostics/#PS182), [PS179](https://polyspecs.dev/diagnostics/#PS179) |

An exact value has zero numerical difference after conversion to a 32-bit float. The allowed absolute difference is 0.00001, or 0.0001 for the panel coordinates that Unity rounds to the window pixel grid. The Built-in post-processing test permits a one-level difference in an 8-bit RGB channel for dithering and requires exact alpha. A successful check covers the recorded inputs. For example, a match on audio filter parameters cannot establish that two speakers sound alike.

The [XR device recording](../Validation/simulator/trackednodes.json) uses a different comparison. It checks the Lens against known hand poses, including when tracking stops and resumes. See [how to read the devices](Input.md#read-an-xr-hand).

## Instrument one operation

Use a stable label and open a scope only around the work you want to inspect. Updraft stores its marker on the class so that a frame does not allocate a new name.

```csharp
using Unity.Profiling;

static readonly ProfilerMarker flightTick = new ProfilerMarker("Updraft.Flight");

void Tick(bool flying, float dt)
{
    if (!flying) return;
    using (flightTick.Auto())
        Flight(dt);
}
```

The [marker binding](https://polyspecs.dev/bindings/unity-profiling/) implements scope lifetimes, including [Auto](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Unity.Profiling.ProfilerMarker.Auto.html). The [Profiler binding](https://polyspecs.dev/bindings/unityengine-profiling/) also handles explicit begin and end pairs. Keep the scopes within one frame. The meter tracks up to 64 levels of nesting and 63 individual labels per reporting window. Additional labels share an Other entry. Simply leaving the marker in the game does not enable frame timing in a release export.

For a script-controlled overlay, use [FrameTimingManager](https://polyspecs.dev/bindings/unityengine/#type-frametimingmanager). Calling `CaptureFrameTimings` schedules a record at the end of the tick. Read it on a later tick using [GetLatestTimings](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/FrameTimingManager.GetLatestTimings.html). Repeated captures in one tick produce one record. The buffer holds the latest 32, newest first. The CPU time fields cover the delivered interval and the measured bridge interval. Time stamps are relative to the current scene and use nanoseconds. GPU, present-wait and render-thread fields are zero. Importing these timing APIs can enable measurement without the on-screen meter.

### Record a custom marker

Use [ProfilerRecorder](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Unity.Profiling.ProfilerRecorder.html) to read the duration of a named operation from C#. Keep the marker alive, start the recorder before the work and dispose it on disable.

```csharp
using Unity.Profiling;
using UnityEngine;

public sealed class MeasurePath : MonoBehaviour
{
    static readonly ProfilerMarker Step = new ProfilerMarker("Game.Path");
    ProfilerRecorder samples;

    void OnEnable() => samples = ProfilerRecorder.StartNew(Step, 60);
    void OnDisable() => samples.Dispose();

    void Update()
    {
        using (Step.Auto())
        {
            // Run one path update.
        }
    }

    public double LastMilliseconds =>
        samples.Valid && samples.Count > 0 ? samples.LastValue / 1e6 : 0;
}
```

Recorders measure CPU markers on the Lens script thread. The [recorder test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/MeterTrial.cs) checks marker lookup, collected samples, capacity and wrap-around. A zero GPU time does not establish that the GPU is idle. Check rendering cost and memory on the device. Unity omits calls guarded by `ENABLE_PROFILER` in builds without that symbol.

## Profile a grid search

Put a marker around the search that chooses a move. Measure the first hint after loading a level, then make a move and measure again. Include a nearly full board so you exercise the expensive path.

Use [ordinary C# collections](Compute.md#work-with-a-grid) with `Vector2Int`, `Vector3Int`, `RectInt` and `BoundsInt`. The compiler emits JavaScript loops and direct coordinate arithmetic when it can preserve the C# control flow and value semantics. Methods with complex branches or exception handlers can use an instruction dispatcher. Both paths enforce the script work budget.

In [Lightwell](Lightwell.md), the search runs only when a tile changes. Try hint, undo and reset, then watch the path settle. If a turn triggers audio, test with an empty output queue and again with a second effect still playing. The [audio guide](Audio.md#keep-short-effects-responsive) explains output reuse.

The [grid trial](../Validation/simulator/coordinate.json) compares 60 values with Unity and checks 3,974 conditions, including negative extents, integer overflow and copies edited through `ref`. For a board game, also verify the selected cell, the move count and the resulting score on your own levels.

## Change detail with distance

Open **Updraft / Balloon / Envelope**. The [LODGroup](https://polyspecs.dev/bindings/unityengine/#type-lodgroup) lists a detailed striped mesh and a smaller distant one. The visible renderer changes when the balloon occupies a smaller share of the view. Try the [interactive flight](Controls.md#fly-updraft) and watch **Balloon** change from LOD 0 to LOD 1.

![The last delivery in Unity. The distant balloon has switched to its smaller mesh above the center dock.](../docs/public/images/updraft-win.png)

- Use [SetLODs](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/LODGroup.SetLODs.html) to assign renderers in descending height order. Keep each renderer inside the exported hierarchy, with one owner group. Up to eight levels are available.
- The group uses its local reference point, size and largest world scale. Perspective cameras use distance and field of view. Orthographic cameras use the visible height. The physical view and secondary cameras can select different renderers in the same frame.
- Adjust `QualitySettings.lodBias` to shift thresholds. Increase `maximumLODLevel` to skip the most detailed meshes. Use `ForceLOD(-1)` to return to automatic selection after inspecting a particular mesh.
- Changing levels changes visibility. Scripts, animation and physics continue running, and the build still includes all referenced meshes. Measure the signed package again if you add levels.
- [PS185](https://polyspecs.dev/diagnostics/#PS185) identifies a missing or shared renderer. [PS186](https://polyspecs.dev/diagnostics/#PS186) flags shader cross-fades and automatic billboard rotation. Transitions switch directly in the Lens.

The [detail comparison](../Validation/simulator/detail.json) checks 12 pixels against Unity across distance, field of view, orthographic size, forced levels and quality changes. Its offscreen surface also changes from 1,024 pixels to 640 and back.

## Pick a quality tier

[QualitySettings](https://polyspecs.dev/bindings/unityengine/#type-qualitysettings) reads the exported project’s names, active level and per-level pipeline references. Changing the level updates game-local values and sends a level-change event. Use [Unity’s SetQualityLevel reference](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/QualitySettings.SetQualityLevel.html) to check the source API.

**Settings with a rendering effect** include LOD bias, maximum level and the selected URP render scale for a game screen. The screen scale is limited to 0.1–1 of its base resolution. The Lens uses its own physical camera and display settings.

**Settings a script can inspect** include configured shadow options, anti-aliasing, mip limits, streaming preferences and vSync. Reading and assigning those settings preserves branching and game-local state. The bridge cannot change the headset’s display refresh, install a Unity pipeline renderer or create a matching GPU feature just by setting a property.

## Inspect a collider or ray

Select **Heading** in the Unity Hierarchy. Enable **Draw gizmos** before exporting. Its `OnDrawGizmosSelected` callback draws the dial area. Repeat with **Lift** selected and compare the straight guide. Selection is captured when you export. An ordinary `OnDrawGizmos` callback runs without that selection requirement.

The [drawing bindings](https://polyspecs.dev/bindings/unityengine/#type-gizmos) cover transformed lines, rays, frusta, boxes, spheres, strips, line lists and [meshes](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Gizmos.DrawMesh.html). `Debug.DrawLine` and `DrawRay` support timed strokes and depth testing. A batch is bounded at 4,096 strokes or 4,096 solid triangles. Reduce debug geometry when Preview reports truncation. Gizmos are visible in the exported view while this option is enabled.

## Understand the host

The [host trial](../Validation/simulator/profile.json) renders one frame in Unity 6.7 before reading 61 settings, then checks timing, logging, focus, callback ordering and quit vetoes. For a URP project, check **SRP Batcher** on the pipeline asset for the active quality level. Unity applies that option when it initializes the pipeline. The standalone host gives scripts a compatibility profile.

- [Application.platform](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Application-platform.html) reports `EmbeddedLinuxArm64` as a compatibility value. A Lens has no Unity SPECS player target. Use [SystemInfo](https://polyspecs.dev/bindings/unityengine/#type-systeminfo) to branch on exposed capabilities. Hardware-specific counters and identifiers can be unavailable.
- `Application.temporaryCachePath` maps to a session-local cache. [Persistent storage](Interop.md) is separate. A build cannot address arbitrary paths on the glasses.
- Log callbacks run inline with recursion protection. A quit request may be vetoed. An accepted request shuts down the bridge simulation and sends a quit message. The OS controls Lens dismissal.

[Eight original sample scripts](../Validation/simulator/tiers.json) exercise tier selection, camera culling, sort order, LOD, debug drawing and camera controls. They come from Boat Attack, Gamekit3D, Megacity Metro, 2D Tech Demos, Physics Examples 2D and the TextMesh Pro example bundled with the PICO spatial samples. This last case tests the bundled camera script. The PICO platform services are outside that test.
