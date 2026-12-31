# Cameras and textures

Show another view of the game inside a monitor, mirror or photo album. Keep the camera that draws the game screen separate from the one that supplies its image. Both cameras see Unity objects. These APIs cannot capture the wearer’s surroundings.

For two views on the same game screen, see [split screens and camera depth](Multiplayer.md#compare-camera-views). For a separate feed, follow the texture example below.

## Play Field Notes

Choose a bird with a click, tap or Enter. When **Shutter** lights up, take a portrait. Watch the live camera return to the forest while the picture stays still. Capture all three birds, then choose **Again**.

**Watch test run** plays the ray and fingertip sequence used in Lens Studio. **Pause** holds a view so you can inspect it. The browser runs the exported C# methods and meshes with an unlit canvas renderer and HTML controls. The [signed Lens test](../Validation/simulator/kit-photo.json) uses the real Lens render surface. The color pixel count excludes the main display, depth, staging copies and temporary projection buffers.

## Follow a frame

1. Open [Field Notes](https://polyspecs.dev/samples/field-notes/) in the [Arcade starter](Arcade.md). Select **Main Camera**. Its orthographic view and [PolyScreen](https://polyspecs.dev/api/polyscreen/) define the square game panel.
2. Expand **Field Notes** and select **Viewfinder**. The camera is initially disabled. In Play Mode the sample gives it a 640 × 360 color texture and enables it. Its culling mask includes only layer 28, the forest and birds. The main camera excludes that layer.
3. Select **Journal / Live**. Its [RawImage](https://docs.unity3d.com/Packages/com.unity.ugui@2.7/api/UnityEngine.UI.RawImage.html) displays the texture. Select a bird and compare the camera’s orthographic size with the value under the browser demo. It moves from 3.375 to 1.42.
4. Press **Shutter**. [FieldNotes.Shoot](https://polyspecs.dev/api/fieldnotes/#Shoot) blits the completed frame into a separate 256 × 144 texture. The live texture keeps changing. A second reference to it would change every photo too.
5. Exit Play Mode. Choose **Tools / PolySpecs / Build and Preview** and select **Analyze**. Expect [PS153](https://polyspecs.dev/diagnostics/#PS153) because `Graphics.Blit` includes the texture transfer code. The warning describes the memory and precision limits for [readable textures](Sprites.md). It does not mean a photo exceeded the limit.
6. Build a standalone SPK and open the generated project in Lens Studio. In **Simulator**, take a photo and pan to a different bird. Confirm that the print stays still as the viewfinder moves. Check frame time and texture quality on glasses.

![Unity Play Mode. The finch fills the frame and Shutter is available.](../docs/public/images/field-close-1.png)

![Unity Play Mode. The three stills stay fixed as the live view widens.](../docs/public/images/field-album.png)

## Track markers in a camera

Use a `CullingGroup` when dozens of markers, AI agents or targets can share one camera test. The group answers two different questions. Does the camera see a sphere? How close is it to a point you choose? In the diagram, compare **Pan** with **Move origin**. Panning changes visibility. Moving the origin changes the distance bands.

### Update a marker pool

Add this component to a scene. Assign a camera, a player transform and the objects to track. The objects can move independently of the player. The example keeps the same sphere array and updates positions in `LateUpdate`, before the camera culls the scene.

```csharp
using UnityEngine;

public sealed class MarkerPool : MonoBehaviour
{
    public Camera viewer;
    public Transform player;
    public Transform[] targets;
    CullingGroup group;
    BoundingSphere[] spheres;

    void OnEnable()
    {
        spheres = new BoundingSphere[targets.Length];
        for (int i = 0; i < targets.Length; i++)
            spheres[i] = new BoundingSphere(targets[i].position, 0.5f);

        group = new CullingGroup();
        group.targetCamera = viewer;
        group.SetDistanceReferencePoint(player);
        group.SetBoundingDistances(new[] { 0.5f, 1.5f, 3.5f });
        group.SetBoundingSpheres(spheres);
        group.SetBoundingSphereCount(spheres.Length);
        group.onStateChanged += Changed;
    }

    void LateUpdate()
    {
        for (int i = 0; i < targets.Length; i++)
            spheres[i].position = targets[i].position;
    }

    void Changed(CullingGroupEvent e)
    {
        if (e.hasBecomeVisible)
            Debug.Log(targets[e.index].name + " entered band " + e.currentDistance);
    }

    void OnDisable()
    {
        group.onStateChanged -= Changed;
        group.Dispose();
    }
}
```

The group measures the distance to the nearest **surface** of a sphere. A radius of 0.5 m with a center 4 m away puts its nearest point at 3.5 m. It stays in the last band. Farther markers become invisible unless you end the array with `float.PositiveInfinity`. A marker outside the camera view can still cross a band.

- Read `IsVisible`, `GetDistance` and `QueryIndices` after the camera renders. A disabled group keeps its last readings. Assign a separate group to each additional camera.
- Page through `QueryIndices` by the **length of the result buffer**. For example, a four-slot buffer starting at index 8 checks indices 8 to 11. A page can return zero results even when later pages have matches. Only read the returned number of entries.
- Remove an entry with `group.EraseSwapBack(index)`. Keep parallel arrays in step with `CullingGroup.EraseSwapBack(index, targets, ref count)` and iterate up to `count`. Replace the distance thresholds by calling `SetBoundingDistances` again.
- Use frustum planes and distance bands for gameplay. Unity's baked occlusion data and objects in the wearer's room do not occlude these markers. A visible marker can be anywhere in the Unity camera's view.

[Lookout](../Validation/simulator/lookout.json) compares 380 values across 56 visibility or distance changes in Unity 6.7 and Lens Studio. It uses a disabled camera with an explicit 64 × 64 render target and switches from orthographic to perspective projection. See [Unity's CullingGroup guide](https://docs.unity3d.com/6000.7/Documentation/Manual/CullingGroupAPI.html) and [QueryIndices](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/CullingGroup.QueryIndices.html).

## Add a live monitor

Create an additional camera. Give it a culling mask that excludes its monitor, then turn off **Enabled**. Put a Raw Image on a world-space Canvas or on an existing game screen. Add this component to a separate active GameObject. Assign the camera and Raw Image in the Inspector.

```csharp
using UnityEngine;
using UnityEngine.UI;

public sealed class GameMonitor : MonoBehaviour
{
    public Camera feed;
    public RawImage display;
    RenderTexture live;

    void OnEnable()
    {
        live = new RenderTexture(640, 360, 16, RenderTextureFormat.ARGB32);
        live.Create();
        feed.targetTexture = live;
        feed.aspect = 16f / 9f;
        display.texture = live;
        feed.enabled = true;
    }

    void OnDisable()
    {
        feed.enabled = false;
        feed.targetTexture = null;
        display.texture = null;
        live.Release();
        Destroy(live);
    }
}
```

This component owns the dedicated camera and texture for its lifetime. Set the Raw Image rectangle to a 16∶9 aspect. For a one-shot feed, leave the camera disabled and call [Camera.Render](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Camera.Render.html) with its target assigned. PolySpecs captures the camera settings when you call `Render`. The Lens submits the draw to the GPU. The [Aperture test](../Validation/simulator/aperture.json) compares two feeds with different projection, layer and update settings.

## Read a camera image in the same tick

A photo booth can render its subject, read the pixels and hand a texture to the UI in one call. Assign an explicit render target to a disabled camera. Allocate a readable `Texture2D` once with the same dimensions.

```csharp
void TakePhoto(Camera camera, Texture2D photo)
{
    RenderTexture previous = RenderTexture.active;
    try
    {
        camera.Render();
        RenderTexture.active = camera.targetTexture;
        photo.ReadPixels(new Rect(0, 0, photo.width, photo.height), 0, 0, false);
        photo.Apply(false);
    }
    finally
    {
        RenderTexture.active = previous;
    }
}
```

Call this from `Update` when the shutter is pressed. PolySpecs can pause the current game tick while a draw finishes. The next statement sees the completed image and the same `Time.frameCount`. Each additional draw followed by a CPU read can cost another display update. Keep the live view on the GPU by binding a Raw Image directly to the render target.

- The compiler follows direct C# calls from `Start`, `FixedUpdate`, `Update`, `LateUpdate` and resumed coroutines. It checks the target of `ReadPixels`, `Graphics.CopyTexture` and CPU-backed blits. A pending draw to an unrelated target does not delay the read.
- In synchronous event listeners and native callbacks, set a request flag and read it from `Update`, or consume a previously completed image. A callback that cannot suspend fails if it tries to read an outstanding draw.
- Read from an explicit game texture up to 1,024 pixels per edge. The optical view is unavailable. Use [asynchronous readback](GPU.md#keep-a-readback-valid) for recurring transfers.

See the [shutter test](../Validation/Runtime/Clients/ShuttersTrial.cs) for repeated draws, texture copies and cleanup when a read is followed by an exception.

## Save a picture of the game

Use Game View for a scoreboard snapshot, a photo album or a thumbnail. The image contains game pixels. The optical view, the operating system and other Lenses are outside the capture.

1. Finish drawing the frame. In a coroutine, yield `new WaitForEndOfFrame()` before reading the completed image.
2. Call `ScreenCapture.CaptureScreenshotAsTexture()` to get a Texture2D. Pass the result to your UI. Destroy it when you replace the thumbnail.
3. For an existing RenderTexture, call `ScreenCapture.CaptureScreenshotIntoRenderTexture(target)`. Save and restore `RenderTexture.active` if you also use `ReadPixels`.
4. For a PNG, call `ScreenCapture.CaptureScreenshot(path)` with a new [local path](LocalAssets.md#save-and-read-files). Wait for the file before reading it. Use a deadline and handle failures.

The Game View limit is 4,096 pixels per edge and 4,194,304 pixels in total, including the `superSize` multiplier. A multiplier of two quadruples the pixel count. Keep a small thumbnail for each saved result instead of retaining full-size textures. Spatial scenes can render an explicit camera to a texture.

## Put a control over an object

Project the subject using the **feed** camera. `WorldToViewportPoint` returns a bottom-left origin. For a centered child of the monitor with centered anchors and pivot, subtract the center and multiply by the monitor size.

```csharp
Vector3 uv = feed.WorldToViewportPoint(bird.position);
bool onScreen = uv.z > 0 && uv.x >= 0 && uv.x <= 1 && uv.y >= 0 && uv.y <= 1;
marker.gameObject.SetActive(onScreen);
if (onScreen)
{
    Vector2 size = display.rectTransform.rect.size;
    marker.anchoredPosition = new Vector2(
        (uv.x - 0.5f) * size.x,
        (uv.y - 0.5f) * size.y);
}
```

Here `marker` is the button’s RectTransform. This assumes a full-image UV rectangle. For a cropped feed, first undo the crop with the Raw Image’s UV rectangle. Disable **Raycast Target** on decorative graphics. See [Poke and Unity UI](UI.md) for pointer enter, press, exit and tracking loss.

## Budget a render target

| Resource | Working limit | Advice |
| --- | --- | --- |
| Game color target | A 2D surface or six square cube faces, up to 1,024 pixels per edge within the shared pool | An oversized requested descriptor can keep its logical dimensions while Lens downsizes the surface. Keep both edges at or below the limit for readback. |
| Allocated game targets | 4,194,304 color pixels per scene runtime | Count simultaneously created textures, including temporaries. Four 1,024 × 1,024 surfaces fill the pool. Explicitly release unused textures. |
| Active views | Eight, counting base, overlays, target cameras and custom draw destinations | Reuse a view or disable a feed. Extra internal screen resolve passes also cost GPU time. |
| Precision | RGBA8 color and one sampled mip | HDR, MSAA, stencil, depth format and sRGB settings can differ from Unity. Shader format queries do not imply a matching attachment. |
| Readback | A completed, explicit game color target | `ReadPixels` and copies may wait for GPU work and transfer a full texture. For callbacks and region requests see [asynchronous readback](GPU.md#keep-a-readback-valid). Avoid continuous CPU readback. |
| Signed Lens | 25,000,000 bytes, including scripts and bundled assets | Runtime render targets consume memory after launch. Lowering their resolution does not remove an oversized source asset from the SPK. |

Field Notes starts with 230,400 color pixels. Its three prints add 110,592 pixels. Together they need about 1.3 MiB of raw RGBA8 color storage before depth, copies and other overhead. Reset returns the count to 230,400. See [Package and sign](Build.md) for the separate artifact limit.

### Preserve values above white

Use a linear half or float target for height fields, light intensities or intermediate effects that need values outside 0–1. Use the same channel count and precision when copying a level. For four 32-bit channels, read a `Color` per texel. A four-channel half target stores eight bytes per texel, so use `GetData<ushort>()` and `Mathf.HalfToFloat` to read its component bits.

```csharp
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Experimental.Rendering;

static class HeightProbe
{
    public static void Check()
    {
        var desc = new RenderTextureDescriptor(16, 16,
            GraphicsFormat.R32G32B32A32_SFloat, 0);
        var map = new RenderTexture(desc);
        var active = RenderTexture.active;
        try
        {
            if (!map.Create()) throw new System.InvalidOperationException();
            RenderTexture.active = map;
            GL.Clear(false, true, new Color(-0.25f, 7.5f, 0f, 1f));
            var request = AsyncGPUReadback.Request(map, 0);
            request.WaitForCompletion();
            if (request.hasError) throw new System.InvalidOperationException();
            var value = request.GetData<Color>()[0];
            Debug.Assert(value.r == -0.25f && value.g == 7.5f);
        }
        finally
        {
            RenderTexture.active = active;
            map.Release();
            Object.Destroy(map);
        }
    }
}
```

This one-shot test waits for a result. For a live effect, [keep the readback alive](GPU.md#keep-a-readback-valid) and consume it on completion. Keep each transfer within 16 MiB. A 512 × 512 four-channel float image uses 4 MiB. Its six cube faces need 24 MiB, so copy one face to a 2D texture first or read a smaller mip.

The CPU path retains half and float storage for one, two or four channels on explicit clears, texture copies, blits, supported offscreen filters, generated mips and equirectangular conversion. Display previews use 8-bit color. A snapshot of a game camera drawn by Lens Studio can already be limited to display precision. Filtering, color conversion, anisotropy and the last bit of a half value can vary by GPU.

### Resize a target with the camera

Keep camera-relative allocations in one `RTHandleSystem`. Initialize the pool once, then use `SetReferenceSize` at the start of a frame. Read the scaled viewport when sampling. A previously allocated texture can be larger than the active image. Release the handles when the effect is removed, then dispose the pool. A borrowed texture still belongs to its creator.

- [Reframe](../Validation/simulator/reframe.json) compares a fixed target, a fractional scale, a sizing callback and a borrowed texture while the viewport grows, shrinks and resets.
- [Luma](../Validation/simulator/luma.json) exercises a single-slice XR color target, clears it and reads the pixels after copies. A one-view descriptor maps to one color image. It gives no evidence for stereo texture arrays.
- [Plates](../Validation/simulator/plates.json) reads both targets of a manual camera draw and records its context and camera callbacks. [Folio](../Validation/simulator/folio.json) tests full-screen triangle draws, blits and matrices.

## Stack URP cameras

Use a Base camera on an orthographic game screen or explicit render texture. Set the second camera’s **Render Type** to **Overlay**, assign a separate culling mask, then add it to the Base camera’s **Stack**. Keep the views centered.

- Enable **Clear Depth** for an overlay that must draw in front. Leave it off when nearer objects in the base layer should occlude the overlay.
- Check **Rendering Layers** on lights and meshes independently of the camera’s **Culling Mask**. A hidden light object can illuminate a visible renderer. A light and a renderer need a shared rendering layer.
- Draw a full-screen filter before the overlay’s opaque objects to blur the background while keeping the menu sharp. Compare [the pause pass](RendererFeatures.md#map-a-texture-filter) at the same resolution.
- The runtime follows the stack list, camera enable state, masks and camera transforms. A detached Overlay camera has no independent output.
- [The stack trial](../Validation/simulator/stack.json) compares six frames with Unity. It reverses the overlays, disables a camera, empties the stack, preserves depth for a foreground and background pair and restores both overlays.
- Check [URP camera data](https://polyspecs.dev/bindings/unityengine-rendering-universal/#type-rendering-universal-universaladditionalcameradata) and [Unity’s Camera Stacking manual](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/camera-stacking.html) for setup. For custom color passes, [configure a renderer feature](RendererFeatures.md). Check the stack order on each camera. For camera grading, [add a URP volume](Volumes.md). Deferred attachments need separate review.

## Render a camera on demand

Use a render request to put one camera image in a texture. Choose `UniversalRenderPipeline.SingleCameraRequest` for the base image alone or `RenderPipeline.StandardRequest` to include the stack. Start with a regular 2D destination at mip level zero. Check support before submitting.

```csharp
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public class MonitorFeed : MonoBehaviour
{
    public Camera view;
    public RenderTexture monitor;

    public void Refresh()
    {
        var request = new UniversalRenderPipeline.SingleCameraRequest
        {
            destination = monitor
        };
        if (RenderPipeline.SupportsRenderRequest(view, request))
            RenderPipeline.SubmitRenderRequest(view, request);
    }
}
```

To switch renderers, assign the renderer data assets on the URP asset used by the current quality level. Call `view.GetUniversalAdditionalCameraData().SetRenderer(1)` for the second entry. Pass −1 to use the default. Check [PS445](https://polyspecs.dev/diagnostics/#PS445) if a selection is missing. Rebuild after changing the list.

The [request trial](../Validation/simulator/renderrequests.json) checks 28 values, event order, target restoration and three output images. One image comes from a nested reflection camera. This covers 2D camera requests. A reflection probe that needs six cubemap faces is a separate workflow.

## Capture a reflection

For a glossy moving object, start with a baked probe on a small volume. Match the probe to the visible room, set **Importance** where volumes overlap and turn on **Box Projection** for a box-shaped interior. Walk the object across the boundary. Use [GetClosestReflectionProbes](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Renderer.GetClosestReflectionProbes.html) to inspect the chosen weights. PolySpecs uses the renderer bounds, overlap and priority to select up to two contributions. Edge blending and roughness can differ from Unity.

### Refresh a probe on demand

1. Set the probe to **Realtime** and **Via Scripting**. Start at 64 pixels per face. Exclude the reflecting object's layer from the probe to avoid feedback.
2. Call [RenderProbe](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ReflectionProbe.RenderProbe.html) once after the scene changes. Keep the returned ID. A negative result means the capture could not start.
3. In later frames check [IsFinishedRendering](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ReflectionProbe.IsFinishedRendering.html) with that ID before reading the result. Keep the probe alive throughout the capture. Each face consumes a camera view. With room in the eight-view budget, PolySpecs draws up to three faces per frame. Individual Faces requests one at a time. A busy stack can delay the result.
4. Check a moving object and compare the seams between faces. Dynamic captures use RGBA8 color and a solid sky fallback. Faces can come from different moments. Glossy filtering approximates Unity's output. Compare the [static environment](../Validation/simulator/mirrorview.json) and [camera capture](../Validation/simulator/waterview.json) experiments for six directions.

### Update a single face

Create a square, single-sample render texture with `dimension = TextureDimension.Cube`. Call [Camera.RenderToCubemap](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Camera.RenderToCubemap.html) with a face mask. Use `1 << (int)CubemapFace.PositiveX` for just +X or `63` for all faces. Success queues the requested faces. Wait for the view to render before sampling or copying its pixels. If timing matters, use a probe and poll its ID.

A 256 × 256 cube reserves 393,216 color pixels. Keep space for the main view and any intermediate images. For imported lighting that never needs CPU reads, the exporter can pack the faces with RGBM encoding. PS452 reports this path. Each packed face gets a quarter of the texture edge budget, clamped to 16–256 pixels. For a readable cube use RGBA32 or RGBAHalf and keep the uncompressed face data within 16 MiB.

The [capture comparison](../Validation/simulator/cubecapture.json) samples five pixels on each of six distinct faces, updates +X, checks all six again and copies −X to a 2D image. The [probe trial](../Validation/simulator/probebox.json) separately checks 110 C# values. These tests do not measure physical device cost or establish that an arbitrary water shader will work.

### Keep uploaded pixels and CPU edits separate

[Graphics.CopyTexture](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Graphics.CopyTexture.html) reads uploaded pixels. Call `Apply` first if the copy should include recent `SetPixel` changes. When both textures are readable, a copy can also update CPU storage. Avoid calling `Apply` on a destination with an older CPU copy because it can overwrite the GPU result. Specify face indices for a cube-to-2D copy. Use the base level as the destination of a GPU cubemap copy.

In the [copy trial](../Validation/simulator/residentcopy.json), Unity's Editor and macOS player differed on the CPU values after a copy. The Lens matched the Metal player across 40 checks. Keep a player comparison for pipelines that mix CPU edits and GPU copies.

## Projection, reflection and cropping

The [Camera bindings](https://polyspecs.dev/bindings/unityengine/#type-camera) group screen conversions, matrices, physical lenses and output settings. Use [WorldToViewportPoint](https://polyspecs.dev/bindings/unityengine/#type-camera--WorldToViewportPoint) to place a marker and [ViewportPointToRay](https://polyspecs.dev/bindings/unityengine/#type-camera--ViewportPointToRay) to undo that mapping. Camera queries operate in Unity units. The wearer’s head controls the final spatial view.

For a shifted frustum the bridge renders an enclosing symmetric view and samples its window. A reversed view can flip horizontally. Edge filtering can differ by a pixel. Custom oblique planes can cut static MeshRenderer triangles. Skinned, morphed, procedural and transparent geometry need an individual check. Avoid shear and overlapping off-axis passes on the same target.

The [mirror check](../Validation/simulator/looking.json) runs the Gamekit3D mirror component against a small color chart. It checks the reflected matrices, a mesh crossing the clip plane and texture cleanup. The [physical lens check](../Validation/simulator/shift.json) compares Fill, Overscan, a custom perspective frustum and an offset orthographic projection.

## Draw meshes from C#

Use [Graphics](https://polyspecs.dev/bindings/unityengine/#type-graphics) for a one-frame draw. Supply a readable triangle mesh and a supported material. An instance list can use a start offset. For repeatable groups, record a [CommandBuffer](https://polyspecs.dev/bindings/unityengine-rendering/#type-rendering-commandbuffer), attach it to a camera, then remove and release it when the owner disables.

- To capture a one-frame draw, submit it before calling `Camera.Render()`. Pass that camera explicitly or leave the camera unset for all eligible views. Check the draw layer against the capture camera’s culling mask. Use the appropriate submesh index when the mesh has multiple materials.
- The bridge replays draws using shared geometry and transient renderers. Send up to 1,023 transforms in each [instanced call](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Graphics.DrawMeshInstanced.html). Split larger arrays across calls. Each batch, camera and renderer list adds work to the frame. Profile the combined result on SPECS.
- When drawing a renderer list, check a skinned character entering and leaving the view alongside static geometry. The bridge reuses separate visuals for static meshes, skinned meshes, cloth, editable buffers and blend shapes. The order of the commands still controls the submission order.
- Materials and textures remain references. Matrices, array contents and property block values are captured when recording. [The draw test](../Validation/simulator/batch.json) checks 50 pixels before and after draw retirement and buffer removal.
- [RenderPipelineManager](https://polyspecs.dev/bindings/unityengine-rendering/#type-rendering-renderpipelinemanager) invokes context, frame and camera events. [The event test](../Validation/simulator/pipeline.json) executes a pooled command buffer. A rendering context expires when the callback sequence ends.
- Use a single color destination. To resample a camera view, [map a source rectangle](RendererFeatures.md#crop-or-mirror-a-camera-view). Camera events are grouped around the Lens draw. Check [render state and attachments](RendererFeatures.md#check-attachments). The bridge can replay instances as individual draws. Exact timing within a Unity render stage, indirect drawing and multiple simultaneous color attachments require separate validation.

## Update a custom texture

Use a [Custom Render Texture](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/CustomRenderTexture.html) to accumulate a trail, run a simulation on a grid or share a changing texture between materials.

1. Start with a 64 × 64 2D target. Set **Initialization Mode** to **On Load** and **Update Mode** to **On Demand**. Choose a clear color with a visible alpha.
2. Assign the update material and reference the texture from a visible material or RawImage. Enable **Double Buffered** if the shader reads the previous result through `_SelfTexture2D`.
3. Call `Update()` to queue one iteration. Check the result on a later frame. The texture keeps its settings until you change them. Finish setting all material properties and zones before the update runs.

To test a small brush, assign the texture to this component and call `Stamp` once. The center quarter of each axis receives pass zero. Compare the center pixel and an untouched corner, then check a second stamp with the hand controller.

```csharp
using UnityEngine;

public sealed class BrushStamp : MonoBehaviour
{
    public CustomRenderTexture surface;

    public void Stamp()
    {
        surface.updateZoneSpace = CustomRenderTextureUpdateZoneSpace.Normalized;
        surface.SetUpdateZones(new[] {
            new CustomRenderTextureUpdateZone {
                updateZoneCenter = new Vector3(.5f, .5f, .5f),
                updateZoneSize = new Vector3(.25f, .25f, 1f),
                passIndex = 0
            }
        });
        surface.Update();
    }
}
```

The zones persist. Call `ClearUpdateZones()` on a later frame before the next full-surface update. To run several passes in order, create one zone per pass and set `needSwap` on a later zone when it needs the preceding result. A second surface and extra copies cost memory and time.

When double buffering is on, a pass writes to the working image returned by `GetDoubleBufferRenderTexture()`. The sampled texture exposes the image from the last swap. Check both if a readback appears one update behind. A regular full-surface update swaps before drawing. For explicit zones, `needSwap` controls that boundary.

The exporter translates compatible fragment passes into compute kernels. Supply the shader source in your project or a package. Use the standard `CustomRenderTextureVertexShader` or `InitCustomRenderTextureVertexShader`. Use `Blend Off` to replace pixels or specify source and destination factors. Color and alpha can use separate factors and operations. Choose Add, Sub, RevSub, Min or Max and set `ColorMask` to preserve untouched channels. You can drive these states from material properties. Use a single target. Stencil, GrabPass and UsePass are outside this path. Each pass needs a fragment entry point. Keep inputs 2D and the target single-sample, at most 1,024 pixels per edge, with **Enable Random Write** off. Check [PS495](https://polyspecs.dev/diagnostics/#PS495) and the build report for the material and pass. Compare the actual target values if you rely on floating-point channels. The displayed preview can clip them.

## Map one image pass

An ordinary Unity shader can have several named passes. [Material](https://polyspecs.dev/bindings/unityengine/#type-material) and [Shader](https://polyspecs.dev/bindings/unityengine/#type-shader) can inspect the exported pass names, tags and property metadata. The Lens draws its mapped surface. Reading the source pass count does not load or execute Unity shader code.

For a script that combines two textures in `OnRenderImage`, put [PolyImagePass](https://polyspecs.dev/api/polyimagepass/) on the main orthographic game camera. Assign the shader used with `Graphics.Blit`. Enter the exact property names for **Background** and **Overlay**. Leave Background empty to sample the incoming game image. Leave Overlay empty for a single source. Use straight alpha for the foreground. Pick **Stretch**, **Match Width**, **Match Height** or **Cover**. Check the result at an odd width.

The [Robodash check](../Validation/simulator/mosaic.json) runs six original camera and UI components. Its test scene supplies an explicit texture mapping. This checks composition and resizing independently of the rest of the game.

## Cull objects in a renderer feature

Use `Camera.TryGetCullingParameters` in a [custom render pass](RendererFeatures.md#select-objects-by-layer). You can adjust layer masks, layer distances and frustum planes, then create a renderer list for that camera. For a bounds test outside the render loop, use `GeometryUtility.CalculateFrustumPlanes` and `TestPlanesAABB`.

## Camera alternatives

Choose the destination and effect before scheduling an extra camera pass.

| Call | How to adapt |
| --- | --- |
| `Camera.RenderToCubemap` | Use [a cube target and a face mask](#update-a-single-face). Supply an equirectangular asset separately if your effect needs one. |
| `Camera.RenderWithShader` | Give the affected renderers supported materials. For a foreground over a background, map an explicit two-texture pass. |

## Troubleshooting

| Symptom | First check |
| --- | --- |
| A monitor turns black or shows itself | The feed must exclude the monitor’s layer. Assign the target before enabling the camera. |
| A photo changes after capture | Allocate a separate destination, blit once and restore `RenderTexture.active`. Wait for a completed draw. |
| Positions agree but an edge is soft | Check filter mode, actual target resolution and physical gate fit. Compare the unshifted result first. |
| A draw persists or disappears too early | Check which camera owns the buffer, its event, the first material pass, and whether the draw was for one frame. |
| Analyze reports PS178–PS184 | See [Build diagnostics](https://polyspecs.dev/diagnostics/#PS178) for allocation, readback, projection, command and stack checks. |

For exact results see the [camera values](../Validation/simulator/optics.json), [target values](../Validation/simulator/targets.json), [recorded commands](../Validation/simulator/commands.json) and [shader metadata](../Validation/simulator/paletteinfo.json). The hardware still needs a separate test of response time, depth and sustained load.
