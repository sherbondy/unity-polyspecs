# Bring a 2D game to SPECS

An orthographic game can stay in its own world. PolySpecs draws it on a panel, lets the game camera follow a character and turns hand rays into the screen positions your scripts already read.

## Start with one scene

1. Open the scene that normally starts the game. Make its main camera **Orthographic**. Leave **PolyVolume** out of this scene. A volume puts the objects directly in the room.
2. Open **Tools / PolySpecs / Build and Preview** and choose **Standalone game**. Set **Screen aspect** to the width divided by the height. Try `1.7778` for a landscape game or `0.5625` for portrait. The default `0` uses camera and player settings.
3. Choose **Screen controls**. Start with **Pointer Only** for a matching game or **Adaptive** for a walking game.
4. Run **Analyze**. PS003 confirms the orthographic panel. Resolve errors, check camera placement and build to a fresh directory. Open the exported project in Lens Studio.
5. Point at both corners of the panel and then its center. A swipe that starts close to an edge should keep the same target while you drag. Repeat after the game camera moves.

## Map a hand ray

The standard panel sits 112 cm away and fits inside 60 by 52 cm. Its aspect matches the game. The lower left corner maps to viewport `(0, 0)`. The upper right maps to `(1, 1)`. A moving Cinemachine camera changes the world position behind the pointer.

## Choose a control scheme

| Setting | Left hand | Right hand |
| --- | --- | --- |
| Pointer Only | Point, pinch and drag | Point, pinch and drag |
| Adaptive | Movement when a move binding is active, otherwise point | Point and interact |
| Movement | Hold a pinch and move relative to its start | Point and interact |

**Walking and aiming**. Pinch anywhere inside the game with the left hand and move away from the initial contact. The virtual stick drives mapped axes, directional keys and supported move actions. Release to stop. Keep the left pinch held while aiming and selecting with the right hand. In Preview, the **MOVE** control below the panel can capture a pointer for movement.

**Keyboard actions**. Leave **Screen keys** empty for detection or enter up to six keys, such as `Q E F5 F9`. Letters, digits, F1 through F12, Esc, Tab, Shift, Ctrl and Alt are available. Pinching a key below the panel holds it until release. The grip stays with that key when it crosses another control. Pointer Only hides the extra controls.

**Pointer input**. Try the existing mouse, touch or Input System path first. Verify the position, press, drag and release at the start of a scene and after returning to the menu. Check [Unity bindings](/bindings/) before relying on a custom processor, hardware-specific device or additional touch slots.

## Render sprites and tiles

Keep the original sprite pivot, pixels per unit, sorting layers and SortingGroup hierarchy. The bridge carries atlas coordinates, flips, tiled and sliced sprites, Sprite Library changes and SpriteSkin rigs. Nine-slice borders use the sprite border in pixels. Test narrow panels, especially if a border is larger than half the target size. Check nested groups and transparency sort axes while moving behind objects. See [Unity sorting groups](https://docs.unity3d.com/6000.0/Documentation/Manual/class-SortingGroup.html).

Each tilemap keeps logical cells separately from its render batches. The renderer groups nearby tiles by texture. `SetTile`, block edits, fills and matrix changes rebuild affected chunks. A changed RuleTile can refresh its neighbors. Random artwork choices for edited cells use a stable cell hash. The original choice is preserved on import. Large empty bounds can make the Unity scan costly. Compress sparse maps before exporting.

![Lens Studio Preview of an editable tilemap. One amber tile and gaps mark changes made by a C# script.](../docs/public/images/tiles-panel.jpg)

### Update collisions after a tile edit

Attach a TilemapCollider2D to the Tilemap. Choose **Grid** for a cell outline, **Sprite** for the sprite collision shape or **None** for decoration. Edits batch until the end of the frame. For an immediate physics query, flush the batch once after all edits. See the [Unity collider API](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Tilemaps.TilemapCollider2D.html).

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

A disabled collider defers work. A composite collider keeps the exported geometry after edits. Place changeable terrain on its own map if PS127 appears. Rectangular, hexagonal and isometric queries are covered by [the terrain test](/reports/terrain.json). Inspect unusual swizzles, 3D orientations and mid-session changes to the grid dimensions separately.

### Check mask coverage

Assign an explicit [Sprite Mask](https://docs.unity3d.com/6000.0/Documentation/Manual/sprite/mask/sprite-mask-reference.html) sprite, set its alpha cutoff and check the front and back sorting limits. Choose **Visible Inside Mask** or **Visible Outside Mask** on the affected sprites. The renderer writes alpha-tested coverage to [Lens stencil state](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.StencilState.html). At most eight different active sets of mask ranges fit. Verify overlapping masks in the game panel.

![One mask with two opposite settings. The mint ring shows inside coverage. The orange square shows the inverse in Lens Studio.](../docs/public/images/panel-stencil.jpg)

### Inspect URP 2D lights

The portable renderer builds light textures by sorting layer and blends them with the artwork. Check the primary 2D renderer and its first four blend styles. Start with a global light, add one local light and then verify affected layers, color masks and intensity. Test the same object in a bright and a dark area. A shader graph can use inputs the bridge does not read.

![Lens Studio lighting test. Each row uses a different base color or mask to reveal the two local lights.](../docs/public/images/light-buffers.jpg)

Custom shaders, normal response, shadows, HDR and post-processing can change the result. Compare the image in motion, especially when a character passes a tree, a lamp or a wall. The [sample trials](Projects.md) distinguish gameplay checks from visual comparisons.

## Ship more than one scene

Open the correct entry scene in Edit Mode and turn on **Include build scenes**. Check the enabled scene order in Unity. Name-based and build-index loads, selected asynchronous and additive operations, unloads and persistent roots use the bundled catalog. Referenced content shares a single size limit. Use the [project test guide](Projects.md) to isolate missing scene dependencies, verify checkpoints and measure the signed Lens.
