# Bring a 2D game to SPECS

An orthographic game can stay in its own world. PolySpecs draws it on a panel, lets the game camera follow a character and turns hand rays into the screen positions your scripts already read.

## Start with one scene

1. Open the scene that normally starts the game. Keep the existing camera projection. For a perspective camera, turn on **Game view on screen** in the build window. Leave **PolyVolume** out of this scene. A volume puts the objects directly in the room.
2. Open **Tools / PolySpecs / Build and Preview** and choose **Standalone game**. Set **Screen aspect** to the width divided by the height. Try `1.7778` for a landscape game or `0.5625` for portrait. The default `0` uses PolyScreen when present, then camera and player settings.
3. Choose **Screen controls**. Start with **Pointer Only** for a matching game or **Adaptive** for a walking game. Use **Adaptive** for games that read `Keyboard.current` without checking for `null`, even if you intend to press every button by hand. **Pointer Only** disables the virtual keyboard.
4. Run **Analyze**. PS003 marks an automatic panel. A valid authored PolyScreen needs no warning. Resolve errors, check camera placement and build to a fresh directory. Open the exported project in Lens Studio.
5. Point at both corners of the panel and then its center. A swipe that starts close to an edge should keep the same target while you drag. Repeat after the game camera moves.

### Use a perspective camera

For a conventional 3D game, select **Game view on screen**. This also covers a camera created by C# after the scene loads. Set the screen aspect explicitly if the Editor and player use different window sizes. To opt in for one scene, put **PolySpecs / Game Screen** on the main camera. Use a camera without a target texture. A scene with an active PolyVolume keeps its room placement. Remove the Game Screen component from that scene.

### Rotate a game screen

A standalone `Screen.orientation` or `Screen.SetResolution` request updates the virtual screen on the next frame. It leaves the physical display and headset pose alone. Check dimensions after yielding a frame, then try a corner button to confirm pointer mapping. The safe area is the whole virtual screen. Sensor-based portrait switching needs an input source.

