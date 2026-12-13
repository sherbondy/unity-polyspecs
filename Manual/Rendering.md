# Art and geometry

Use a small representative scene to compare scale, silhouettes, interaction and timing between the Editor and the Lens. Device rendering and a desktop Game view can differ even when gameplay agrees.

## Materials and geometry

Choose a triangle mesh and one material per submesh. For a predictable color start with URP Unlit. Use a supported Lit material for selected metallic and smoothness values. Bake procedural shading and lighting details into textures if they matter to gameplay. Inspect transparency against a real background.

Geometry is stored with 16-bit position and UV components inside each mesh’s bounds. Normals use signed bytes. The decoder reflects the Z axis and converts winding for the Lens host. Splitting large geometry into local pieces can improve precision. Mesh deduplication helps repeated props.

## Change a mesh at runtime

Attach a MeshFilter, a MeshRenderer and a readable triangle mesh. For an instance edit, get [MeshFilter.mesh](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/MeshFilter-mesh.html) once. A first read creates a copy. Editing `sharedMesh` instead changes the data for other objects using that asset.

```csharp
using UnityEngine;

public class BoardRipple : MonoBehaviour
{
    public MeshFilter surface;
    Mesh wave;
    Vector3[] points;

    void Start()
    {
        wave = surface.mesh;
        wave.MarkDynamic();
        points = wave.vertices;
    }

    void Update()
    {
        for (var i = 0; i < points.Length; i++)
            points[i].y = .02f * Mathf.Sin(8 * points[i].x + Time.time);
        wave.vertices = points;
        wave.RecalculateNormals();
        wave.RecalculateBounds();
    }
}
```

Use this on a subdivided horizontal surface. Cache the array to avoid allocating a copy on every frame. Triangles, indices, colors, normals, UVs and tangents have selected array and list bindings. Keep one entry per vertex for each populated attribute. For shared assets, the exporter keeps a separate CPU copy when scripts need the original vertex numbering. Inspect the size report before including large meshes.

