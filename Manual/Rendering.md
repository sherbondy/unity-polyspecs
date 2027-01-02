# Art and geometry

Use a small representative scene to compare scale, silhouettes, interaction and timing between the Editor and the Lens. Device rendering and a desktop Game view can differ even when gameplay agrees.

## Materials and geometry

Choose a triangle mesh and one material per submesh. For a predictable color, start with URP Unlit. For a metal puzzle piece that catches a moving light, start with **URP Lit**, set **Workflow Mode** to **Metallic** and assign a normal map.

The compiler stores positions and UVs as 16-bit values inside each mesh’s bounds. Normals use signed bytes. A mesh with a normal map also gets a four-byte tangent per vertex. The decoder reflects the Z axis and reverses tangent handedness. Use a seam at a mirrored UV island. A tangent shared across opposing UV directions cannot describe both sides.

## Compare lit materials

Drag the divider to compare real captures with the same scene framing. Choose **Point** or **Spot** to move the illumination across the chart. Select a surface to inspect it. **Mark differences** shows samples where at least one channel differed by more than four levels. Larger dots indicate more than ten.

The reference uses Unity 6000.2.6f2, the Mobile URP quality profile and linear color. The second image comes from a virtual camera in Lens Studio Simulator. Each chart compares 972 positions using 3 × 3 pixel averages in lossless PNGs. The mean absolute error was 0.79 for a directional light, 0.93 for a point light and 0.99 for a spot light, on an 8-bit scale. The largest difference was 17. Inspect the translucent patch and reflective finishes first. [Download all measured colors](../Validation/forward.json).

The images cover one controlled setup. The desktop renderer in this project also applies screen-space ambient occlusion, which darkens parts of the normal-map test. Check the quality profile when comparing an Editor screenshot. The comparison does not measure the optical display, real-world backgrounds or sustained frame rate.

## Set up a Lit surface

| Channel | What to author | Check in the Lens |
| --- | --- | --- |
| Albedo | Base map and tint, tiling and offset | Use the same first UV set for the auxiliary maps. |
| Normal | Import as **Normal map** and adjust **Scale** | Red or alpha holds X, green holds Y. Try the mirrored panel. |
| Metallic | Use the [URP channel layout](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/shaders-in-universalrp-channel-packed-texture.html) | Red controls metal content. Map alpha scales smoothness. A base-alpha smoothness source uses the albedo texture instead. |
| Occlusion | Green channel and **Strength** | Indirect light falls off. Direct light still reaches the surface. |
| Emission | Enable **Emission** and choose a color and optional map | Bright values can saturate. Post-process bloom is separate. |
| Cutout | Enable **Alpha Clipping** and set a threshold | Holes reveal the background. Surviving pixels write depth. |
| Transparent | Try a tinted surface against dark and bright geometry | Lighting is retained. The source is premultiplied for the Lens blend stage. Check overlapping surfaces and edge halos. |