A solid-color camera on the main game panel shows its RGB background even when the Unity clear color has zero alpha. To preserve the alpha channel, enable **Transparent screen** on [PolyScreen](https://polyspecs.dev/api/polyscreen/), set `BuildOptions.transparentScreen` or pass `-polyTransparentScreen true`. Render textures keep their own clear settings. On an [additive display](https://developers.snap.com/spectacles/best-practices/design-for-spectacles/ui-design), black lets the room show through. Give labels and focus rings enough brightness to remain legible against a light wall.

### Check the HUD at its intended resolution

Set the Unity Game view to the resolution you use for testing. For **Screen Space - Camera**, assign a full-screen camera with **Target Texture** empty. PolySpecs uses the canvas pixel width for screen coordinates and [CanvasScaler](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/manual/script-CanvasScaler.html) sizing. A root **Screen Space - Overlay** canvas takes precedence. Render textures keep their own dimensions.

If labels or touch targets look too small, compare `Screen.width`, `Canvas.pixelRect.width` and `Canvas.scaleFactor` in Unity. Try the same aspect ratio at two resolutions. Test a button near a corner as well as one at the center.

The [HUD trial](../Validation/simulator/scalescreen.json) exercises CanvasScaler sizing, a right-hand UI selection and a direct poke while testing steering. The [scene trial](../Validation/simulator/scenecopies.json) checks additive copies, paths and unloads. Repeat the corner test on every transition between gameplay and menus.

For UI Toolkit, [check the panel scale and fallback DPI](Toolkit.md#match-the-panel-to-the-display) when text or touch targets change size between displays.

## Map a hand ray

The standard panel sits 112 cm away and fits inside 60 by 52 cm. Its aspect matches the game. The lower left corner maps to viewport `(0, 0)`. The upper right maps to `(1, 1)`. A moving Cinemachine camera changes the world position behind the pointer.

## Put the panel within reach

To set the size separately for each level, add **PolySpecs / Game Screen** to the main camera. The [Glasswing walkthrough](Touch.md#place-the-screen) uses a 30 cm panel and two independent contacts. A positive build setting takes precedence over the same setting on the camera.

Try **Screen distance (m)** at `0.5` with **Screen width (m)** at `0` and **Screen poke** on. At 16:9 the automatic panel is about 26.8 cm wide at this distance. Build settings of zero inherit the **Game Screen** component. New components use automatic width and a distance of 55 cm. Without a component or build override, the distance is 112 cm.

A fixed width can put part of the image outside the glasses’ field of view. If [PS318](https://polyspecs.dev/diagnostics/#PS318) appears, set both widths to zero and check the four corners in Simulator. Existing scenes keep their serialized dimensions until you change them. At 55 cm the 16:9 test panel spans 29.5 cm. Its left edge moved from outside the Simulator view at 45 cm width to 3.7% inside the view at the automatic width. Check the reach and framing again on hardware.

![Glasswing fits inside the Lens Studio preview with both targets, the score and Reset visible](../docs/public/images/wing-panel.jpg)

- Begin with your index tip a few centimetres in front of the panel. The standard pointer turns yellow for near hover within 3.5 cm. Approach from at least 1.25 cm away to arm the touch.
- Press to within 5.5 mm. The standard pointer shrinks and turns orange. Drag while pressed. Pull back at least 1.65 cm to release.
- Move beyond the edge or lose tracking while touching to cancel. A pinch already dragging a control keeps its ray until it ends. Disable **Screen poke** if the game relies on pinch alone.

This works in panel coordinates before the game camera transforms the input. A measured index tip is required. It is separate from [world-space XRI UI Interaction](UI.md). See the [control trace](../Validation/simulator/immediate.json) for an example with a ray pointing away from the touched control.

## Choose a control scheme

| Setting | Left hand | Right hand |
| --- | --- | --- |
| Pointer Only | Point, pinch and drag | Point, pinch and drag |
| Adaptive | Detect one stick or a split layout from the active bindings | Use the second stick if shown, or point and interact |
| Dual Stick | Pinch either stick to take it | Pinch the free stick or point at the game |
| Movement | Hold a pinch and move relative to its start | Point and interact |
| Driving | Steer and operate two triggers | Point and interact |

**Walking and aiming**. Pinch anywhere inside the game with the left hand and move away from the initial contact. The virtual stick drives mapped axes, directional keys and supported move actions. Release to stop. Keep the left pinch held while aiming and selecting with the right hand. In Preview, the **MOVE** control below the panel can capture a pointer for movement.

**Two-handed games** use the WASD and arrow sticks independently. Pinch the control itself, then drag. The stick stays with that hand until release. [Play Football](Games.md) to test simultaneous movement and [try Maze](Games.md#try-unity-playground) for input held across a level change.

**Driving** maps a left pinch to a virtual gamepad. Move horizontally for `<Gamepad>/leftStick/x`, up for `rightTrigger` and down for `leftTrigger`. Each direction has its own dead zone. Full steering remains available at full throttle. Release to recenter. If an on-screen control or physical pad also drives one of these controls, the larger actuation wins. Try [Boat Attack](Projects.md#boat-attack) or a game with the same Input System bindings.

**Input Manager**. For games that use `Input.GetAxis` or `Input.GetButton`, keep the [named controls](Input.md#keep-existing-input-manager-controls) in Project Settings. Adaptive can offer named actions below the game. Check a custom label by pressing the control once and watching for the expected action.

**Keyboard actions**. Leave **Screen keys** empty for detection or enter up to six keys, such as `Q E F5 F9`. Letters, digits, F1 through F12, Esc, Tab, Shift, Ctrl and Alt are available. Pinching a key below the panel holds it until release. The grip stays with that key when it crosses another control. Pointer Only hides the extra controls.

**Input System devices**. A standalone panel supplies `Mouse.current` for pointing and clicking. Adaptive, Movement, Driving and Dual Stick also supply `Keyboard.current` for directions and screen keys. These virtual devices stay available while the game loads a scene or hides a control. In Pointer Only, check for a keyboard before reading a shortcut. For example, use `Keyboard.current?.f5Key.wasPressedThisFrame == true` to trigger a save.

**Pointer input**. Try the existing mouse, touch or Input System path first. Verify the position, press, drag and release at the start of a scene and after returning to the menu. Check [Unity bindings](https://polyspecs.dev/bindings/) before relying on a custom processor, hardware-specific device or additional touch slots.

## Render sprites and tiles

To [create a sprite at runtime](Sprites.md), load image bytes, pack an atlas and change the vertex data from C#. Check thin edges with the [sprite color comparison](Sprites.md#compare-sprite-colors).

Keep the original sprite pivot, pixels per unit, sorting layers and SortingGroup hierarchy. The bridge carries atlas coordinates, flips, tiled and sliced sprites, Sprite Library changes and SpriteSkin rigs. Nine-slice borders use the sprite border in pixels. Test narrow panels, especially if a border is larger than half the target size. Check nested groups and transparency sort axes while moving behind objects. See [Unity sorting groups](https://docs.unity3d.com/6000.7/Documentation/Manual/class-SortingGroup.html).

Each tilemap keeps logical cells separately from its render batches. The renderer groups nearby tiles by texture. `SetTile`, block edits, fills and matrix changes rebuild affected chunks. Imported cells retain their original artwork until scripts request a refresh. Check randomized choices again after editing a map. Large empty bounds can make the Unity scan costly. Compress sparse maps before exporting.

![Lens Studio Preview of an editable tilemap. One amber tile and gaps mark changes made by a C# script.](../docs/public/images/tiles-panel.jpg)

For automatic tiling, enable **Auto Tiling** on a BoxCollider2D or PolygonCollider2D and test the SpriteRenderer’s draw mode, border and dimensions together. A [36-case tiling test](../Validation/simulator/tiling.json) compares changes across sliced and tiled sprites. See [Physics and casts](Physics.md) for solver selection, contact filters and moving mechanisms.

### Check a tile script

Keep `TileBase` subclasses and their referenced tiles in the build. PolySpecs compiles the reachable C# methods for `RefreshTile`, `GetTileData` and `GetTileAnimationData`. This also applies to RuleTile and AnimatedTile in 2D Tilemap Extras. When one cell changes, request a refresh for each affected neighbor with `ITilemap.RefreshTile`. Read the final cell state after the batch completes.

Start with [the tile editing client](../Validation/Runtime/BoardTrial.cs). It changes the same cell more than once, creates tile assets at runtime and checks colors, transforms, chunk settings and callbacks. Its [Simulator recording](../Validation/simulator/tileedits.json) matches 5,268 Unity player readings. To try a complete scene, [compare the brick game](Projects.md#compare-a-game-input). Test a large or sparse map separately. The Lens groups draw calls differently from Unity and has its own memory limits.

### Update collisions after a tile edit

Attach a TilemapCollider2D to the Tilemap. Choose **Grid** for a cell outline, **Sprite** for the sprite collision shape or **None** for decoration. Edits batch until the end of the frame. For an immediate physics query, flush the batch once after all edits. See the [Unity collider API](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Tilemaps.TilemapCollider2D.html).

```csharp
using UnityEngine;
using UnityEngine.Tilemaps;

public sealed class DigCell : MonoBehaviour
{
    public Tilemap ground;

    public bool Dig(Vector3 hit)
    {
        var cell = ground.WorldToCell(hit);
        if (!ground.HasTile(cell)) return false;

        var wall = ground.GetComponent<TilemapCollider2D>();
        ground.SetTile(cell, null);
        if (wall && wall.hasTilemapChanges)
            wall.ProcessTilemapChanges();

        return !wall || !wall.OverlapPoint(hit);
    }
}
```

A disabled collider defers work. Rectangular, hexagonal and isometric queries are covered by [the terrain test](../Validation/simulator/terrain.json). Inspect unusual swizzles, 3D orientations and mid-session changes to the grid dimensions separately.

### Edit a combined collider

Put box, circle, capsule, polygon and tilemap colliders on a common body with a [CompositeCollider2D](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/CompositeCollider2D.html). Preserve the source hierarchy when instantiating a prefab. The bridge tracks source changes, including child transforms, and applies Merge, Intersect, Difference and Flip in composite order. Test a hole as well as an outside edge.

For synchronous generation the next collision query sees changes after the tile shapes are up to date. With **Manual** generation, finish a batch before rebuilding the combined shape.

```csharp
wall.ProcessTilemapChanges();
if (outline.generationType == CompositeCollider2D.GenerationType.Manual)
    outline.GenerateGeometry();
bool blocksPath = outline.OverlapPoint(hit);
```

Curved sources are tessellated. Set the circle radius or the capsule size and direction before regenerating. Check narrow capsules after scaling or mirroring the parent. A visual outline can match even when the contact pieces differ. In [489 Unity comparisons](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/compound-curves.test.mjs), 476 outlines were within 0.01 mm and 457 cases matched the contact shape count. Inspect collisions near a thin tip in both Unity and Preview.

PS127 identifies a composite that stays baked. Check the sources and keep changing tiles on a separate map if a source cannot be represented. Compare narrow gaps and sloped joins. The polygon solver welds very small seams and can choose a different starting vertex or path order from Unity. The [composite test](../Validation/simulator/composite.json) checks 14 states and 2,002 point queries. The [farm replay](../Validation/farm.json) removes and replaces a cell in a 540-cell collision map.

### Check mask coverage

Assign an explicit [Sprite Mask](https://docs.unity3d.com/6000.7/Documentation/Manual/sprite/mask/sprite-mask-reference.html) sprite, set its alpha cutoff and check the front and back sorting limits. Choose **Visible Inside Mask** or **Visible Outside Mask** on the affected sprites. The renderer writes alpha-tested coverage to [Lens stencil state](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.StencilState.html). At most eight different active sets of mask ranges fit. Verify overlapping masks in the game panel.

![One mask with two opposite settings. The mint ring shows inside coverage. The orange square shows the inverse in Lens Studio.](../docs/public/images/panel-stencil.jpg)

### Inspect URP 2D lights

The portable renderer groups sorting layers by the lights that affect them. Check the primary 2D renderer and its first four blend styles. Start with a global light, add one local light and verify affected layers, color masks and intensity. A separate camera for a portrait or inventory preview needs its own projection and culling mask.

![Lens Studio lighting test. Each row uses a different base color or mask to reveal the two local lights.](../docs/public/images/light-buffers.jpg)

1. Set the normal map as a secondary sprite texture named `_NormalMap`. Enable normal maps on the local light and change its distance. Check the highlight direction after a flip. Overlapping lights use an intensity-weighted direction per blend style. This can soften opposing highlights.
2. Add a Shadow Caster 2D. Use a closed Shape Editor outline, a SpriteRenderer or an attached box, circle, capsule or polygon Collider2D. Move the caster between a lamp and the ground. Then switch between casting, self shadowing and both. PS172 points to a missing or unsupported silhouette.
3. Compare shadow strength, soft edges, moving attachments and layer changes. The portable renderer samples a radial depth texture per shadow light. Thin outlines, multiple overlapping silhouettes, volumetric light, cookies, HDR and post-processing can differ. Confirm frame time separately.

### Compare the captures

The charts use the same test scene in Unity and Lens Studio. The comparison aligns the chart edges to remove the simulator viewport margins. Open either label for the original capture. Each test compares 48 locations, taking the mean of a three-by-three pixel block in the simulator. Error is the absolute difference per red, green or blue channel on a 0–255 scale. The result applies to those samples. Inspect the edges and moving sprites as well.

[Light masks](../Validation/lighting.json) · [Normal maps](../Validation/normals.json) · [Shadows](../Validation/shadows.json)

## Bring over a Shader Graph

For a 3D mesh, see [mesh Shader Graphs](Rendering.md#translate-a-mesh-shader-graph). For 2D, use a URP Sprite Lit, Sprite Unlit, Sprite Custom Lit or Unlit graph on a SpriteRenderer, TilemapRenderer, ParticleSystemRenderer or LineRenderer. Select **Analyze** and find the shader in the report.

- **PS170** means the exporter translated the connected graph into a Lens material. Inspect the result in motion. The compiler reads typed inputs, selected subgraphs and the connected vertex and fragment operations. It supports common texture, UV, color, math, gradient, time, light texture and procedural noise nodes. Normal reconstruction, animated noise and coordinate conversions are approximations.
- **PS171** identifies a fallback. Follow the message to the first unsupported operation or resource limit. Use [supported inline math](Rendering.md#check-a-custom-function-node) or standard nodes, bake a static result into a texture or simplify the graph. Arbitrary HLSL, render passes and custom lighting code require separate work.

For refraction, configure the camera sorting layer texture on the primary 2D renderer. Keep the background below the capture boundary and the refracting objects above it. Move the camera and check that the water distorts the background without duplicating foreground objects.

Keep each translated program within 40 material inputs, eight material samplers and 12 samplers including lighting. At most 32 graph files including the root can be visited. Review [Lens Studio Code Nodes](https://developers.snap.com/lens-studio/features/graphics/materials/material-editor/code-node/code-node-reference) for the target shading language. The [project trials](Projects.md) cover specific graph configurations.

## Ship more than one scene

Open the correct entry scene in Edit Mode and turn on **Include build scenes**. Check the enabled scene order in Unity. Use [LoadSceneAsync](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/SceneManagement.SceneManager.LoadSceneAsync.html) with a scene name or build index. This also supports loading a second instance of a scene additively. The [signed package budget](Build.md) applies across the catalog. Use the [project test guide](Projects.md) to isolate missing scene dependencies, verify checkpoints and measure the signed Lens.

### Budget scene changes

Plan for two separate limits. The full catalog holds up to 65,536 serialized objects. At most 32,768 objects can be loaded together, including templates, persistent objects and additional scene instances. A level can fit on its own but overflow when added to a room that is still open. Unload an unused scene before loading its replacement. Check **PS124** during export and exercise the largest overlap in the game.

The standalone loader can spread construction, reference setup and eligible `Awake` and `OnEnable` loops across Lens updates. It aims to yield after 16 ms of work at a safe boundary. A single expensive callback, native operation or draw can take longer. Game updates resume when the scene is ready. Use the load operation and scene events to drive transitions.

- [Capacity](../Validation/simulator/capacity.json) checks three scenes, including additive loads and a persistent controller.
- [Wake](../Validation/simulator/wake.json) checks startup order with activation and reparenting. Give callbacks an explicit order if one script depends on another during setup.
- [Gate](../Validation/simulator/gate.json) checks trigger entry, stay and exit between a CharacterController and a static volume without a rigidbody.

### Unload one instance

If you use the same scene for two rooms, keep each returned `Scene` from the `sceneLoaded` event. Both copies have the same name, path and build index. [GetSceneByName](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/SceneManagement.SceneManager.GetSceneByName.html) finds the first matching copy. Pass the instance you intend to close to [UnloadSceneAsync](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/SceneManagement.SceneManager.UnloadSceneAsync.html). Move the active scene first if necessary.

The [two-room test](../Validation/simulator/scenecopies.json) loads Cove twice, moves a child in the second room and unloads the first. Each instance keeps its own camera, hierarchy and component references. Check a full cycle of load, unload and reuse in your game, including any objects you keep alive across scene changes.