**Limits.** A single editable mesh can have up to 262,144 vertices, 524,288 triangles and 1,024 submeshes. The renderer can split larger index ranges into smaller batches for [Lens MeshIndexType](https://developers.snap.com/lens-studio/api/lens-scripting/enums/Built-In.MeshIndexType.html). Changing a visible mesh can rebuild its render buffers. This does not recook an exported MeshCollider. Keep collision shapes separate. Compare a small animated region before deforming an entire scene.

The [mesh replay](/reports/meshes.json) checks asset sharing, a generated wave and a mesh built from a CustomCollider2D. For authored contact surfaces, see [3D mesh collisions](Physics.md#use-a-3d-mesh-surface).

## Draw lines and rays

Use one material per [LineRenderer](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/LineRenderer.html). A hit ray usually uses **View** and **Use World Space**. For a path drawn on a board, **Transform Z** keeps the stroke on the board as the viewer moves. Set local points relative to that board. World-space data already includes the board transform.

```csharp
using UnityEngine;

public class BoardPath : MonoBehaviour
{
    public LineRenderer line;
    public Gradient colors;

    public void Draw(Vector3[] localPoints)
    {
        line.useWorldSpace = false;
        line.alignment = LineAlignment.TransformZ;
        line.positionCount = localPoints.Length;
        line.SetPositions(localPoints);
        line.widthCurve = AnimationCurve.Linear(0, 1, 1, 0.35f);
        line.widthMultiplier = 0.012f;
        line.colorGradient = colors;
        line.textureMode = LineTextureMode.Tile;
        line.numCornerVertices = 4;
        line.numCapVertices = 5;
    }
}
```

- Width and color keys are evaluated at the strip points. Add a point where a narrow color or width change should be visible. XRI rays with a sampled interaction gradient add intermediate points automatically.
- **Stretch** and **Tile** use distance along the line. **Distribute Per Segment** and **Repeat Per Segment** use point order. Compare a short segment next to a long one. **Static** uses the current distance. The bridge does not retain texture coordinates from a moving trail. See [Unity texture modes](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/LineTextureMode.html).
- Use one unlit surface. Textures multiply the vertex colors. Custom panel shaders can read them separately. Lighting data, view alignment at extreme angles, coincident points, variable-width joins and sharp reversals can differ. The point limit is 16,384. Subdivisions are reduced above 256 per cap or join and to keep the generated mesh within 65,535 vertices.

The [line test](/reports/lines.json) exercises seven strips. The automated comparison uses [Unity BakeMesh](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/LineRenderer.BakeMesh.html) for positions, UVs, colors and triangle winding. Test an XRI ray separately while hovering and holding an object.

## Stage and camera

Author in Unity’s left-handed world coordinates. Leave a single perspective camera tagged MainCamera. A PolyVolume determines the conversion to centimeters, initial placement and follow behavior. Check the near plane and comfort at two different head distances. An orthographic game without a PolyVolume uses the [spatial panel](Panels.md). Check the projection separately for an orthographic camera inside a volume. Stacked cameras, a second spectator view and platform system windows need separate designs.

## Animation

Use generic bone tracks for characters. Give every skin valid bind poses, a root bone and exported joints. The compiler retains and normalizes up to four influences per vertex. Compare the same pose in Unity and in the Lens. Inspect the tip of a long limb, where small errors are easiest to see.

![Skinned character in the Lens Studio preview](../docs/public/images/trail-hop.jpg)

Review transitions at slow speed. Humanoid retargeting, Animator IK, custom state behaviors and root-motion extraction have important gaps. Bake motion into regular transform animation or drive it explicitly. Use clip events with simple arguments. See Lantern Trail for a working skinned character.

### Blend shapes and constraints

The compiler keeps sparse position and normal changes for supported blend shapes. Compare zero, intermediate and full weights on an animated skinned mesh. The Lens [MeshBuilder](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.MeshBuilder.html) can expand a shared vertex into several triangle corners. The bridge writes all corresponding corners during updates. PS133 means the bone mapping needs repair. See the [morph test](/reports/morphs.json).

Position, rotation, scale, parent, aim and look-at constraints use their exported sources and weights. Move the source before testing locked axes, offsets and changing weights. A cycle, custom solver or a different update order can change the pose. See the [Unity position constraint](https://docs.unity3d.com/6000.0/Documentation/Manual/class-PositionConstraint.html) and [constraint trace](/reports/constraints.json). Legacy [AnimationState](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AnimationState.html) workflows also support selected time, speed, loop and playback calls.

## Physics and collisions

Use primitive shapes for intentional interaction. The portable runtime has fixed steps, collision queries, triggers and bodies in two and three dimensions. It implements a subset of Unity physics. Shape agreement alone does not imply identical trajectories for dense stacks, fast impacts or complex constraints.

Start at 50 simulation ticks per second. Check the fastest object against the thinnest trigger. Reduce speed, increase trigger width or test a higher tick rate if necessary. Separate visual geometry from its contact volume. Use a box or sphere trigger for an XRI socket. A MeshCollider uses triangle surfaces or a convex hull unless PS121 reports a fallback to bounds. See [Physics and casts](Physics.md) for solver choices and measured differences.

## Sprites

Tidepool combines an atlas, sprite changes, ordering, flip, tint and Rigidbody2D triggers. Compare an edge-on sprite and a moving one. Check the center, bounding box and trigger entry while paused. Keep subimages in the atlas and review any filtering at the image boundary.

![Tidepool in Unity](../docs/public/images/tidepool-unity.png)

For orthographic games, see [2D games](Panels.md) for editable maps, sprite masks and lighting. Check follow damping, dead zones, blends and confinement with a moving target if you use a [Cinemachine Position Composer](https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachinePositionComposer.html). The portable solver approximates camera behavior.

## Effects and video

- Compare particle counts and trajectories with the same fixed step. The [particle test](/reports/drag.json) covers buffer changes, velocity limits and drag. Test random ranges and bursts separately. See [Unity Limit Velocity over Lifetime](https://docs.unity3d.com/6000.0/Documentation/Manual/PartSysLimitVelOverLifeModule.html). For VFX Graph, follow the [baking steps](Projects.md).
- Shuriken’s [Noise module](https://docs.unity3d.com/6000.0/Documentation/Manual/PartSysNoiseModule.html) uses a portable turbulence field. Tune strength, frequency, scroll and remapping at the same fixed step. Check displacement, rotation and visible quad size. The [noise test](/reports/noise.json) covers Low, Medium and High. PS173 means individual paths can differ, even with the same random seed. Use explicit transforms for an effect that must land on a target.
- Assign a local VideoClip to a VideoPlayer and choose Material Override or Render Texture. Install an FFmpeg executable with libx264 on the build machine. Set `POLYSPECS_FFMPEG` to its absolute path before opening Unity if needed. PolySpecs exports a silent H.264 image stream. It omits audio tracks and metadata. A custom URL or camera-plane player needs an adapter.
- Check the first visible frame, pause, seek, resume and final state in Preview. The Lens [video texture provider](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.VideoTextureProvider.html) can finish a seek asynchronously. See the [seek trace](/reports/video.json).

## When results differ

Start with Geometry only and a fixed camera. Compare the same frame at the same scale. Enable scripts, animation and interaction in separate passes. Compare a standalone Lens to Play to Lens to distinguish host-side simulation from portable code. Finally check the device’s frame time, thermal behavior and tracking in the room where the game will be used.
