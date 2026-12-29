# Supported features

PolySpecs works best with compact URP games, interactive 3D scenes and 2D games on a spatial panel. Standalone builds translate supported C# methods and assets into a Lens. The Unity player and CLR stay out of the package.

For a release comparison, see the [parity benchmark](Benchmark.md). It separates behavior tests from API name counts. See [third-party packages](Packages.md) for comparisons against installed assemblies and example scenes.

## Will my project work?

1. **Check your dependencies.** Look up a [Unity API by namespace](https://polyspecs.dev/bindings/) or [scan your scripts](Usage.md#scan-a-local-project). Review any custom rendering, plugins, threading and runtime asset loading first.
2. **Test one complete action.** Run **Tools / PolySpecs / Build and Preview / Analyze** on the entry scene. Resolve errors, review warnings and compare one playable loop in Unity and the simulator.
3. **Verify the device.** Check the signed [package size](Build.md), then test tracking, text entry and sustained frame time [on glasses](Device.md).

For a project that depends on unsupported Unity libraries, try [Play to Lens](Player.md) while adapting its standalone code. HDRP and DOTS need a separate implementation. Check the build requirements for [compute shaders](GPU.md) and [portable plugins](NativePlugins.md).

## Choose a build mode

| Mode | Gameplay | Rendering | Best use |
| --- | --- | --- | --- |
| Standalone | Reachable C# methods translated ahead of time | Lens scene objects and components | Run a game without a connected Mac |
| Geometry only | Scripts omitted | Same portable visuals | Locate scene, material, geometry and size failures |
| Play to Lens | Your Unity Editor with project dependencies | Lens replica driven by scene data | Iterate and test real Unity logic with tracked input |

**Tested scope** identifies a specific operation with a test or sample. **Partial** flags known limits in that area. No row certifies every overload or project configuration. These entries describe standalone export.

The default target uses Unity 6.7 LTS (6000.7.1f1) on Apple silicon, URP 17.7.0, Input System 6.7.0, uGUI 2.7.0, XRI 3.7.0, XR Hands 1.10.0, Lens Studio 5.25.2 and SPECS 27.

## C# and scene objects

| Feature | Standalone | Scope and limits |
| --- | --- | --- |
| GameObjects, Transform, tags, active states | Tested scope | Entry scene and selected build scenes, including inactive children. EditorOnly and PolyIgnore roots are excluded. |
| C# MonoBehaviours | Partial | Reachable lifecycle, collision and event methods. Numerical operations, 64-bit integers, selected collections, delegates, virtual and interface calls, iterators, pooling and static initialization. Single-precision storage for scalar float slots. Intermediate arithmetic and some library calls can still differ. Closed generics and selected reflection queries require retained types and methods. Dynamic IL, general threads and arbitrary native plugins remain outside standalone execution. |
| [Managed dependencies](Packages.md) | Partial | Player code from scripts, assembly definitions and referenced managed plugins. Includes startup methods, delegates, interface dispatch, selected async continuations and PlayerLoop callbacks. Inspect the exact dependencies your game reaches. |
| [Coroutines](Async.md#wait-for-a-game-condition) | Partial | Named and direct starts, nested iterators, cancellation, predicates, timeouts and asynchronous scene activation. Timing depends on frame rate. |
| [Tasks and async code](Async.md) | Partial | Task, ValueTask, Unity Awaitable, thread delegates, thread-local storage, timers, cancellation and wait handles. Work runs cooperatively. Parallel execution and waits that require the next frame need adaptation. |
| [Native code](NativePlugins.md) | Partial | Portable C ABI calls through DllImport, selected blittable layouts, arrays, callbacks and handles. Requires matching source or static libraries. No arbitrary loading of desktop binaries. |
| Strings and collections | Partial | Ordinal and culture-aware comparisons, casing, search, string comparers and managed sorted sets, lists and [serialized dictionaries](Objects.md#keep-a-dictionary-on-a-component). [Comparison results](../Validation/simulator/lexical.json) cover a fixed set of cultures and keys. |
| [Compressed data](LocalAssets.md#read-a-compressed-save) | Partial | Deflate, GZip and ZIP streams. Keep expanded data within the game’s memory budget. |
| Formatting, dates and patterns | Partial | Custom formatters, selected number providers, parsing, conversions and Gregorian formats. Keep culture names as literals or pass constant IDs to CultureInfo. The regex interpreter has a work limit. |
| [Grid games](Lightwell.md) | Partial | Integer coordinates, rectangle and bounds iteration, managed queues, stacks, sets and dictionary views. Check your [collection methods](https://polyspecs.dev/bindings/system-collections-generic/) and comparer types. |
| [Burst storage](Compute.md#share-one-value-across-jobs) | Partial | SharedStatic values, pointer views and type hashes. Managed execution only. The Lens cannot load or run a Burst binary. |
| [Collections](Compute.md#choose-an-owner) | Partial | Checked element storage and shared views for selected NativeArray, NativeSlice, NativeList and NativeReference calls. [Streams, packets, native text and bit arrays](Jobs.md#keep-storage-valid), [hash tables, queues, fixed lists, UTF-8 strings and sorting](Generation.md#choose-storage-by-lifetime), checked pointer views and strided slices. Arbitrary process pointers and custom allocators are unavailable. |
| [JSON saves](Objects.md#save-shared-objects) | Partial | Typed records, collections, overwrite, callbacks and shared managed references, including cycles. Keep concrete types in the build. Use stable IDs across sessions. |
| [Mathematics](Numerics.md) | Partial | [Recorded calls](Numerics.md#check-the-scope) for the Unity 6.7 Mathematics module on nine sets of inputs and 24 UnityEngine value types on ten sets. Includes vectors, matrices, quaternions, rigid and affine transforms, [procedural noise](Compute.md#check-a-procedural-mesh), [seeded streams and hashes](Generation.md). Precision and overflow can differ. |
| [Jobs](Compute.md#schedule-bounded-work) | Partial | Single, indexed, batch, filter, list-dependent, particle and [transform jobs](Compute.md#move-a-group-of-transforms) finish synchronously on the script thread. [Compare scheduled sorting, deferred lengths and a custom producer](Jobs.md). No Burst execution, parallelism or ECS. |
| [Rectangular arrays and spans](Compute.md#share-a-buffer) | Partial | Rank 2 through 8, row-major access, bounded copies, array-backed spans, slices and selected string views. Includes bounded stack allocation, pinning and selected MemoryMarshal operations. Preserve buffer lifetime. |
| [Hierarchy](Objects.md#track-a-hierarchy-through-a-level-change) | Partial | Transform handles, direct children and descendant traversal, span transforms, ordered components, bulk cloning, activation and scene moves. Check handle validity again after unload. |
| [Game clock](Games.md#record-a-fixed-simulation-rate) | Partial | Rational and discrete times, capture rates, fixed steps and time scale. A chosen simulation rate does not guarantee elapsed frame time. |
| [Object lifetimes](Objects.md) | Partial | Add concrete project behaviours, follow supported dependencies, send literal messages, clone live serialized fields and remove individual scripts. Repeated components keep distinct references. Native component teardown varies. |
| Prefab instantiation | Partial | Captured hierarchies, internal references and selected parent-dependent layout. |
| [Addressables](LocalAssets.md#choose-what-ships) | Partial | Local assets, [named sprites and atlases](LocalAssets.md#load-a-sprite-by-name), [scenes](LocalAssets.md#load-a-local-scene), [labels and groups](LocalAssets.md#load-a-group-by-label), location queries, Inspector references, tasks, coroutine loads, shared dependencies, instantiation and release. Remote catalogs and custom providers need adaptation. |
| [AssetBundles](AssetBundles.md) | Partial | UnityFS 6–9 with serialized files 22 or 26. File, memory, stream and web loading, linked script data, prefab components, Inspector events and selected physics shapes. Check the [content matrix](AssetBundles.md#choose-content-and-compression) before using streamed scenes, custom shaders or stripped trees. |
| [Resources and TextAsset](LocalAssets.md#read-text-and-binary-data) | Partial | Literal Load, LoadAll and LoadAsync paths. Imported text, original bytes and selected file operations. |
| [ScriptableObject](Objects.md#create-a-runtime-asset) | Partial | Shared asset references, selected CreateInstance calls, live clones, initializers and serialization callbacks. Managed reference graphs and third-party asset types require separate tests. |
| [HttpClient](Requests.md#use-httpclient) | Partial | Managed request and response messages, delegating handlers, headers, content, cancellation, redirect and cookie options, gzip and deflate. Uses the same web origins and optional endpoint as UnityWebRequest. The host buffers responses and owns sockets and TLS. |
| [UnityWebRequest](Requests.md) | Partial | GET, POST, PUT, PATCH and DELETE, headers, cookies, forms, file and native buffers, texture and audio handlers. Use the same-origin endpoint for HEAD, OPTIONS, per-hop redirects, response trailers and version checks. The host buffers transfers and controls TLS. |
| [Persistence](LocalAssets.md) | Partial | PlayerPrefs and a private file tree with directories, streams and text or binary data. No host filesystem access. |
| App lifecycle | Partial | Pause, focus, restart, bundled single and additive loads, active scene changes, selected asynchronous operations, unload and persistent roots. No runtime download of new scenes. |

## Rendering and cameras

| Feature | Standalone | Scope and limits |
| --- | --- | --- |
| MeshRenderer | Tested scope | Triangle submeshes. Quantized attributes and winding changes. Check split and size diagnostics for large meshes. |
| [Terrain and heightmaps](Terrain.md) | Partial | Heights, holes, layer painting, tree and detail prototypes, shared colliders and navigation sources. Use 129 samples per side for matching render and collision grids. Check vegetation density and distance culling after edits. |
| [Runtime meshes](Rendering.md#change-a-mesh-at-runtime) | Partial | MeshFilter copies, shared data, CPU triangle and vertex updates, [renderer overrides and mesh buffers](Rendering.md#override-a-vertex-channel), Collider2D.CreateMesh and MeshCollider.sharedMesh reassignment. Check topology, recalculated attributes and upload cost. |
| [URP forward passes](Rendering.md#translate-a-forward-shader) | Partial | Single-pass opaque metallic surfaces with standard transforms, tint and smoothness. Compare lighting, fog and shadows. |
| [Baked lighting](Rendering.md#check-baked-lighting) | Partial | Non-directional and directional lightmaps, per-renderer UV transforms, Blend Probes and probe data. Check mixed lighting, atlas precision and probe interpolation on the intended scene. |
| [Materials](Rendering.md#compare-lit-materials) | Partial | Selected Lit, Simple Lit, Standard and unlit surfaces. Metallic, smoothness, normal, occlusion and emission maps, cutout, transparent blending, material instances, indexed property blocks and selected keywords. Selected URP [mesh](Rendering.md#translate-a-mesh-shader-graph) and [sprite graphs](Panels.md#bring-over-a-shader-graph) translate to Lens materials. Review PS170 and PS171. General HLSL and deferred rendering need separate work. |
| [LineRenderer](Rendering.md) | Partial | Textured vertex colors, width curves, five UV modes, loops, rounded caps and corners, masks, world and local points, simplification. One surface, approximate Static UVs and no general lit-line support. |
| [Lighting](Rendering.md#budget-for-lighting) | Partial | Up to four directional, point or spot lights per draw with range, cone angles and masks. An ambient probe contributes indirect light. [Local probes](Cameras.md#capture-a-reflection) and the default environment provide approximate glossy reflections. No 3D shadow maps. |
| Camera and space | Partial | One presentation camera, [URP stacks](Cameras.md#stack-urp-cameras), initial alignment, optional follow, orientation, viewer offset and recenter. Orthographic scenes without a PolyVolume default to a panel. For perspective or runtime cameras choose [Game view on screen](Panels.md#use-a-perspective-camera). Selected Cinemachine 3 tracking, composition, blends and 2D confinement. The OS compositor controls the physical view. |
| [Split screens](Multiplayer.md#compare-camera-views) | Partial | Game screen viewports, camera depth, shared HUD and a static sky capture. Compare the same shot at frames 2, 30 and 60 with a separate Editor launch or the continuous 20-scene player. |
| [Game cameras and URP overlays](Cameras.md) | Partial | Orthographic or perspective texture views, physical gate fit, selected matrices, off-center windows and ordered base and overlay layers. Up to eight active views. [Render requests](Cameras.md#render-a-camera-on-demand) for 2D targets. Check oblique clip edges, custom projections and transparent surfaces. |
| [Reflection probes and cubes](Cameras.md#capture-a-reflection) | Partial | Baked and realtime probes, box projection, two-probe selection, masked face updates and cube copies. Captures can span frames. Review seams, sky color, edge blending and roughness. |
| [Culling groups](Cameras.md#track-markers-in-a-camera) | Partial | Camera frustum, distance bands, live sphere arrays, state callbacks and paged queries. No baked occlusion data. |
| [Custom Render Texture](Cameras.md#update-a-custom-texture) | Partial | Single-sample 2D targets, queued updates, dependencies, zones, double buffers and shader passes compiled to compute kernels. Check formats and the pass restrictions in PS495. |
| [RenderTexture and image copies](Cameras.md#budget-a-render-target) | Partial | Explicit 2D and cube targets, RawImage, material feeds, selected face and region copies, GL clear, selected descriptors and [same-tick camera reads](Cameras.md#read-a-camera-image-in-the-same-tick) from supported script entry points. One sampled mip, RGBA8, maximum 1,024 pixels per edge and 4,194,304 reserved color pixels. No physical camera readback. |
| [Compute shaders and readback](GPU.md) | Partial | HLSL kernels, keyword variants, direct and indirect dispatch, buffer uploads, typed images and staged readback. Metal Simulator comparisons. Offscreen Vulkan on glasses still needs device validation. No GPU overlap guarantee. |
| [Draw commands](Cameras.md#draw-meshes-from-c) | Partial | Managed transform arrays and lists, property blocks, camera events, command buffer pooling and selected scriptable render callbacks. Shared geometry with up to 1,023 instances per call. Indirect and procedural draws, deferred attachments and arbitrary shader passes need adaptation. |
| [URP renderer features](RendererFeatures.md) | Partial | [Render Objects and measured Full Screen Pass effects](RendererFeatures.md#compare-camera-passes), plus custom camera passes in Render Graph and compatibility mode. Layer and frustum culling, renderer lists, stencil masks, layer and queue filtering, color clears, copies and fixed 3 × 3 filters. Check custom render states. Physical viewer readback, arbitrary Render Graph compute passes and deferred attachments are unavailable. |
| [Volumes and color grading](Volumes.md) | Partial | Local and global URP profiles, [Built-in Post Processing 3.5.4](Volumes.md#use-a-built-in-camera), camera triggers, stack updates, curves, color lookup, tonemapping and optical effects on game images. Approximate bloom and grain. No temporal post-processing, depth of field or screen-space flares. |
| [Quality and detail](Performance.md#change-detail-with-distance) | Partial | Per-view LODGroup selection, thresholds, quality levels, URP settings and game-screen scale. Direct level switches. No shader cross-fades, automatic billboards or device refresh changes. |
| [Host and frame timing](Performance.md) | Partial | Application events, capability queries, session cache, CPU timing, named scopes, selected gizmos and timed lines. No Unity Profiler connection, hardware counters, GPU timestamps or device identifiers. |

## Sprites, effects and media

| Feature | Standalone | Scope and limits |
| --- | --- | --- |
| [Runtime sprites](Sprites.md) | Partial | Image decoding and encoding, atlas packing, sprite creation and cloning, geometry, outlines, native streams and blend frames. Compare tight mesh outlines, custom materials and transparency. |
| [Sprites and tiles](Panels.md) | Partial | Atlas, sprite libraries, skinning, nine-slicing, tiled rendering, masking, sorting groups, editable maps, RuleTile variants and prefabs. Check custom rules and complex sorting. |
| URP 2D | Partial | Sorting layers, camera-specific buffers, secondary normals, selected shadow casters and four blend styles. Inspect highlights at overlapping lamps, silhouettes, softness, volumetric effects and post-processing. |
| [Particle effects](Effects.md) | Partial | Shuriken billboards, stretched quads, mesh batches, three-axis spin, bursts, ring buffers, orbital motion, sprite sheets, [trails and ribbons](RibbonFlight.md), [sub-emitters and trigger events](Effects.md#spawn-sparks-and-track-a-trigger), custom data, mesh readback and swept 3D impacts. Custom GPU consumption of extra streams needs a material port. Check PS142 and PS173. VFX Graph uses cached planar frames and selected refraction maps. Output events need an adapter. |
| [Video](Movies.md) | Partial | Clips, local files and buffered MP4 URLs. Independent players, camera planes, materials, render textures and per-track audio for imported clips. Check device timing, memory and audio sync. No live streams, reverse playback or raw audio samples. |
| [Audio](Audio.md) | Partial | Up to 32 voices, stereo music, PCM and Vorbis, pitch, pan, seek, loops, [snapshots and source filters](Audio.md#change-a-mix-during-play), generated clips, waveform and spectrum reads. No additional mixer DSP inserts or sample-accurate scheduling. Live playback stays on the Unity host. |

## Animation, physics and navigation

| Feature | Standalone | Scope and limits |
| --- | --- | --- |
| Animator and Animation | Partial | Generic transform tracks and [root motion](Rendering.md#move-a-generic-rig), [animated fields and material blocks](Rendering.md#animate-a-component-or-material), [state callbacks](Rendering.md#react-to-state-changes), nested transitions, [interruption order and controller overrides](Animation.md#interrupt-a-transition), triggers, skinning and [blend trees, clip events and legacy queues](Animation.md). Check crossfades, multiple layers, closely spaced motions and custom bindings. [Humanoid clips](Humanoid.md) are fitted per exported Avatar. [Interactive IK and muscle edits](Humanoid.md#move-a-character-at-runtime) use a calibrated rig. Bend hints and recovered muscle values can differ. Check custom state behaviors separately. |
| [PlayableGraph](Playables.md#blend-two-clips) | Partial | Manual and frame clocks, script behaviors and outputs, clips, controller playback, animation mixers, additive layers and Generic transform masks. Use the [graph member list](https://polyspecs.dev/bindings/unityengine-playables/). Test blends and scrubbing at track boundaries. |
| [Timeline](Playables.md#bind-a-timeline) | Partial | Director playback, generic and exposed bindings, animation, activation, groups, selected signals and translated script tracks. [Audio tracks](Playables.md#cue-sound-on-a-timeline) support overlapping cues and mixer curves. Control tracks, sample-accurate DSP timing, custom notifications and arbitrary parameter curves have gaps. Check PS175. |
| [Skinning](Animation.md#test-an-optimized-character) | Partial | Optimized rig export, variable-length weight data, blend shapes, weight curves, CPU pose baking and selected 2D IK solvers. The Lens draw uses up to four normalized weights per vertex. |
| [Cloth](Cloth.md) | Partial | Standalone NvCloth simulation, skinned pins, collision spheres and capsules, motion constraints and fades. Check layered fabric and negative surface offsets separately. |
| [Vehicles](Multiplayer.md#set-up-a-vehicle) | Partial | WheelCollider, road contacts, suspension, steering, torque and friction settings on a PhysX chassis. Up to 20 wheels per vehicle. Tire forces and stopping distances can differ. |
| [3D physics](Physics.md) | Partial | Native PhysX for dynamic and kinematic actors, materials, compound colliders, continuous detection, five 3D joint types and [batched queries](Physics.md#batch-3d-queries). Use [articulations](Physics.md#drive-a-joint-chain) for chains up to 64 links. [CharacterController](Physics.md#check-steps-and-slopes) uses native motion for compatible capsules and a portable sweep otherwise. [Contact modification](Physics.md#change-a-collision-before-the-bounce) requires PhysX. PS121 means a mesh uses bounds. Check joint limits, seams, sleep timing and high-speed impacts. |
| [Physics Core 2D](PhysicsCore.md) | Partial | `Unity.U2D.Physics` worlds, geometry, queries, contact events, joint solvers, snapshots, drawing and transform callbacks. [Compare Pinball](PhysicsCore.md#compare-pinball) and [check frame times](PhysicsCore.md#choose-a-test-scene). Separate from component-based `Rigidbody2D` physics. |
| [2D physics](Physics.md) | Partial | Script and native Box2D, nine joint types, five effector types, manual steps and substeps, contact filters and impulses, depth-aware ray intersections, casts and Slide. [Allocator results](Physics.md#allocate-results-for-one-query), [contact callbacks](Physics.md#keep-a-contact-after-the-callback), polygon, edge, custom shapes, composite and [tile scripts](Panels.md#check-a-tile-script). PS127 marks baked composites. Complex stacks and chained constraints can drift. [Five loads per scene](Physics.md#inspect-the-2d-measurements) matched all sampled poses within 1 cm and 1° in 54 of 54 scenes against the desktop player and 51 against the Editor. |
| [Baked navigation](Navigation.md#use-a-baked-surface) | Partial | Surface instances, area filters and costs, projected queries, paths, wide and point links, [queued agent paths](Navigation.md#queue-more-than-one-agent) and local avoidance. Coarse triangles omit detailed heights and implicit links. |
| [Runtime navigation](Navigation.md#build-at-runtime) | Partial | Recast module for mesh, primitive collider and modifier sources. Queued rebuilds run on the main thread. Geometry, tile budgets and obstacle silhouettes can change a path. |

## UI and text

| Feature | Standalone | Scope and limits |
| --- | --- | --- |
| [UI](UI.md) | Partial | TextMesh, TMP text, world-space uGUI Button, Toggle, ToggleGroup, Slider, Dropdown, TMP_Dropdown and Scrollbar. Authored menu rows, mutable options, multi-select flags, color tints, sprite swaps and selected Animator transitions. Font substitutions and custom templates need inspection. |
| [Image and RawImage](UI.md#compare-unity-ui-renders) | Partial | Fill and sprite animation, sliced borders, bounded tiling, native sizing, UV edits, sprite mesh, aspect preservation and readable-sprite hit testing. Test packed atlases and extreme tile counts. |
| [UI coordinates and feedback](UI.md#drag-beyond-a-button) | Partial | RectTransformUtility queries, flips, canvas metadata, per-edge raycast padding, graphic tint, renderer fades and group opacity. Uses a single virtual game view. Test rotated pixel snapping, multiple displays and camera overlays in the target scene. |
| [OnGUI](UI.md#immediate-mode-controls) | Partial | Screen-space labels, buttons, toggles, sliders, toolbars, text and selected GUILayout groups. One portable event pass per frame. |
| [Custom graphics](UI.md#draw-a-custom-graphic) | Partial | Selected Graphic and MaskableGraphic callbacks, shared worker mesh, VertexHelper, vertex color, clipping and selected mesh effects. Built-in Image and Text mesh overrides and general shader passes need adapters. |
| [Screen pointers](UI.md#read-a-screen-pointer) | Partial | EventSystem queries with Graphic, Physics and Physics 2D Raycasters. The XR callback carries its own tracked hit. One display, with built-in filters only. |
| [Legacy text](Text.md#size-a-runtime-label) | Partial | Runtime size, alignment, style, overflow, selected preferred sizes and effects. Uses the Lens font face. Best fit, glyph appearance and wrapping can differ. |
| [Runtime controls](Text.md#build-controls-at-runtime) | Partial | uGUI and TMP factories, selection, legacy InputField validation and editing, selected TMP input and dropdown flows. Test custom fonts, text composition and the floating keyboard on glasses. |
| [Focus and navigation](InputMenus.md) | Partial | One active EventSystem, automatic and explicit navigation, repeat, sliders, submit, cancel and pointer actions on Input System UI Input Module. Check custom modules and simultaneous pointers separately. |
| [Scrolling](Text.md) | Partial | ScrollRect drag, velocity, inertia, elasticity and permanent or automatic scrollbar links. Expansion needs a compatible hierarchy. Use an unrotated content object with unit scale. |
| [Masks](Text.md#clip-text-and-images) | Partial | Image and RawImage stencil writers, nested hard RectMask2D, partial glyphs with the Text2D preset. Unsupported or excess writers can fall back to rectangular bounds. No soft edges. |
| [Text input](Composition.md) | Partial | Single and multiline uGUI and TMP fields, validation callbacks, TMP regex and validator assets, selection, composition, submit and end edit. Play to Lens requires opt-in and excludes password and read-only fields. Test device keyboards, caret and font coverage. |
| [UI Toolkit](Toolkit.md) | Partial | Measured UXML, code-built elements, [grids and custom controls](Elements.md), [directional navigation](Toolkit.md#navigate-without-a-pointer), [world-space poke](Toolkit.md#poke-a-world-space-document), multi-pointer capture, bindings, list recycling and [live render targets](Toolkit.md#display-a-panel-on-a-mesh). Recheck custom USS and dynamic layouts. |
| [Fields and lists](Forms.md) | Partial | Text and numeric fields, range sliders, selection, delayed changes, editable ListView rows and ScrollView paging. Prefer fixed heights. Verify keyboard layouts and nested scrolling. |
| [USS and motion](Forms.md#change-styles-at-runtime) | Partial | Selected selectors, interaction states, [USS variables and custom values](Forms.md#read-custom-uss-values), theme changes and C# style animations. Check PS195, font metrics and generated controls. |
| [Localized labels](Elements.md#localize-a-label) | Partial | Local string tables, locale changes, selected Smart Strings and variable updates. Review PS581. Test other providers and asset loading separately. |
| [Runtime bindings](Toolkit.md#bind-the-score) | Partial | Four DataBinding modes, property paths, selected converters and change notifications on compiled game types. The bridge precomputes the available members. |
| [Custom UI painting](Toolkit.md#draw-on-demand) | Partial | Painter2D paths and MeshGenerationContext geometry. Detached painters, vector image export and arbitrary shaders are outside this path. |

## Input and XR

| Feature | Standalone | Scope and limits |
| --- | --- | --- |
| [Input Manager](Input.md#keep-existing-input-manager-controls) | Partial | Named axes, smoothing, keyboard and mouse edges, hand stick and joystick snapshots. A connected device name cannot establish OS driver support. |
| [Input System](Input.md) | Partial | Project-wide, serialized and generated actions, on-screen controls, runtime maps, [virtual mouse and gamepad actions](Input.md#run-the-unity-input-samples), path queries, masks, C# processors, [typed composites, interactions and XRI sectors](Interactions.md). [Logical keys and IME events](Composition.md) use sampled input. Events can collapse between frames. [Test custom layouts](Input.md#test-a-custom-device-layout) and device timing. |
| [Input recording](InputRecording.md) | Partial | Input Recorder, binary traces, state and delta events, [device resets and state copies](Input.md#reset-a-device-without-firing-a-tap), monitors and replay on separate devices. Includes virtual pens, touchscreens and selected XR layouts. A layout can accept injected packets. Native HID drivers still need host integration. |
| [Input settings](InputMenus.md) | Partial | Change bindings and scoped processor, interaction and composite parameters. Unity’s Rebinding UI sample matches 25 menu and gameplay observations in the Simulator. Confirm physical controller lights and device event rates on hardware. |
| [Rebinding and PlayerInput](Rebinding.md) | Partial | Four PlayerInput notification modes, prefab joins, user pairing, binding labels, filtering and JSON overrides. [PlayerInputManager](Multiplayer.md#join-a-local-game) joins by button, action or script. One physical pad through the experimental Bluetooth adapter. A direct panel poke stays a pointer. |
| [Multi-touch](Touch.md) | Partial | Legacy input, Enhanced Touch, raw contacts, wildcard controls, custom composites and two hand rays. Contact radius and pressure can come from supplied packets. |
| [Display and pointer packets](Input.md#read-a-mouse-packet) | Partial | One logical display, 1280-wide coordinates, screen size and refresh values, legacy button edges and scroll from supplied mouse events. No physical multi-monitor support. |
| [Controllers and gaze](Input.md) | Partial | Hand aliases, injected axes, gamepad states, head pose fallback, optional gaze and spatial mouse poses. No automatic eye tracker. Bluetooth and rumble are experimental and unverified on hardware. |
| [XR devices](Input.md#read-an-xr-hand) | Partial | Read head and hand poses, supported features, tracking changes and hand bones. Check device validity before reading. Eye tracking and controller haptics are unavailable on these hand devices. |
| XR Interaction Toolkit | Partial | See below. Support depends on the rig, interaction layers and interaction type. |
| [XRI focus](Controls.md#keep-focus-after-release) | Partial | Interaction groups, per-group target and interactor, first and last events, shared and exclusive focus, explicit transfer and cancellation. Supply a group for each independent hand. |
| [XRI rays and grabs](Input.md) | Partial | Straight, projectile and Bézier paths, snap volumes, directional controls, selected grab transformers and stabilized visuals. Verify curved paths against narrow colliders. Custom filters, momentum and exact PhysX behavior are outside these tests. |
| [AR Foundation](Tabletop.md) | Partial | Session state, tracked planes, boundaries, mesh updates, raycasts, asynchronous anchors and local save, load and erase. Verify physical placement and restoration on glasses. Camera frames, depth occlusion, markers and shared anchors are unavailable through this path. |
| [Lens interop](Interop.md) | Partial | Named messages, tracked hand data and optional real-world surface queries. |

## XR Interaction Toolkit

[Custom XRI controls](Controls.md) can implement selection checks, interactable processing, attachment queries and enter or exit handlers. The [control tests](Controls.md#what-has-been-measured) cover six controls and the grid and lock socket scripts. [Six complete example scenes](Stations.md#follow-the-hands) exercise the original controls, grabs, sockets, claw machine and door with scripted hand poses. The [focus comparison](../Validation/xri-focus.json) checks an original example that changes the mesh on its focused targets. Other toolkit base classes and custom manager pipelines still need a separate test.

See [Hands, rays and direct touch](Hands.md) for setup, coordinate conversion and tests on glasses. [Device observations](../Validation/device.md) cover placement, finger motion and live play.

Use the [existing XRI rig guide](Rig.md) first for imported projects. To create a fresh setup, choose **Tools / PolySpecs / XR / Add hand rig**. Start with one interaction manager and verify handedness on both sources. When using several managers, check that each interactor and its targets register with the same manager.

The standalone build compiles XRI locomotion providers, the mediator and body transformer. Compare [teleportation, movement and turning](../Validation/simulator/mooring.json) and [two-hand movement, climbing, gravity and jumping](../Validation/simulator/towline.json). Verify input, collision response, constraints and comfort on glasses. [Controller-only rigs](Rig.md#bring-a-controller-rig-to-specs) can reuse an interactor tree for tracked hands.

- Index proximity has priority over the ray. Simple buttons accept a poke. Grabs use a pinch or a selection gesture. A second same-hand gesture can activate a selected object.
- For stock XR Poke Interactors assign handedness and enable **UI Interaction** per hand. [Trace a poke](Hands.md#trace-a-poke) to check hover, selection, pointer events and release. [Hand Lab](Hands.md#acceptance-test-in-hand-lab) adds index loss and 3D buttons. Test custom UI input modules separately.
- Keep colliders on the interactable or its children. Include disabled-at-start targets. Confirm Unity physics layers as well as XRI interaction layers.
- [Target filters](Rig.md#choose-between-overlapping-targets) cover distance, gaze angle and time since last selection. Custom target evaluators require Unity. Use [C# interaction filters](Rig.md#gate-selection-with-c-filters) to gate hover or selection and change interaction strength. Check trigger contacts and [starting selection](Rig.md#start-with-an-object-in-a-socket) for sockets.
- [Grabs](../Validation/simulator/belfry.json) support dynamic attach, two-hand scaling and rotation, custom transformers and transfer. Test the selected instantaneous, kinematic or velocity tracking mode. Compare attach, smoothing, easing and release velocity at the fixed time step used by your project.
- XR Hands has 26 pose slots on each hand. A full SPECS input frame has 21 tracked landmarks plus five estimates for the palm and four metacarpals. Failed joints stay invalid. Radius and velocity are unavailable. A valid aim ray alone is insufficient to infer a hand skeleton.
- XR Hand Mesh Controller toggles a renderer on tracking changes. XR Hand Skeleton Driver consumes joint poses in the tracking origin. Check your bind pose and local axes. Custom drivers, partial joint loss and remapped bone chains can diverge.
- Unity’s HandVisualizer and Gestures samples use the XR Hands provider. [Compare their scene costs](Rig.md#compare-hand-update-costs), then check alignment and frame time on glasses.
- SpecsGesture accepts timed masks, pinch ranges and joint distances. It can use XRHandShape or XRHandPose assets with the installed provider calibration. Pose orientation needs an XR Origin and assigned camera. Use a consistent tracking space and verify pinch thresholds after changing physical scale.
- For scene controls use a world-space Canvas, assign the event camera and select **Tools / PolySpecs / XR / Enable spatial UI on Canvas**. Verify both near and ray input. Unity UI interaction uses XRUIInputModule and TrackedDeviceGraphicRaycaster.

## Original sample projects

Check [original package scenes](Packages.md#compare-the-scenes) for exact motion and mesh comparisons. The results list export errors alongside successful runs and observed differences.

In the [Unity 6.7 scene audit](../Validation/sample-audits.json), 14 of 15 scenes passed analysis with warnings. Those include [missing debug listeners](Rig.md#read-missing-listener-warnings). The six XR samples, all five Gem Hunter Match scenes and three Happy Harvest scenes passed. Check [the outdoor camera](Projects.md#check-the-outdoor-camera) before building Happy Harvest.

[Simulator tests](../Validation/README.md) include a grab, video controls, typing, a board move and a harvest. The two games include their soundtracks. Listening tests on glasses remain open. See the [project setup](Projects.md) for the changes each one needed. For hardware coverage, read the [device results](../Validation/device.md).

## Budget and verification

The default budget is 23 MB in decimal units. The configured maximum is clamped to 25 MB. The compiler includes referenced assets, deduplicates exported geometry and texture data, stores quantized vertex attributes and downsizes textures. If an actual package exceeds your budget, automatic fitting retries at progressively smaller texture limits down to 64 pixels. Use a smaller budget for headroom. Strict mode treats warnings as build failures and disables automatic retries.

A successful SPK check covers format, package ID, version, signature with its embedded public key, payload integrity, size and required native library. Trust in a particular signing identity is a separate check. Project edits or a fresh signing key produce different bytes. Recheck the finished artifact. Memory use, performance and store acceptance are independent of download size.

## Coming from PolySpatial

The authoring workflow uses ordinary Unity scenes, C# and XR interaction components. [Unity PolySpatial](https://docs.unity3d.com/Packages/com.unity.polyspatial.visionos@4.0/manual/SupportedFeatures.html) keeps Unity responsible for simulation. In a standalone PolySpecs Lens, your gameplay code also needs a supported translation. Check any custom assembly, physics dependency and renderer feature early.

For the closest match to Editor behavior, start with [Play to Lens](Player.md). Scripts and physics stay in Unity while the glasses display the replica and return input. Use **Standalone game** to test the build that runs independently.

## References and analogues

Explore the [PolySpatial samples](https://docs.unity3d.com/Packages/com.unity.polyspatial.visionos@4.0/manual/Samples.html), [PICO Spatial samples](https://github.com/Pico-Developer/Unity-Spatial-Samples-ForProjectSwan), [Unity demos](https://unity.com/demos), [Snap’s NDK overview](https://docs.lensstudio.com/develop/specs-ndk/overview) and [Lens project settings](https://docs.lensstudio.com/publish/project-settings-and-store-listing/configuring-project-info). See [hand gesture authoring](https://docs.unity3d.com/Packages/com.unity.xr.hands@1.10/manual/gestures/custom-gestures.html) for Unity's asset model.
