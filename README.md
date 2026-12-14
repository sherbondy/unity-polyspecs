# Unity PolySpecs

Build small spatial games in the Unity Editor, then play them as native Snap SPECS Lenses. This independent, experimental bridge targets Unity 6 and SPECS 27. The shipped examples use C#, the XR Interaction Toolkit, XR Hands, uGUI, animation and physics.

[Public documentation](https://polyspecs.dev/) • [Download the SDK](https://polyspecs.dev/install/) • [Get all seventeen scenes](https://polyspecs.dev/arcade/) • [Quick start](#run-a-sample) • [Supported features](Manual/Compatibility.md) • [Hand interaction](Manual/Hands.md) • [Play to Lens](Manual/Player.md) • [Validation](Validation/README.md) • [License](LICENSE)

<p>
  <img src="docs/public/images/orbit-unity.png" width="32%" alt="Orbit Foundry in Unity">
  <img src="docs/public/images/orbit-start.jpg" width="32%" alt="The same orbital sockets in Lens Studio">
  <img src="docs/public/images/trail-start.jpg" width="32%" alt="Lantern Trail in the SPECS preview">
</p>

## Run a sample

1. Extract [PolySpecs Arcade](https://polyspecs.dev/arcade/) and add **PolySpecsArcade** in Unity Hub. For a source checkout, add **Playground**. Use Unity **6000.2.6f2** for the tested configuration. Allow the Package Manager to resolve the dependencies.
2. Open **Assets / PolySpecs Arcade / Orbit Foundry / Orbit Foundry.unity**. Use **Tools / PolySpecs / XR / Hands Simulator** in Play Mode. Choose a hand, aim at a planet and pinch. Move to the orbit with the matching color, then release.
3. Exit Play Mode. Install **Lens Studio 5.25.2** and Node.js **22.12+**. Open **Tools / PolySpecs / Build and Preview**. Select **Analyze**, address any errors, then **Build SPK**. The macOS exporter uses the Lens Studio command-line interface. Set `POLYSPECS_NODE` if Unity cannot find Node.
4. Open the generated **Project/PolySpecs.esproj** in Lens Studio. Set the preview device to **SPECS 27**. Drag the planets into the rings. For glasses, follow Snap’s [connection](https://docs.lensstudio.com/get-started/connect-and-test/connect-lens-studio-to-specs) and [send](https://docs.lensstudio.com/get-started/connect-and-test/send-a-lens-to-specs) instructions.

The development SPK is signed with a temporary key. Treat a successful report as a check of those exact bytes and their integrity. Use your own signing process for release, check the final artifact again and meet Snap's review requirements. Orbit Foundry and Lantern Trail have run on physical glasses. See the [device notes](Validation/device.md) for the hand-placement fix and remaining checks.

[Play Breakwater](https://polyspecs.dev/terrain/#play-breakwater) and steer a cargo boat through changing shallows. Compare [terrain, collision and height queries](Manual/Terrain.md) and [XRI focus](Manual/Controls.md) with Unity Play Mode.

[Fly Updraft](https://polyspecs.dev/controls/#fly-updraft) to try a two-handed XRI instrument panel. Track the [active LOD and frame meter](Manual/Performance.md), then compare the [unchanged XRI controls](Validation/xri-controls.json) with Unity Play Mode.

[Play Field Notes](https://polyspecs.dev/cameras/#play-field-notes) to photograph animated birds through a Unity camera. See [Cameras and textures](Manual/Cameras.md) for layer masks, projection, URP stacks, command buffers and render target limits.

[Play Glowbrook](https://polyspecs.dev/navigation/#play-glowbrook), inspect the walkable triangles and change which crossing is open. The [navigation guide](Manual/Navigation.md) covers agents, partial paths, obstacle carving and runtime builds. The [engine bindings](https://polyspecs.dev/bindings/unityengine-ai/) and [AI Navigation components](https://polyspecs.dev/bindings/unity-ai-navigation/) link to their respective Unity API references.

[Drive Pocket Rail](https://polyspecs.dev/playables/#drive-pocket-rail), switch lines and step through the animation mix. The [Playables and Timeline guide](Manual/Playables.md) explains how to compare a graph, a custom track and an XRI input against Unity. Browse [UnityEngine.Playables](https://polyspecs.dev/bindings/unityengine-playables/) for member-level links to Unity.

[Play Sky Dial](https://polyspecs.dev/toolkit/#play-sky-dial) with two pointers or one hand at a time. The [UI Toolkit guide](Manual/Toolkit.md) follows the exported C# script from a pointer event through data binding and custom painting.

[Try the control picker](https://polyspecs.dev/rebinding/) to change an action from Space to a hand pinch. The [standalone bindings](https://polyspecs.dev/bindings/) are grouped by namespace and link to the matching Unity reference pages.

Try [Glasswing](Manual/Touch.md) for two-hand play. The sample maps direct index contact and far pinches onto an ordinary Unity touchscreen. The [API usage explorer](https://polyspecs.dev/usage/) shows the Unity calls found in 41 public sources and can inspect a local JSON report.

### Install in another project

Run `python3 tools/pack.py` from the repository root. Open **Window / Package Management / Package Manager**, use **Install package from tarball**, then install the files in **Builds/Unity** in this order.

| Package | Use |
| --- | --- |
| [com.polyspecs.bridge](Playground/Packages/com.polyspecs.bridge) | Scene and script compiler, Lens runtime, NDK helpers, build checks and live player |
| [com.polyspecs.xr](Playground/Packages/com.polyspecs.xr) | XRI 3.7, XR Hands 1.10 provider, interaction rig, gestures, tracked UI and editor simulation |
| [com.polyspecs.samples](Playground/Packages/com.polyspecs.samples) | Generate an editable game from **Tools / PolySpecs / Samples** |

For a standalone game, start with a URP scene, one main camera and a **PolyVolume**. Use **Tools / PolySpecs / XR / Add hand rig** for the two hands and touch input. Keep your source assets in Unity. The exporter includes only assets it can reach and translates supported C# methods to local JavaScript. It uses Lens Studio’s rendering, tracking and storage APIs. No Unity player, CLR, Unity project files or C# assemblies go into the SPK.

**Play to Lens** runs the original C# in the Unity Editor. A dedicated Lens renders the scene, receives changes and returns input. This lets you try gameplay that depends on unsupported libraries while working toward a portable build. Visual, hardware and latency limits still apply. [Pair your device](Manual/Player.md).

### Choose a game

| Game | What to try |
| --- | --- |
| Orbit Foundry | Grab, rotate or scale with two hands. Drop into a socket. Hold a right-hand V to toggle paths. |
| Hand Lab | Poke native UI and 3D controls, toggle right-hand UI and compare tracked and estimated XR Hands joints. |
| Lantern Trail | Guide a fox over six floating islands. Watch the skinned tail and camera follow. |
| Signal Garden | Echo the order in which five flowers light up. Compare inferred and tracked hand joints. |
| [Beacon Atlas](Manual/UI.md) | Scroll a station chart, poke a row or type a call sign with the SPECS keyboard, and light three beacons. |
| [Cloud Post](Manual/UI.md#keep-your-dropdown-template) | Set up a flight with a world-space panel, a slider and an authored dropdown. Test its menu with a ray or a fingertip. |
| Tidepool | Steer a fish through 2D trigger zones. Pause and resume the dive. |
| [Dusk Rally](Manual/Physics.md#park-at-a-checkpoint) | Drive a buggy over the pass. Work two wheel motors and park on all three strips using ray or poke. |
| [Port Shift](Manual/Physics.md#time-a-crane-release) | Time a crane release with a ray or direct poke. A hinged load scores on contact with the right dock. |
| [Breakwater](Manual/Terrain.md) | Change the heightmap, share focus between hands and open a channel for three crossings. |
| [Updraft](Manual/Controls.md) | Set a rotary dial and slider with two hands. Launch, land, cancel a drag and reset in flight. |
| [Field Notes](Manual/Cameras.md) | Focus a live game camera with a ray or poke. Capture all three portraits and clear the album. |
| [Glowbrook](Manual/Navigation.md) | Hover a firefly to preview the path. Swap drawbridges, collect all three lights and return home. |
| [Pocket Rail](Manual/Playables.md) | Switch a train between two animation clips and collect five parcels. |
| [Sky Dial](Manual/Toolkit.md) | Match three pairs of signals with two custom UI Toolkit dials. |
| [Glasswing](Manual/Touch.md) | Drag two lights at once or park them one at a time with hand-driven touches. |
| Prism Relay | Time a primary press inside a moving gate and save your best score. |

[Inspect a screen pointer](https://polyspecs.dev/ui/#read-a-screen-pointer) against masked controls and physics blockers, then [test a two-hand menu](https://polyspecs.dev/projects/#test-a-menu-with-two-hands) with a custom graphic and a Button subclass.

[Compare Unity UI and Lens Studio](https://polyspecs.dev/ui/#compare-unity-ui-renders) with six matching camera views. Drag the divider to inspect filled sprites, tile boundaries and nested masks. Try the optional linear transparency pass over the same artwork.

## Test an existing project

[Replay Path Creator and a 2D controller](https://polyspecs.dev/projects/#compare-movement-step-by-step) with position errors at each frame. [Generate a field from a seed](Manual/Generation.md) and try the [UTF-8 byte inspector](https://polyspecs.dev/generation/#check-a-string-before-storing-it).

[Compare a path job](https://polyspecs.dev/compute/) frame by frame or [build a mesh from a native list](Manual/Compute.md). The portable runtime executes selected Unity jobs synchronously.

Find a class in the [standalone binding directory](https://polyspecs.dev/bindings/), open a namespace and follow its links to Unity’s API reference. [Inspect calls in a local project](https://polyspecs.dev/usage/) or [run a small example](https://polyspecs.dev/objects/) that creates, clones and removes scripts at runtime.

[Compare Unity and PolySpecs physics](https://polyspecs.dev/physics/) with an interactive set of 1,080 casts. Start with Adaptive for native PhysX and planar Box2D. In the [3D comparison](Validation/native-physics.json), 40 bodies stayed within 1 mm and 1° of their Unity poses over 120 steps. In the [94-scene study](Validation/mechanisms.json), 50 of 54 script-free scenes with dynamic bodies kept every sampled pose within 1 cm and 1° across five Unity captures. [Replay Dusk Rally](https://polyspecs.dev/physics/#test-the-braking-window) to compare 182 parking decisions. See [deep contacts and solver limits](Manual/Physics.md) before relying on a precise result.

[Compare particle geometry](https://polyspecs.dev/effects/#compare-billboard-corners) with 288 Unity and Lens Studio mesh pairs. Try a [scripted XRI vignette](https://polyspecs.dev/rigs/#control-a-vignette) or [mesh particles and collision callbacks](Manual/Effects.md). The measurements cover selected reference poses and timings.

[Compare Lit materials](https://polyspecs.dev/rendering/#compare-lit-materials) under directional, point and spot lights. Drag across real Unity and Simulator captures, inspect a normal map or toggle linear transparency. The [Play to Lens test](Validation/live-material.json) checks shader updates, a moving light and wrist feedback on the actual render passes.

The [2D guide](https://polyspecs.dev/2d/) shows how an orthographic scene becomes an interactive panel. Use [XRI sample rigs](https://polyspecs.dev/rigs/) for spatial scenes and [inspect input actions and curved rays](https://polyspecs.dev/input/). The [project guide](Manual/Projects.md) includes an Editor build example and the import settings used in the private trials.

Six Unity package demos and two multi-scene Asset Store projects produced signed standalone Lenses. The [simulator traces](https://polyspecs.dev/validation/#original-unity-projects) include a grab, keyboard input, world-space UI, video seeking, a board swipe and a harvest. The two 2D builds excluded audio. Graphics, input and hardware gaps remain. Unity’s original sample assets are separate downloads.

## Compatibility and budget

Standalone builds support a [documented subset](Manual/Compatibility.md). A feature passing a component trial does not imply that its original project runs unchanged. The [test report](Validation/README.md) separates scene inspection, compiled gameplay, signed packages, simulator runs and physical-device testing.

The default budget is **23,000,000 bytes**. If an export is too large, the builder can retry with smaller texture dimensions. It never changes your Unity textures. An oversized or invalid SPK fails the build. Some projects need content changes to fit the hard limit of **25,000,000 bytes**. A project-only export has no size certification.

## Work on the bridge

```sh
npm ci
node tools/bundle-physics.mjs
npm test
node tools/bundle-relay.mjs
npm run build:docs
npm run check:docs
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs/dist
```

Use Node 22.12+ and Python 3.10+. The docs build packs the Unity packages, renders the [manual](Manual), [API reference](docs/reference.mjs) and [example catalog](docs/catalog.mjs), and bundles a browser demo from the exported Orbit Foundry methods and meshes. Preview it at [localhost](http://127.0.0.1:8080/). Checks cover search results, internal anchors, package contents and download digests. Publish only the checked `docs/dist` output. Keep local Lens projects and private preview keys outside it.

To check the [binding reference](https://polyspecs.dev/bindings/) against Unity and Microsoft, run `npm run check:binding-links`. This optional network check uses curl to verify namespace links, types and member anchors. A first pass visits several thousand pages. Successful checks stay in `.work/binding-pages` for seven days. Pass `-- --offline` to report only missing or expired checks, or `-- --refresh` for a fresh audit. The regular documentation build uses the committed index and needs no external reference pages.

To exercise deep links, member filtering, keyboard navigation and interactive guides in Chromium, run `npm exec -- playwright-core install --only-shell chromium` once, then `npm run test:docs` after building the site. You can point `POLYSPECS_CHROMIUM` to an existing Chromium executable. Pass `-- --screenshots` to save desktop and phone captures under `.work/qa`. The browser tests route requests to the built site on disk.

When changing the public C# surface, run [ApiCatalog.cs](Validation/Editor/ApiCatalog.cs) through Unity’s script runner in the Playground project, update the type notes in `docs/reference.mjs` and rebuild. For sample gameplay changes, rebuild the Arcade and refresh the reviewed exports before generating the site.

The [validation guide](Validation/README.md) covers Editor checks, native libraries, recorded comparisons and source pins. Read [security notes](SECURITY.md) before opening third-party projects or sharing a player.

MIT for PolySpecs code and samples. See [third-party notices](THIRD_PARTY_NOTICES.md). Unity, Snap and PICO are independent of this project.