The standalone build uses generated [Lens material code nodes](https://developers.snap.com/lens-studio/features/graphics/materials/material-editor/code-node/code-node-reference) with the exported maps. Its lighting model follows the metallic workflow described in [Unity’s URP lighting functions](https://github.com/Unity-Technologies/Graphics/blob/master/Packages/com.unity.render-pipelines.universal/ShaderLibrary/BRDF.hlsl). For Standard and URP Simple Lit, compare a representative asset. Their appearance follows the portable metallic implementation. PS104 identifies features such as specular maps, parallax and extra detail layers that need separate treatment. PS105 flags blend or depth choices that need a visual check.

## Translate a forward shader

A project can supply a hand-written URP forward pass for an opaque metallic material. Run **Analyze** with a representative mesh selected in the scene. **PS108** means PolySpecs recognized a surface it can draw with the Lens forward renderer. Inspect highlights, shadows and fog in Preview.

- **Input**. One forward pass with the standard position, world normal and UV transforms. Supply a base texture and tint through `_BaseMap` and `_BaseColor`, or `_MainTex` and `_Color`.
- **Lighting**. The supported path builds `InputData` and `SurfaceData` for `UniversalFragmentPBR`. It reads base color, metallic and smoothness or glossiness. A saved keyword alone does not turn on an unused texture channel.
- **Fallback**. Extra passes, nonstandard vertex motion, lighting changes, clipping, blend state and custom includes can prevent recognition. **PS103** calls for a visual check of the unlit fallback. Use URP Lit or bake the intended detail if the result differs.

In [Rebinding UI](InputMenus.md), the exporter found four materials across 54 mesh parts. This checks which material inputs reach the renderer. Compare colors under your own lights and on glasses before signing off on the artwork.

## Translate an unlit mesh pass

For a hand-written unlit material, keep one explicit CG or HLSL pass with vertex and fragment entry points. Run **Analyze** and look for **PS170**. Inspect the first unsupported operation in **PS171** if the renderer falls back to a plain material.

- Transform the object position with `UnityObjectToClipPos`, `TransformObjectToHClip` or a homogeneous `UNITY_MATRIX_MVP` multiply. The vertex function can return `SV_POSITION` directly or write it into a struct.
- Supply vertex attributes through a struct or named semantic parameters. Use position, normal, color and the first two XY UV sets. Match interpolated fields by semantic. A uniform tint needs no fragment inputs.
- Keep the fragment result to one color. Try a texture sample, a tint and an alpha clip in isolation. Then test property changes from C# under both Gamma and Linear settings. Custom includes, unsupported variants, extra passes and arbitrary clip-space math can prevent translation.

The [mesh shader checks](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.bridge/Tests/Editor/SurfaceProgramChecks.cs) include a two-stage textured example. Compare winding, depth writes and transparency against a bright background in Preview.

## Translate a mesh Shader Graph

1. Assign a URP **Lit** or **Unlit** [Shader Graph](https://docs.unity3d.com/Packages/com.unity.shadergraph@17.7/manual/index.html) to a MeshRenderer or SkinnedMeshRenderer. For sprites, use the [2D graph guide](Panels.md#bring-over-a-shader-graph).
2. Run **Analyze**. PS170 identifies a generated Lens material. PS171 means the renderer uses a fallback. Read the first unsupported operation in the message. If the graph has several targets, check the active Universal target.
3. Build a small scene that uses the same material on two objects. Change a color or texture through the shared material, then override one renderer with a [property block](#change-a-material-from-c). Check both objects after clearing the block.
4. Compare edges, specular highlights and silhouettes in Unity and Preview. Switch the game camera between perspective and orthographic projection. In an orthographic view the direction to the viewer stays parallel across a flat surface.

The compiler follows connected ports through selected subgraphs, samples textures, applies UV transforms and translates supported vertex and fragment math. Lit graphs accept metallic or specular workflow, smoothness, occlusion, emission and normal inputs. A graph can also read the main light direction, use boolean or enum keywords, and clip pixels by alpha. A [signed material test](../Validation/simulator/enamel.json) changes colors, roughness, keywords and vertex positions over three captures. At 42 probe locations, the maximum channel differences from Unity were 1 for unlit, 3 for lit and 0 for cutout edges, on a 0–255 scale.

### Check a Custom Function node

Choose **String** for simple math. A node with a Vector3 input named `basePigment` and a Vector3 output named `shade` can use this body.

```hlsl
float3 pigment = saturate(basePigment);
shade = pigment * pigment;
```

PolySpecs parses a subset of scalar and vector expressions, local declarations, swizzles, assignments and conditions. File includes, loops, global shader state, arbitrary HLSL passes and clear coat need another implementation. The mesh compiler checks for at most 64 inputs and 12 samplers including lighting. Check the actual build after adding maps or probes.

## Blend transparent layers

When the project uses linear color, try **Advanced settings / Linear transparency** in the Unity build window. Select the transparent teal surface in the comparison above and switch the same option on and off. Look at the difference where the background shows through the tint.

On the translucent panel, the peak difference across the three lights was **1 level** with linear blending and **14** with default blending. The mean errors for that panel were 0.25, 0.25 and 0.15 with the option enabled. [Compare the same positions](../Validation/forward-layers.json) and [inspect the separate package](../Validation/simulator/lit-layers.json).

The default pass uses hardware blending. It is inexpensive, but a bright foreground can add too much color when the target already contains a dark object. The optional pass samples the [current render target](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.ScreenTextureProvider.html), blends in linear light and converts back for display. The extra texture stays on the GPU. Each visible layer may require another render-target update. This setting also affects uGUI Image and RawImage graphics in a linear project. [Compare the same UI with both blends](UI.md#compare-unity-ui-renders).

This option applies to [unlit SpriteRenderers](Sprites.md#compare-sprite-colors), supported transparent Lit surfaces, the wrist shader and translucent Default-Line strips in a standalone or geometry-only Lens. An opaque Default-Line with no texture skips the background read. Play to Lens uses hardware blending. Custom sprite materials, text and order-dependent transparency within one draw have separate rendering paths. Check the cost and sorting on the glasses before enabling it for a large scene.

## Change a material from C#

To find an authored color, search the [UnityEngine.Color palette](https://polyspecs.dev/bindings/unityengine/#type-color--aliceBlue) by property name or hex value. The chip shows the Unity value and a checkerboard indicates transparency. Select the hex value to copy it. Check project color space and the material before comparing those bytes to a lit pixel.

A material instance belongs to its renderer. Changing a shared material affects other renderers that use it. A [MaterialPropertyBlock](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MaterialPropertyBlock.html) can override selected values without creating another material.

```csharp
using UnityEngine;

public class FinishOnSelect : MonoBehaviour
{
    public MeshRenderer target;
    readonly MaterialPropertyBlock block = new MaterialPropertyBlock();

    public void Select(bool selected)
    {
        target.GetPropertyBlock(block);
        block.SetFloat("_Smoothness", selected ? .83f : .18f);
        block.SetFloat("_BumpScale", selected ? .65f : 1f);
        target.SetPropertyBlock(block);
    }
}
```

Cache [Shader.PropertyToID](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Shader.PropertyToID.html) inside the running game. Save the property name in files and send the name across a connection. The Unity Editor and a running Lens can assign different numbers to the same name.

Use `SetInteger` and `GetInteger` for a true integer. The legacy `SetInt` and `GetInt` use a float slot.

For a tint animation, check the shader property first. URP Lit uses `_BaseColor` and Unlit/Color uses `_Color`. A tween can write a [four-component vector](https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/material/setvector) to the material’s color property. Its fourth component controls alpha. To fade the object, choose a transparent surface in Unity.

For a property block in a linear project, [SetColor](https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/materialpropertyblock/setcolor) takes an sRGB color and converts the RGB channels. Use `SetVector` for raw values such as a direction and strength. Reading a block color with `GetVector` can expose the converted values.

Use the indexed overload for one material slot. An indexed block takes precedence over the renderer-wide block. Remove it with `target.SetPropertyBlock(null, 0)` to restore the renderer-wide values. Color overrides and HDR material colors pass through different color conversions. Avoid manually converting a `SetColor` input twice.

The [signed test](../Validation/simulator/lit.json) assigns a material to a mesh that started without tangents, switches the `_NORMALMAP` and `_EMISSION` keywords, blends two strengths and restores the shared finish. The first use can build missing tangents from positions and UVs. Author the tangent stream in Unity for curved surfaces, seams and animated meshes. Reassigning shaders can select only a pass included in the package. A custom keyword does not compile new shader code at runtime.

### Choose a shader keyword

Use a keyword from the current shader’s keyword space. For a change to one material, use a local keyword and `material.SetKeyword(keyword, true)`. A global switch affects overridable declarations of the same name. Record a switch in a command buffer when it needs to take effect between draws. It takes effect on execution. When changing shaders, look up the keyword again.

The [signal recording](../Validation/simulator/signal.json) tests two materials and both immediate and queued changes. A keyword can have the right value while the material still looks wrong. Compare the rendered variant with Unity, especially for custom HLSL.

## Check baked lighting

Use a lightmap for an unmoving wall and probes for an actor crossing the room. A simple way to check the split is to bake a warm pool of light near a doorway and leave the far side cool.

1. Give the wall a second UV set and mark it for baked lighting in Unity. Bake the scene, save its lighting data and check the wall in the Unity player. The Lens uses the renderer’s lightmap index and scale and offset to sample the atlas. Combined Directional maps also use the direction texture.
2. Place probes around the actor’s route at more than one height. On the moving renderer choose **Blend Probes**. Use a probe anchor on the torso if the bounds center is a poor place to sample.
3. Build the Standalone Lens. Walk the same route. If the wall is lit incorrectly, check the UVs and atlas mapping. If the actor changes abruptly, check the volume enclosed by the probes and the location of the anchor.
4. Check the texture sizes in the build report. Reduce the baked atlas resolution for distant surfaces before reducing the detail of the whole scene.

A script changing `LightmapSettings.lightmaps` should assign the edited array back. When loading scenes additively, read the renderer’s current index instead of assuming that a slot is permanent. Use [GetInterpolatedProbe](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/LightProbes.GetInterpolatedProbe.html) to check an exact position. After changing probe positions or adding a field, rebuild the cells with `LightProbes.Tetrahedralize()` or wait for the asynchronous rebuild.

The [daylight recording](../Validation/simulator/daylight.json) compares probe interpolation, scene data and table edits. It measures lighting data. Check the final image separately, especially HDR values and seams. **PS491** means scripts can read shadow masks but the forward pass does not combine them with live shadows. **PS492** means the Lens rebuilds the probe cells. Compare areas with flat or evenly spaced probe layouts against Unity. Per-pixel probe volumes and live GI baking need a different lighting setup.

## Budget for lighting

Standalone forward lighting uses up to **nine lights per draw**. Play to Lens uses up to **four**. A fixed scene with two lights needs just two slots. The active renderer, quality level and layer masks can reduce the number of lights that reach a surface.

In URP Forward, the main directional light gets a slot and the pipeline asset limits additional lights. Per-vertex lights contribute diffuse lighting. Deferred and clustered projects also use a forward shader on SPECS. When you see **PS500**, check highlights and moving lights in the primary camera. In the Built-in pipeline, lights set to **Important** have priority for per-pixel shading.

**PS107** reports the draw limit when the scene can exceed it or a script can add lights or duplicate a hierarchy that contains them. It can appear before any lights overlap. Copying terrain data, a material or another asset leaves the light budget unchanged. Move a point or spot light across a long object in Preview. If the wrong light wins, narrow the culling masks or split the object so each part has its own origin for estimating light strength.

**PS340** marks a shadow approximation. The Lens picks one eligible directional or spot light. Check contact and shadow strength on moving receivers. Point shadows and Unity’s cascade, bias and resolution settings do not carry over exactly. Color temperature uses a sampled Unity curve when the project enables it.

When a surface has no local baked lighting, it can use the scene’s [ambient probe](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/RenderSettings-ambientProbe.html). Add [reflection probes](Cameras.md#capture-a-reflection) to give glossy surfaces local detail. Outside the probe volumes, forward-lit surfaces can sample the default reflection. With no explicit sky texture, a standalone build captures a filtered RGBM atlas with up to 64 pixels per face and seven mip levels. Compare bright highlights at different smoothness values. PS452 reports packing and PS465 flags an ambient-only fallback if the capture fails. Check baked lightmaps and screen-space effects separately. Treat additive, multiply and premultiplied blends as approximations. On glasses, check readability against a bright room.

For 2D lights and cast shadows, use the [sprite lighting comparison](Panels.md#compare-the-captures). For XR Hands materials, see [wrist fade and fingertip colors](Rig.md#check-the-wrist-fade).

### Change the ambient probe

Set `RenderSettings.ambientMode` to `AmbientMode.Custom` before supplying [a probe from C#](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/RenderSettings-ambientProbe.html). The probe is a value type. Assign it back after editing.

```csharp
using UnityEngine;
using UnityEngine.Rendering;

public static class RoomLight
{
    public static void SetDusk()
    {
        var probe = new SphericalHarmonicsL2();
        probe.AddAmbientLight(new Color(.12f, .16f, .25f));
        probe.AddDirectionalLight(Vector3.up, Color.white, .35f);
        RenderSettings.ambientMode = AmbientMode.Custom;
        RenderSettings.ambientProbe = probe;
    }
}
```

The [Simulator lighting test](../Validation/simulator/ambient.json) reads the 27 coefficients on a Lens material through five lighting phases. Compare a matte and a glossy object as you change the probe and reflection intensity. PS441 means the settings can be read but the forward pass cannot draw the skybox or rebake reflections.

## Change a mesh at runtime

Attach a MeshFilter, a MeshRenderer and a readable triangle mesh. For an instance edit, get [MeshFilter.mesh](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MeshFilter-mesh.html) once. A first read creates a copy. Editing `sharedMesh` instead changes the data for other objects using that asset.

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

**Limits.** A single editable mesh can have up to 262,144 vertices, 524,288 triangles and 1,024 submeshes. The renderer can split larger index ranges into smaller batches for [Lens MeshIndexType](https://developers.snap.com/lens-studio/api/lens-scripting/enums/Built-In.MeshIndexType.html). Changing a visible mesh can rebuild its render buffers. To [update a MeshCollider](Terrain.md#rebuild-a-mesh-collider), assign the edited mesh to sharedMesh after changing its vertices. The collision geometry has a lower size limit. Compare a small animated region before deforming an entire scene.

The [mesh replay](../Validation/simulator/meshes.json) checks asset sharing, a generated wave and a mesh built from a CustomCollider2D. For authored contact surfaces, see [3D mesh collisions](Physics.md#use-a-3d-mesh-surface).

## Override a vertex channel

Use [additionalVertexStreams](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MeshRenderer-additionalVertexStreams.html) to recolor one copy of a shared model. The override belongs to its renderer. It must use the same vertex count and order as the filter. A color-only mesh needs no positions or indices.

```csharp
using UnityEngine;
using UnityEngine.Rendering;

public class TileInk : MonoBehaviour
{
    Mesh paint;

    void Start()
    {
        int count = GetComponent<MeshFilter>().sharedMesh.vertexCount;
        var colors = new Color32[count];
        for (int i = 0; i < count; i++)
            colors[i] = new Color32(60, 220, 180, 255);

        paint = new Mesh();
        paint.SetVertexBufferParams(count,
            new VertexAttributeDescriptor(VertexAttribute.Color,
                VertexAttributeFormat.UNorm8, 4));
        paint.SetVertexBufferData(colors, 0, 0, count);
        GetComponent<MeshRenderer>().additionalVertexStreams = paint;
    }

    void OnDestroy()
    {
        if (paint) Destroy(paint);
    }
}
```

Use a material that reads vertex colors. Put the script on just one of two objects that share a mesh. Inspect both in Unity and Simulator, then set the override to null to reveal the original colors. A position override can move visible vertices beyond the original bounds. Adjust bounds separately. A visual override leaves the collider unchanged.

### Write a mesh buffer

- Declare the attributes, dimensions, formats and stream numbers with `SetVertexBufferParams`. Match the stride and order of the values in your array, list or NativeArray to that stream. Keep interleaved structs sequential. For example, a Vector3 position followed by Color32 takes 16 bytes.
- Use `SetIndexBufferParams` with UInt16 or UInt32 and fill the buffer with `SetIndexBufferData`. Define the draw ranges with `SetSubMesh` or `SetSubMeshes`. Check the topology and base vertex of each range. Use triangles or quads.
- For [GPU edits](GPU.md), set the buffer target before calling [GetVertexBuffer](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Mesh.GetVertexBuffer.html). Dispatch a compatible compute kernel. The graphics view can change independently of the CPU mesh. Release the handle after use and reacquire it after replacing a buffer.
- The [vertex trial](../Validation/simulator/vertexroom.json) compares 31 values and four sets of nine pixels. It uses a shared base, a packed color stream, interleaved data and a compute dispatch. The comparison uses a Metal reference. Verify Vulkan on the glasses before depending on a particular layout.

### Edit several meshes with jobs

Use [AcquireReadOnlyMeshData](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Mesh.AcquireReadOnlyMeshData.html) for a stable snapshot. In a Lens this can copy the mesh. Keep the set small and dispose it promptly. The upper bound is 4,096 meshes per array.

1. Allocate writable [MeshData](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Mesh.MeshData.html) with one entry per destination. Set vertex and index layouts before requesting typed views.
2. Fill the views from C# or schedule a job and complete its dependency. Set the submesh ranges and bounds. Replacing a stream invalidates views into that stream.
3. Pass the matching set of destinations to [ApplyAndDisposeWritableMeshData](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Mesh.ApplyAndDisposeWritableMeshData.html). Discard the borrowed views after applying. Dispose the array yourself if you abandon it before applying.

The [43-check mesh trial](../Validation/simulator/streamdata.json) covers multiple streams, jobs, snapshots, indices and LOD range data. For a mesh with several index ranges, each renderer can draw a different level. Set `Renderer.forceMeshLod` to a level starting at 0, or use −1 for automatic selection. The Lens estimates the level from the projected bounds, mesh selection curve, quality threshold and renderer bias. Compare near and far views when the switch distance matters. To switch between separate renderers, use an [LODGroup](Performance.md#change-detail-with-distance).

The [Portico comparison](../Validation/simulator/portico.json) checks authored levels, forced selection and index ranges. Check [bounds and resets](../Validation/simulator/extent.json) when a moving object disappears at the edge of the image. A custom [world bounds](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Renderer-bounds.html) override must track the object or be reset with `ResetBounds`.

## Draw lines and rays

Use one material per [LineRenderer](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/LineRenderer.html). A hit ray usually uses **View** and **Use World Space**. For a path drawn on a board, **Transform Z** keeps the stroke on the board as the viewer moves. Set local points relative to that board. World-space data already includes the board transform.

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
- **Stretch** and **Tile** use distance along the line. **Distribute Per Segment** and **Repeat Per Segment** use point order. Compare a short segment next to a long one. **Static** uses the current distance. The bridge does not retain texture coordinates from a moving trail. See [Unity texture modes](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/LineTextureMode.html).
- Use one unlit surface. Textures multiply the vertex colors. Custom panel shaders can read them separately. Lighting data, view alignment at extreme angles, coincident points, variable-width joins and sharp reversals can differ. The point limit is 16,384. Subdivisions are reduced above 256 per cap or join and to keep the generated mesh within 65,535 vertices.

**Default-Line** uses the premultiplied particle material. [Unity’s line gradient](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/LineRenderer-colorGradient.html) affects both color and opacity. In a linear project, `applyActiveColorSpace` changes how the key colors enter the shader. A test with eight strips over two backgrounds covered 1,024 sample positions. With linear transparency enabled the [largest RGB channel difference](../Validation/simulator/ribbons.json) was one level on an 8-bit scale. Soft particles and fog remain separate.

The [line test](../Validation/simulator/lines.json) exercises seven strips. The automated comparison uses [Unity BakeMesh](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/LineRenderer.BakeMesh.html) for positions, UVs, colors and triangle winding. Test an XRI ray separately while hovering and holding an object.

## Stage and camera

For a monitor, a mirror or a stack of URP cameras, see [Cameras and textures](Cameras.md). The [Field Notes](Cameras.md#play-field-notes) example shows what changes when a second camera writes to a texture.

Author in Unity’s left-handed world coordinates. Leave a single perspective camera tagged MainCamera. A PolyVolume determines the conversion to centimeters, initial placement and follow behavior. Check the near plane and comfort at two different head distances. An orthographic game without a PolyVolume uses the [spatial panel](Panels.md). Check the projection separately for an orthographic camera inside a volume. Stacked cameras, a second spectator view and platform system windows need separate designs.

## Animation

[Drive a blend tree, trigger a footstep and queue a clip at runtime](Animation.md). Compare the weights at the same input before diagnosing a character’s skin or rig.

For programmatic control, [blend two AnimationClips](Playables.md#blend-two-clips) with `AnimationMixerPlayable` or use a [Timeline](Playables.md#bind-a-timeline). Choose a [controller playable](https://polyspecs.dev/bindings/unityengine-animations/#type-animations-animatorcontrollerplayable) when transitions and parameters belong to an Animator Controller. An override controller can replace clips by name or object at runtime. Restore the original and inspect a second Animator before relying on shared overrides. See the [override test](../Validation/simulator/overrides.json).

Use generic bone tracks for characters. Give every skin valid bind poses, a root bone and exported joints. The Lens draw uses up to four normalized influences per vertex. See [optimized character rigs and CPU baking](Animation.md#test-an-optimized-character) for source weights and `BakeMesh`. Compare the same pose in Unity and in the Lens. Inspect the tip of a long limb, where small errors are easiest to see.

![Skinned character in the Lens Studio preview](../docs/public/images/trail-hop.jpg)

For a [Humanoid character](Humanoid.md), assign a valid Avatar and keep the skeleton accessible. See Stride Sync for built-in root motion and `OnAnimatorMove`. Review transitions at slow speed, use clip events with simple arguments and handle custom state behaviours or runtime IK separately. Lantern Trail shows skinned animation.

### Check a character near the camera edge

Enable **Edit Bounds** on the [Skinned Mesh Renderer](https://docs.unity3d.com/6000.7/Documentation/Manual/class-SkinnedMeshRenderer.html) and play the widest animation. Include the hands, feet and any attached parts that share the mesh. The exported bounds move with **Root Bone**. If the character disappears too early, check the root assignment and the size of the box. A [world bounds override](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Renderer-bounds.html) stays fixed until you call `ResetBounds()`.

Use [Cull Update Transforms](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AnimatorCullingMode.CullUpdateTransforms.html) for distant actors whose bone poses can wait until they return to view. Root motion, transitions and events continue. Choose **Always Animate** if gameplay reads offscreen bone positions. For cloth or **Update When Offscreen**, PolySpecs keeps the skin eligible for drawing. It does not recalculate an exact per-vertex box each frame.

### Move a Generic rig

Set up root motion in Unity’s clip importer, then check **Apply Root Motion** on the Animator. The exporter evaluates Generic `RootT`/`RootQ` and `MotionT`/`MotionQ` channels in a temporary Unity scene. It samples the clip endpoints and uses a target of 60–120 samples per second, up to 14,400 intervals. Explicit transform tracks still work for in-place animation.

Let the Animator apply the movement, or consume `deltaPosition` and `deltaRotation` in [OnAnimatorMove](Humanoid.md#choose-who-moves-the-character). In the callback, use `ApplyBuiltinRootMotion()` when you want Unity’s default step. Applying the same delta again can double the movement. Compare the stride at a loop boundary, especially under a rotated parent.

The [Generic motion comparison](../Validation/simulator/rootstep.json) checks automatic and script-driven movement on four actors over 150 frames. It compares both positions and rotations. For a character driven by physics, test the [controller](Physics.md) against a wall or a step as well.

### Animate a component or material

- Keep an Animator float parameter and a clip curve under the same name. Read the value after animation evaluation. Check `IsParameterControlledByCurve` before writing a value from code. A parameter can have a different owner during a transition. [Signals](../Validation/simulator/signals.json) covers parameter names, hashes and transition progress.
- For animated shader properties read `Renderer.GetPropertyBlock`. A block set for a material slot takes precedence over the renderer-wide block. Updating a shared material cannot override an animated value in that block. Compare the final appearance of custom shaders separately.
- Check RectTransform anchors, pivot and size together with layout. Exported curves can also drive CanvasGroup alpha, particle start size, speed and color, and serialized number and boolean fields on scripts. The [component comparison](../Validation/simulator/channels.json) checks 144 values including a nested field, per-slot properties and texture scale and offset. Array elements in that test retain their authored values.

### React to state changes

Attach a [StateMachineBehaviour](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/StateMachineBehaviour.html) to the state or sub-state machine in Unity’s Animator window. Use `OnStateEnter`, `OnStateUpdate` and `OnStateExit` for state logic. For a nested machine, also check `OnStateMachineEnter` and `OnStateMachineExit` on transitions through its entry and exit nodes.

```csharp
using UnityEngine;

public sealed class Laps : StateMachineBehaviour
{
    public int visits;

    public override void OnStateEnter(
        Animator animator, AnimatorStateInfo state, int layerIndex)
    {
        visits++;
    }
}
```

Read `animator.GetBehaviour<Laps>().visits` on an Animator using that controller. Each Animator owns its own counter unless you add `[SharedBetweenAnimators]`. For a specific state, pass its full path hash and layer to `GetBehaviours`. For example, use `Animator.StringToHash("Base Layer.Run.Sprint")` for Sprint inside Run.

`Animator.Play` queues a change until the next evaluation. During a cross-fade both the source and target can receive callbacks. The [controller trace](../Validation/simulator/actors.json) covers 21 evaluations, including a nested transition, a seek, a cross-fade and rebind. PS136 flags synchronized timing and interruption cases. The standalone player lets an active blend finish.

### Blend shapes and constraints

The compiler keeps sparse position and normal changes for supported blend shapes. Compare zero, intermediate and full weights on an animated skinned mesh. The Lens [MeshBuilder](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.MeshBuilder.html) can expand a shared vertex into several triangle corners. The bridge writes all corresponding corners during updates. PS133 means the bone mapping needs repair. See the [morph test](../Validation/simulator/morphs.json).

Position, rotation, scale, parent, aim and look-at constraints use their exported sources and weights. Move the source before testing locked axes, offsets and changing weights. A cycle, custom solver or a different update order can change the pose. See the [Unity position constraint](https://docs.unity3d.com/6000.7/Documentation/Manual/class-PositionConstraint.html) and [constraint trace](../Validation/simulator/constraints.json). Legacy [AnimationState](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AnimationState.html) workflows also support selected time, speed, loop and playback calls.

## Physics and collisions

Use primitive shapes for intentional interaction. The portable runtime has fixed steps, collision queries, triggers and bodies in two and three dimensions. It implements a subset of Unity physics. Shape agreement alone does not imply identical trajectories for dense stacks, fast impacts or complex constraints.

Start at 50 simulation ticks per second. Check the fastest object against the thinnest trigger. Reduce speed, increase trigger width or test a higher tick rate if necessary. Separate visual geometry from its contact volume. Use a box or sphere trigger for an XRI socket. A MeshCollider uses triangle surfaces or a convex hull unless PS121 reports a fallback to bounds. See [Physics and casts](Physics.md) for solver choices and measured differences.

## Sprites

Tidepool combines an atlas, sprite changes, ordering, flip, tint and Rigidbody2D triggers. Compare an edge-on sprite and a moving one. Check the center, bounding box and trigger entry while paused. Keep subimages in the atlas and review any filtering at the image boundary.

![Tidepool in Unity](../docs/public/images/tidepool-unity.png)

For orthographic games, see [2D games](Panels.md) for editable maps, sprite masks and lighting. Check follow damping, dead zones, blends and confinement with a moving target if you use a [Cinemachine Position Composer](https://docs.unity3d.com/Packages/com.unity.cinemachine@6.7/manual/CinemachinePositionComposer.html). The portable solver approximates camera behavior.

## Effects and video

- [Compare 288 particle poses](Effects.md#compare-billboard-corners) and try an emitter with mesh rotation and world collisions. Compare particle counts and trajectories with the same fixed step. The [particle test](../Validation/simulator/drag.json) covers buffer changes, velocity limits and drag. Test random ranges and bursts separately. See [Unity Limit Velocity over Lifetime](https://docs.unity3d.com/6000.7/Documentation/Manual/PartSysLimitVelOverLifeModule.html). For VFX Graph, follow the [baking steps](Projects.md).
- Shuriken’s [Noise module](https://docs.unity3d.com/6000.7/Documentation/Manual/PartSysNoiseModule.html) uses a portable turbulence field. Tune strength, frequency, scroll and remapping at the same fixed step. Check displacement, rotation and visible quad size. The [noise test](../Validation/simulator/noise.json) covers Low, Medium and High. PS173 means individual paths can differ, even with the same random seed. Use explicit transforms for an effect that must land on a target.
- [Play video](Movies.md) on a scene surface, a render texture or a virtual camera. Compare the six fit modes and try a short imported clip before changing to a URL.
- Check the first visible frame, pause, seek, resume and final state in Preview. The Lens [video texture provider](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.VideoTextureProvider.html) can finish a seek asynchronously. See the [seek trace](../Validation/simulator/video.json).

## When results differ

Start with Geometry only and a fixed camera. Compare the same frame at the same scale. Enable scripts, animation and interaction in separate passes. Compare a standalone Lens to Play to Lens to distinguish host-side simulation from portable code. Finally check the device’s frame time, thermal behavior and tracking in the room where the game will be used.
