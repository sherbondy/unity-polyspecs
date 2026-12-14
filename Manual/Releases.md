# Release notes

## 0.25.0 · Editable terrain and XRI focus

Install three packages from the same release and rebuild the Lens. **PS187** through **PS190** identify heightmap sampling, foliage, tile setup and material differences. Review collision and navigation after changing a tile.

- [Play Breakwater](Terrain.md#play-breakwater), the seventeenth Arcade scene. Lower the banks with a far pinch or a direct poke. Read the height under each buoy, cancel a press and reset during a crossing.
- Change [heights and holes](Terrain.md#share-a-heightmap-safely), clone terrain data and share it between the renderer and the collider. Rebuild a [MeshCollider](Terrain.md#rebuild-a-mesh-collider) by assigning a readable mesh. Check [Ridge](/reports/ridge.json) for a runtime navigation build and a falling body.
- Keep [XRI focus](Controls.md#keep-focus-after-release) after a release. The [upstream focus test](/reports/xri-focus.json) compares 700 observations in Unity, the standalone script and Lens Studio Simulator.
- Read [display dimensions and mouse wheel changes](Input.md#read-a-mouse-packet). The [Summit run](/reports/summit.json) compares 750 mesh coordinates from an unchanged NavMeshComponents tool.
- Browse [87 namespaces](/bindings/) and 894 types with Unity reference links. The [usage inventory](Usage.md) matches 2,706 of 3,536 surveyed names. Check the [feature matrix](Compatibility.md) for behavior and limits.

## 0.24.0 · Custom XRI controls and profiling

**When upgrading**, install three matching packages and rebuild your Lenses. Check custom interactable subclasses during Analyze. **PS439** points to an unsupported toolkit base. **PS185** and **PS186** flag renderer ownership and LOD transitions.

- [Fly Updraft](Controls.md#fly-updraft), the sixteenth Arcade scene. Use two hands to turn Wind and slide Lift. Compare a tracking cancellation, a release and a reset in flight.
- [Check the XRI component results](Controls.md#what-has-been-measured) for six controls, a socket grid and key-based selection. The reference adds direct links to the owning XRI callbacks.
- [Measure CPU time and inspect a ray](Performance.md) in a development export. Frame counters and gizmos default to off. Compare [mesh selection](Performance.md#change-detail-with-distance) across the physical view, game camera and secondary surfaces.
- [Use rectangular arrays and spans](Compute.md#share-a-buffer) for board data, slices, overlapping copies and local iteration.
- Explore [87 namespaces](/bindings/) and 884 types. [Usage](Usage.md) lists 2,689 of 3,536 surveyed member names. The count describes recognized names. Check the [tested limits](Compatibility.md) before relying on a particular overload or platform service.

## 0.23.0 · Cameras and Field Notes

**When upgrading**, install the three matching packages and re-export your scenes. Review **PS178–PS184** for color formats, deferred camera draws, custom projections and stack limits. A game using a render texture can use more memory even when its signed package stays small.

- [Play Field Notes](Cameras.md#play-field-notes). Aim, zoom and capture a still from a second Unity camera. The new Arcade scene combines uGUI, tracked pokes, pinches and a live album.
- [Set up a monitor](Cameras.md#add-a-live-monitor) or [stack URP cameras](Cameras.md#stack-urp-cameras). The bridge can query physical gates, convert points and rays, reflect a view and crop an off-axis image.
- [Record draws](Cameras.md#draw-meshes-from-c) with shared geometry, property blocks and camera callbacks. [Map an image pass](Cameras.md#map-one-image-pass) when combining two game textures.
- Drill into [Camera](/bindings/unityengine/#type-camera), [Material](/bindings/unityengine/#type-material) and [CommandBuffer](/bindings/unityengine-rendering/#type-rendering-commandbuffer) by task. Member names link to the Unity reference where it provides a page.
- [Review the limits](Cameras.md#remaining-camera-gaps). The checks include eleven signed Simulator trials and seven unchanged upstream scripts. Validation of these new features on physical glasses remains open.

## 0.22.0 · Navigation and Glowbrook

**When upgrading**, install matching packages and rebuild your Lenses. The bridge now declares the built-in Unity AI module. Keep AI Navigation installed if your own project uses its package components. Check **PS176** for missing surfaces and **PS177** for a runtime build without native modules.

- [Play Glowbrook](Navigation.md#play-glowbrook). Point at a light to see the path, move the frog and switch drawbridges. Inspect the actual triangles in the browser or open the fourteenth scene in [PolySpecs Arcade](Arcade.md).
- [Use a baked surface](Navigation.md#use-a-baked-surface), run queries, steer agents and change the walkable area with moving obstacles or explicit links. [Build at runtime](Navigation.md#build-at-runtime) with the optional native Recast module. Rebuilds run on the main thread.
- [Check the evidence](Navigation.md#check-the-results) for 5,863 captured movement frames, two-agent avoidance and eight unchanged upstream components. [Review API usage](Usage.md) across 41 projects. The survey matches 2,461 of 3,536 names and 53,306 of 57,125 use sites.
- Browse [85 namespaces](/bindings/) with separate sections for [UnityEngine.AI](/bindings/unityengine-ai/) and [Unity.AI.Navigation](/bindings/unity-ai-navigation/). Legacy component links identify the corresponding package APIs.
- Scripts can enable components from `OnEnable` during standalone startup. Direct and ray input now include the uGUI hit padding in the Unity XRI canvas prepass.
- These checks cover Unity and Lens Studio Simulator. Physical SPECS testing of this game, the new module and on-device performance is pending.

## 0.21.0 · Playables and Pocket Rail

**When upgrading**, install matching bridge, XR and samples packages and rebuild. Inspect PS175 on directors and tracks. Check masks, signal timing and transitions when an Animator and a graph can both drive the same transform.

- [Drive Pocket Rail](Playables.md#drive-pocket-rail). The thirteenth Arcade scene uses two clips, a shared clock and world-space Canvas buttons with far pinch and direct poke. The guide lets you pause the exported game, step through a switch and replay the five-delivery test.
- [Build and evaluate graphs](Playables.md#blend-two-clips) with translated script callbacks, selected controller operations, overrides, animation outputs, mixers and layers. [Bind a Timeline](Playables.md#bind-a-timeline) with generic and exposed references, supported signals, masks and custom tracks.
- [Check 22 original components](Projects.md#test-a-sequence) from three Unity repositories in isolated scenes. The [source survey](Usage.md) lists 2,378 of 3,536 names and 52,849 of 57,125 uses. This measures name matches.
- Browse [83 namespaces](/bindings/) with new sections for [Playables](/bindings/unityengine-playables/), [Animations](/bindings/unityengine-animations/) and [Timeline](/bindings/unityengine-timeline/). The [Color reference](/bindings/unityengine/#type-color) includes 157 searchable swatches with copyable values. See the [pose comparison](/reports/pose.json) for additional transform and quaternion calls.
- These changes have Unity and desktop Simulator results. The new game and Timeline paths still need physical SPECS testing.

## 0.20.0 · UI Toolkit and Sky Dial

**When upgrading**, update all three packages and rebuild the Lens. If you set a fixed screen width, inspect all four corners and check PS318. Width **0** lets the bridge size the screen for its distance.

- [Play Sky Dial](Toolkit.md#play-sky-dial). The twelfth Arcade scene uses a code-built UIDocument, two independent pointer captures, focus, cancellation, live data bindings and custom geometry.
- [Bind values](Toolkit.md#bind-the-score) through property paths and change notifications. [Paint controls](Toolkit.md#draw-on-demand) with Painter2D or custom mesh data. Check [three unchanged project components](Projects.md#compare-a-custom-panel) and the limits of the rendering comparison.
- [Try Glasswing](Touch.md) at a width of 30 cm and a distance of 56 cm. The previous fixed width could put outer targets beyond the visible display.
- Browse [81 namespaces](/bindings/), including [Unity.Properties](/bindings/unity-properties/), with links to Unity’s scripting reference. The [41-source survey](Usage.md) matches 2,225 of 3,536 API names and 51,819 of 57,125 uses. This measures name coverage. Test each gameplay path separately.
- These changes have Unity and desktop Simulator coverage. Device performance, poke comfort and custom rendering still need testing on glasses.

## 0.19.0 · Controls and rebinding

**When upgrading**, update all three packages together. Check any existing `OnMove` or `OnJump` methods on PlayerInput objects. If you also subscribe to an action directly, the same press could reach two handlers.

- [Try the control picker](Rebinding.md#try-the-picker). Rebind a button, test the new control, save, restore and cancel. The guide includes the C# script used by the example.
- [Use project-wide actions](Input.md), set up selected runtime maps, inspect control schemes, filter bindings and save overrides. A right-hand pinch binding keeps its side even when a generic gamepad click would also have matched.
- [Route PlayerInput notifications](Rebinding.md#route-playerinput-notifications) with Send Messages, Broadcast Messages, Unity Events or C# events. See [120 comparisons](https://polyspecs.dev/reports/routes.json) from the single-user test.
- [Check six unmodified components](Projects.md#change-a-control-during-play) from Unity’s Input System and 2D Tech Demos. The [source survey](Usage.md) now lists 2,130 of 3,536 API names and 50,775 of 57,125 uses. A source match does not establish runtime compatibility.

## 0.18.0 · Interactive menus

**When upgrading**, rebuild all three packages together. Check custom graphics previously omitted from the standalone output, buttons with overridden submit handlers and labels that can wrap after an update.

- [Inspect a screen pointer](UI.md#read-a-screen-pointer) and [draw a custom graphic](UI.md#draw-a-custom-graphic). The standalone runtime adds selected EventSystem raycasts, derived Button dispatch, VertexHelper geometry and per-vertex color through clipping.
- [Exercise a two-hand menu](Projects.md#test-a-menu-with-two-hands) with unmodified menu components from Unity projects. Screen, ray, poke and keyboard-style selection are checked separately.
- [Change a label at runtime](Text.md#size-a-runtime-label). Legacy Text gains font references, style, wrapping, sizing and selected layout metrics. Images, custom graphics and text support selected shadow and outline effects.
- The [source survey](Usage.md) now lists 2,065 of 3,536 names and 50,555 of 57,125 static uses. This includes the 105 UI names and 16 EventSystems names present in the survey. Coverage of names cannot establish overload or runtime parity.

## 0.17.0 · Seeded worlds and movement

**When upgrading**, rebuild with matching packages. Check saved replays, procedural geometry and contacts close to a surface. Scalar float storage and axis-aligned box contacts can change a decision at a loop or collision boundary.

- [Replay a path follower and a controller](Projects.md#compare-movement-step-by-step). The compiler now rounds scalar float storage at assignments. A closed curve in Path Creator previously produced an extra point. The 2D solver checks the stationary face in moving-body space and clips in world space for axis-aligned box contacts.
- [Generate a field from a seed](Generation.md) with independent sequences, transforms and a scheduled job. Inspect [7,296 random draws](/reports/random.json) and [13,751 fixed numerical cases](/reports/numerics.json).
- Use selected [hash maps, sets, queues, inline text, fixed lists and sorting](Generation.md#choose-storage-by-lifetime). The reference divides [Unity.Collections](/bindings/unity-collections/) into smaller groups and links types and operations to Unity’s documentation.
- The [41-source survey](Usage.md) now lists 2,036 of 3,536 member names and 50,467 of 57,125 static uses. All 176 surveyed Unity.Mathematics names are listed. Check argument types and runtime behavior separately.

## 0.16.0 · Collections, mathematics and jobs

**When upgrading**, install matching packages and rebuild your Lens. Keep container allocation inside runtime code. Schedule small workloads and profile the complete frame. The portable scheduler executes jobs synchronously.

- [Build a triangle](Compute.md#build-a-triangle-from-a-list) from a native list. Use a shared view to populate a Mesh and a Line Renderer. The example also runs in the [packaged SDK test](/reports/kit-triangle.json).
- [Explore Unity.Mathematics](/bindings/unity-mathematics/) by function, vector or matrix type. The reference groups swizzles by result length. The [numerical comparison](/reports/numerics.json) exercises 13,069 fixed cases from the installed Unity package. Fixed inputs cannot establish full overload or numerical parity.
- Filter the [API usage explorer](Usage.md) by namespace. On the 41-source survey the number of listed names rose from 1,739 to 1,932 of 3,536. Those names cover 49,826 of 57,125 static uses. These are name comparisons only. Unresolved code and exact overloads need a Unity build.
- [Replay a path job](Compute.md#replay-a-path-job) from the original Atrio demo scripts. Compare 128 frames of follower and particle motion between Unity and the exported program. The [Simulator run](/reports/path.json) also checks the baked path and live trajectory.
- [Schedule work](Compute.md#schedule-bounded-work) with selected job and particle interfaces. Native pointers, Burst execution and the Unity worker pool remain outside the standalone runtime.
- These changes were tested with Unity and the desktop Simulator. They have no new hardware measurements.

## 0.15.0 · Runtime objects and Unity API navigation

**When upgrading**, install matching packages and rebuild your standalone Lens. If a script used to remove an entire object by calling `Destroy(this)`, use `Destroy(gameObject)` for that result. The former now removes only the behaviour.

- [Browse bindings by namespace](/bindings/), jump to a type or member and follow links to the corresponding Unity documentation. Old member bookmarks still resolve.
- [Build a pair of growing cubes](Objects.md) with `AddComponent`, `Instantiate` and `Destroy`. A constant primitive type keeps the build small. Runtime selection preserves all six meshes, their materials and their default collider types.
- [Replay four frames](Objects.md#inspect-a-clone) and compare serialized state, private fields and repeated components. The standalone compiler also supports selected `ScriptableObject.CreateInstance` and named message calls. Use literal types and method names.
- [Run the PICO mesh generator](Objects.md#check-a-real-script) in a small test scene. The original generator produced twelve renderers that survived script removal. Complex native component removal and arbitrary dynamic type selection still need project-specific work.
- Verification covers Unity, Lens Studio Preview and Simulator. This release has no new hardware measurements.

## 0.14.0 · Two hands on a game screen

**When upgrading**, rebuild the standalone Lens and the private live host. Virtual touchscreen input is opt-in. Use the same kit for the Editor and Lens.

- Play [Glasswing](Touch.md) with two hands, one contact at a time or a mouse. The eleventh Arcade scene includes editable art and a five-pair flight. Use `PolyScreen` on the main camera to keep display dimensions and direct touch settings with each scene.
- Read [Enhanced Touch and raw controls](Touch.md#choose-the-api-for-your-project), individual finger lifetimes, 64-record history and selected wildcard input actions. The [29-frame comparison](Touch.md#replay-a-touch) checks 3,980 values against Unity. Legacy touch IDs now follow reusable slots.
- Enable a [virtual touchscreen](Player.md#enable-a-virtual-touchscreen) for Play to Lens. The Editor receives multiple contacts without changing global input settings. The 27-step Simulator test includes losing tracking on both hands. A separate [28-step live flight](/reports/live-wing.json) checks camera-projected input, both returned light positions and a restart.
- [Inspect Unity calls](Usage.md) across 41 pinned repositories or a local project. Unresolved code and exact overloads need separate review. Five original input scripts ran in a small [Simulator scene](/reports/touchlab.json).
- These changes have Unity and desktop Simulator coverage. Glasswing and live touchscreen behavior still need testing on glasses.

## 0.13.0 · Particle motion and XRI comfort

**When upgrading**, rebuild the standalone Lens and the Play to Lens host. Mesh particles can use a longer frame record. Game time now follows the exported maximum delta, while unscaled time reflects the elapsed frame. Check timed input and UI animations after a long frame.

- [Inspect 288 billboard poses](Effects.md#compare-billboard-corners), throw a folded particle, edit bursts and read collision events from C#. The [Starter Assets scene](/reports/xr-confetti.json) now renders its two original mesh bursts and their overlapping ring-buffer lifetimes.
- [Control an XRI vignette](Rig.md#control-a-vignette) with a locomotion source or an explicit provider. A 72-frame replay checks timing and projected geometry through a pause, reversal and overlapping requests.
- [Watch live changes](Player.md#preview-motion-and-effects) to particle vertices, edge color and aperture. The Simulator acknowledged 20 updates and snapshots over loopback.
- Small [planar effects](Projects.md#capture-effects) can begin decoding before their first draw. Verify cold starts, draw cost and the first interaction on SPECS. The new rendering paths have desktop coverage and still need a physical device check.

## 0.12.0 · Unity UI graphics and interaction

**When upgrading**, rebuild both your standalone Lens and Play to Lens host. Sprite identities, image parameters and mask passes have changed. Recheck hit areas and keep the Lens Studio Text2D preset available for clipped labels.

- [Compare six UI scenes](UI.md#compare-unity-ui-renders) with the original Unity camera captures. Change filled, tiled and sliced Images, swap sprites or update RawImage UVs while playing. Use readable sprite alpha for ray and fingertip hits.
- [Test focus and contact](UI.md#make-focus-and-contact-distinct) with Sprite Swap or an Animator controller. [Keep your dropdown template](UI.md#keep-your-dropdown-template) and edit menu options from C#. Duplicating a dropdown preserves its current options and links the copy to its own rows.
- [Try automatic scrollbars](Text.md#set-up-the-scroll-area) and [clip labels or artwork](Text.md#clip-text-and-images) with nested masks. Inspect the hard-edge and stencil limits.
- [Watch sprite and fill changes](Player.md#preview-a-material-edit) in Play to Lens. The Simulator confirmed 13 exchanges with Unity over loopback. The new UI features still need physical SPECS validation.

## 0.11.0 · Lit materials, wrist fades and live edits

**When upgrading**, rebuild standalone Lenses and the development host. Mesh data can include tangents, and live frames carry lighting and material changes. Check your normal maps and transparency against the quality profile you use for mobile.

- [Compare twelve surfaces](Rendering.md#compare-lit-materials) under directional, point and spot lights. The portable forward pass supports four lights per draw, ambient lighting, metallic and smoothness maps, normals, emission, occlusion and alpha clipping. Check the documented limits on shadows, reflections, extra passes and blend modes.
- The default XRI and XR Hands lines now use premultiplied gradients. Try [linear transparency](Rendering.md#blend-transparent-layers) when a translucent ray or surface crosses colored objects. The extra background read is optional.
- Use [material copies, property blocks and keywords](Rendering.md#change-a-material-from-c) from translated C#. A mesh that acquires a normal map at runtime can derive its tangent frame.
- Tune [finger colors and wrist transparency](Rig.md#check-the-wrist-fade) on the same tracked hand. Compare the default material with a locally installed XRI Hands Interaction Demo.
- [Preview material and light changes](Player.md#preview-a-material-edit) without restarting Unity Play Mode. On macOS, an optional [separate temporary folder](Build.md#choose-a-budget) can help when Lens Studio stalls at startup.

## 0.10.0 · XR Hands and Unity UI

**When upgrading**, rebuild standalone projects and Play to Lens together. The player now carries hit padding and renderer culling. Camera rays start at the near clipping plane. Recheck custom distance limits, especially where an object sits close to the camera.

- [Compare both XR Hands samples](Rig.md#compare-hand-update-costs) over 1,440 measured ticks. In Lens Studio Simulator, Gestures used 28% less median CPU time and HandVisualizer used 35% less. Physical performance still needs a new test.
- [Drag a marker outside its panel](UI.md#drag-beyond-a-button) using the translated C# event handlers. This release adds RectTransformUtility queries, pixel adjustment, layout flips, press and hover cameras, and signed raycast padding. Tilted and scaled panels keep their own local coordinate system.
- Added [renderer opacity, culling and independent fades](UI.md#keep-feedback-visible). Scaled fades pause with gameplay. A nested CanvasGroup can ignore ancestor opacity.
- The compiler now distinguishes reference loads from value copies. The runtime revisits dormant `Start` callbacks on creation and activation, shares pose calculations during a hand update and draws two-point ribbons with fewer calculations. No reduction in update phases is required.

## 0.9.0 · Wheel suspension, contact rules and Dusk Rally

**When upgrading**, rebuild standalone Lenses and rerun timed interactions. The default fixed step now preserves Unity’s project value when the volume requests the same frequency. An exact-threshold timer can move by one tick. Existing overrides at different rates still apply.

- Drive the [new mountain course](Physics.md#park-at-a-checkpoint) with two wheel motors and four XRI buttons. The Arcade project now includes ten editable scenes. The online replay uses measured travel for 182 braking trials, including the difference between opening a scene and instantiating it.
- Updated planar wheel springs, hinges, neighbouring edges and capsule contacts. Clones keep motor settings, keep connections inside the copied hierarchy and start with fresh motion. Compound shape queries preserve collider order.
- Added depth-aware `Physics2D.GetRayIntersection` variants, layer overrides, contact filtering, signed point velocities, continuous impact impulses and manual substeps. See [planar contacts and stepping](Physics.md#contacts-ray-depth-and-stepping) for limitations.
- Repeated the script-free comparison against Unity’s 2D physics examples five times. The [four remaining exceptions](Physics.md#what-happened-on-unity-s-own-examples) include a stable stack that still diverges. The scripted Simulator checks cover startup and selected actions for all 94 scenes.
- Expanded offline input coverage for the two private 2D projects. The [project guide](Projects.md) now distinguishes finishing a level from winning it. Neither project has been validated on glasses.

## 0.8.0 · Native 3D physics and Port Shift

**When upgrading**, install matching versions of the three packages. The default Adaptive setting now adds PhysX to selected standalone games. Check package size, initial overlaps, reset logic and any code that relies on collision order. Use Lens Studio **Simulator** for joints. The regular preview pane can show only the layout when native code is unavailable.

- Added native rigid bodies, materials, compound colliders, continuous collision detection, fixed, hinge, spring, character and configurable joints, drives and break events. Added interpolated render poses for 3D and 2D bodies.
- Added [Port Shift](Physics.md#time-a-crane-release), the ninth Arcade sample. Release cargo from a moving crane using either a ray or a direct poke. The game scores actual dock contacts.
- Improved 3D penetration, sweeps and collider queries. The [3D comparison](Physics.md#what-changes-with-physx) includes all 4,800 recorded body poses, numerical tolerances and a corner case that still produces an extra hit.
- Fixed V-sign recognition after slow frames. Unity and the Lens start counting a hold from the first matching pose and ignore the interval before the gesture appeared.
- Added PS315, PS316 and PS317 diagnostics and standalone third-party notices. The [feature matrix](Compatibility.md) covers solver boundaries. Physical performance of the new solver still needs measurement.

## 0.7.0 · Physics and touchable panels

[Compare a cast](Physics.md#compare-a-cast), [touch a 2D panel](Panels.md#put-the-panel-within-reach) or inspect [94 Unity physics scenes](Physics.md#what-happened-on-unity-s-own-examples). Rebuild the scene after upgrading all three packages. **Adaptive** can include the larger Box2D module and change contact behavior. Rerun movement and package-size checks.

- Added triangle and convex MeshCollider queries, 3D shape sweeps, rigidbody sweeps and selected penetration corrections. PS121 now flags bounds fallback. Deep box contact directions can differ appreciably.
- Added nine Joint2D types, five effectors, manual steps, contact masks and filters, casts and Rigidbody2D.Slide. Of 54 examples with dynamic bodies in the script-free comparison, 39 met the position and rotation tolerances throughout.
- Added [editable meshes](Rendering.md#change-a-mesh-at-runtime), custom collider shapes, generated 2D meshes and box and polygon collider updates for auto-tiled sprites.
- Added [OnGUI controls](UI.md#immediate-mode-controls), screen distance and width settings, and panel presses and drags with a tracked index finger. These paths have Simulator coverage. Test tracking and performance on glasses.

## 0.6.0 · Input actions and XRI rigs

[Inspect a ray](Input.md#inspect-a-ray) from the Unity test scene or [check an existing rig](Rig.md) without adding a second set of hands. The six XR audit scenes no longer emit PS407. They still have other warnings. Review [the full matrix](Compatibility.md) and the [signed simulator traces](/validation/#original-unity-projects).

- Added selected runtime and serialized action bindings, processors, interaction phases, XRI fallbacks and controller input adapters. Compare 330 action states with Play Mode in the [input tests](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/input-pipeline.test.mjs).
- Added projectile and Bézier rays, snap volumes, head or supplied gaze, interaction readers, grab movement modes, distance controls, stabilization and hand menus. Check throw velocity and collision response on your own objects.
- Improved UI Toolkit collider tracking, panel dismissal and handling of multiple hand sources. The World Space UI replay covers poke and far selection from 15 to 120 Hz.
- Added haptic routing and a private [Bluetooth gamepad option](Input.md#test-haptics-and-a-bluetooth-gamepad). The adapter skips native sessions in the editor after crashes in early tests. The hardware path remains unverified. Keep this setting off in distribution builds.

## 0.5.0 · 2D lighting and effects

[Compare three lighting tests](Panels.md) and [inspect signed project builds](/validation/#original-unity-projects). The two silent sample games fit within the default budget. Both have simulator playthroughs for selected actions. Neither has a measured hardware frame rate.

- Added selected Shader Graph vertex and pixel operations on sprites, tiles, particles and lines. Check PS170 for translated programs and PS171 for fallbacks.
- Added normal map response, camera-specific light buffers, selected 2D shadow casters and background refraction. The [VFX Graph baker](Projects.md) captures delayed and transparent effects.
- [Editable terrain](Panels.md) now rebuilds selected CompositeCollider2D shapes, including manual generation. PS127 identifies cases that stay baked.
- [LineRenderer](Rendering.md) preserves width and color keys, textured gradients, rounded ends and corners. Shuriken noise uses a portable field. Verify highlights, shadow edges, particle motion and ray width on the target.
- The full XRI Hands sample stalled on two simulator launches before succeeding on repeat attempts. A successful launch does not establish cold-start reliability.

**Upgrade** all three packages together. Bake Visual Effect Graphs again in Edit Mode, rebuild the Lens and check size. Additional effect textures can increase the export. Rebuild the Play to Lens preview before sending line data. The previous [0.4.0 SDK](/downloads/polyspecs-0.4.0.zip) and [0.4.0 starter](/downloads/polyspecs-arcade-0.4.0.zip) remain available.

## 0.4.0 · Existing Unity projects

The standalone exporter can now build the tested XR Hands and XRI sample scenes plus two complete, multi-scene 2D project bundles. [Inspect the signed sizes and interaction traces](/validation/#original-unity-projects). The SDK includes eight original samples. Obtain Unity’s projects separately.

- Follow the [2D guide](Panels.md) to place an orthographic game on a panel and use both hands for movement and pointing. Added multi-scene loading, selected Resources operations, camera tracking, editable tilemaps, sprite masks, sorting and portable 2D lighting.
- Added [XRI locomotion, feedback and rig checks](Rig.md), swept character motion, blend shapes, transform constraints, SpriteSkin, 2D IK and polygon collisions.
- Added UI Toolkit controls, uGUI layout groups and fitters, Input System mappings, material state changes and local silent video. Expanded the compiler for collection, pooling, delegate, virtual method and iterator patterns found in real projects.
- The [project guide](Projects.md) explains VFX Graph baking, missing effects, the Gem Hunter build-list repair and Happy Harvest controls. These trials use 2048-pixel texture caps and exclude audio. Hardware performance and full graphics parity remain open.

**Upgrade**. Update all three packages together. For 2D games, check the main camera and screen aspect after upgrading. A standalone orthographic project without a PolyVolume now opens on a panel. Rebuild both the host and the Lens for Play to Lens before pairing.

## 0.3.0 · Articulated hands

[Hand Lab](Hands.md) now includes two original skinned gloves and independent **Mesh**, **Bones** and **Estimates** controls. Open the updated scene or generate a new one from **Tools / PolySpecs / Samples / Hand Lab**. Existing scenes keep their original layout.

- Added **Tools / PolySpecs / XR / Add hand meshes**, 26-joint skeleton drivers and tracking-based mesh visibility.
- Corrected finger and thumb rotations and opaque material depth handling. The Unity Hands Simulator and the Lens runtime now use the same palm frame.
- Added standalone group ordering, near and far casting, hand pose drivers and line rendering for selected XRI rigs. Check warnings for unsupported filters and controller input.
- Ran the stock XR Hands HandVisualizer and Gestures scenes in Lens Studio. A wearer checked the corrected mesh-only build. The full Gestures scene felt slow on glasses and still needs performance work.

Upgrade all three packages together and regenerate your player. The previous [0.2.0 SDK](/downloads/polyspecs-0.2.0.zip) and [0.2.0 starter](/downloads/polyspecs-arcade-0.2.0.zip) remain available.

## 0.2.0 · World-space forms

[Download the complete Unity project](Arcade.md) or [install the current kit](Install.md) and generate [Beacon Atlas](Text.md). The eighth sample uses a scrollable chart and a three-letter call sign field. You can play it with a fingertip, a ray or a keyboard.

- Added uGUI and TMP text fields, built-in validation, change and submission callbacks and character limits. The live player requires explicit keyboard opt-in.
- Added ScrollRect drag capture, linked scrollbars, inertia, rectangular clipping and nested hit tests. A drag cancels a pending row click.
- Added selection callbacks, EventSystem queries and directional navigation lookups. Live snapshots now include CanvasRenderer tints, raycast flags and mask changes.
- Fixed an unexpected scene refresh when Unity created its first input helper. Requests from a previous scene or a different preview cannot edit the active field.

Upgrade all three packages together. Rebuild private players and update any separately hosted relay to use the new keyboard protocol. The earlier [0.1.0 kit](/downloads/polyspecs-0.1.0.zip) remains available with its [published checksum](/downloads/SHA256SUMS.txt).

## 0.1.0 · Developer preview

The first PolySpecs kit includes three Unity packages, a Lens Studio runtime, native helpers for device and simulator and seven editable sample scenes. The supported workflow targets Unity 6000.2.6f2, XR Interaction Toolkit 3.7, XR Hands 1.10, Lens Studio 5.25.2 and SPECS 27.

### Hand interaction

- Added measured finger markers, near and far indicators, hover and press animations, a pinch reticle and skeletons with estimated-joint colors.
- Corrected camera-relative hand placement. One world-to-volume conversion now handles attachment poses. Native world-space aim rays use the same volume transform.
- Improved the right-hand V sign in Orbit Foundry. It accepts fingers bent at the knuckles and tolerates short tracking interruptions.
- Added stock XR Poke Interactor support for the Hand Lab controls, with per-hand **UI Interaction**, contact timing and filtered 3D buttons.

### Play to Lens

The live player renders pointer and skeleton visuals locally. The Unity panel counts Lens Studio previews separately from physical SPECS and reports when a device mounts a snapshot. A dedicated encrypted WSS tunnel option is available for development networks where direct connections fail.

### Builds

The default budget is 23 MB. Standalone builds check final package bytes and the embedded signature. The 25,000,000-byte limit is enforced even when the configured budget is larger. Large projects can fail the size check.

### Before upgrading

Use the three package tarballs from one kit. Keep existing projects under version control. Stop any running live session, forget the old keys, update the packages and rebuild the host. New editor tooling or visuals may require regenerating a sample in a fresh folder. Preserve any changes to the existing scene.

Review [supported features](Compatibility.md), [device observations](../Validation/device.md) and [build guidance](Build.md) before using this preview for a production project.
