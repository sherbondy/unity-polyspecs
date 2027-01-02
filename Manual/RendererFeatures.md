# URP renderer features

Use a renderer feature to change a game camera’s output. This guide adds a color effect to an orthographic game screen or a [camera texture](Cameras.md#add-a-live-monitor). The effect only sees game pixels. The physical view through the glasses stays unchanged.

Use [volumes and color grading](Volumes.md) for built-in URP effects. Use a custom feature when the game needs its own pass.

## Try Harbor Grade

[Download Harbor Grade](https://polyspecs.dev/downloads/harbor-grade.zip) or inspect the [C# feature](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/HarborGradeFeature.cs) and [shader](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/HarborGrade.shader). Use Render Graph in Unity 6.7 LTS with URP 17.7.

1. Start with a small URP scene. Try [Field Notes](Cameras.md#play-field-notes) in a copy of [PolySpecs Arcade](Arcade.md). Extract the ZIP and copy both source files into a folder under **Assets**.
2. Create a material. In its Shader menu choose **PolySpecs Checks / HarborGrade**. Set **Strength** to 0.62, **Response** to 0.8 and **Spread** to 0.66.
3. Select the Universal Renderer Data asset used by your game camera. In its Inspector choose **Add Renderer Feature / Harbor Grade Feature**. Assign the material. See [Unity’s setup guide](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/urp-renderer-feature.html).
4. Enter Play Mode. Toggle the feature. Look for darker midtones and softer edges. Set **Spread** to 0 to compare sharp edges, then set **Response** to 0 to see just the color mix. If the same renderer draws a monitor and the main panel, the monitor can receive the effect twice.
5. Exit Play Mode. In **Tools / PolySpecs / Build and Preview** choose **Standalone game** and **Analyze**. Look for `HarborGradeFeature (script)` under **URP renderer features**. Check that PS193 names `_Strength`.
6. Build the SPK and open the project in Lens Studio. Compare the same view in Simulator. Check both bright and dark areas, especially if you use transparency.

In the [Field Notes run](../Validation/simulator/harbor.json), the game screen and viewfinder both used Harbor Grade. The check followed the animated strength for 60 frames, took three different pictures using ray and poke input, then reset the album.

Renderer settings apply to every camera that uses that renderer. To isolate an experiment, duplicate the renderer data, add it to the active URP asset’s renderer list and select that renderer on the test camera.

## Compare the colors

Pick a pixel in the [recorded comparison](https://polyspecs.dev/renderer-features/#compare-the-colors). Use the arrow keys to move one pixel at a time. **Source** shows the game camera before the effect. **Unity** and **Simulator** show what the two renderers drew. The numbers below the image are the actual red, green and blue values. A difference of 1 means one step out of 255.

1. Choose **Color curve** and switch between frames 14, 48 and 84. The script sets Strength to 0.21, 0.82 and 1.0.
2. Pick **Neighbor filter**. Compare **Centers** and **Edges**. The middle of a flat tile should stay the same as **Color mix**, while its edge picks up nearby colors.
3. Choose **Curve + filter** and compare the [Render Graph](../Validation/simulator/urp-palettecombined.json) and [compatibility](../Validation/simulator/urp-classiccombined.json) runs. Each report includes the signed package hash, sample coordinates and full RGB images.

The nine full-image recordings cover 165,888 pixels across 27 frames at 96 × 64. The largest RGB difference was 1 out of 255. Other options such as [two color passes](../Validation/simulator/urp-palettedouble.json) show 24 center samples only. Test the full-resolution scene on your glasses, including transparency and performance.

## Change strength from C#

Add this script to an active object. Assign the **same material asset** to the script and the renderer feature. The picture cycles between its original colors and the full effect.

```csharp
using UnityEngine;

public sealed class HarborFade : MonoBehaviour
{
    public Material grade;
    static readonly int Strength = Shader.PropertyToID("_Strength");

    void Update()
    {
        grade.SetFloat(Strength, Mathf.PingPong(Time.time * 0.4f, 1f));
    }
}
```

PS193 identifies the one scalar Range property that can change during play, when available. Stay within its declared limits. Rebuild to change the other inputs. The [three-step check](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/GradeDial.cs) uses 0.21, 0.82 and 1.0.

## Compare camera passes

Choose a frame and select a tile to inspect the recorded pixels. The two strips show Unity 6.7 and the signed Lens in Simulator. Each tile uses a center sample. In the depth test the area above each tile also shows a sample outside the object.

### Highlight an object behind a wall

1. Create a wall with an opaque green material. Put an opaque blue cube on a separate **Target** layer. Keep both layers in the game camera’s culling mask.
2. In the active Universal Renderer Data asset, choose **Add Renderer Feature / Render Objects**. Set the event to **After Rendering Opaques**, the queue to **Opaque** and the layer mask to **Target**.
3. Set the override mode to **Material**. Assign a red unlit material and use pass 0. Enable **Depth**, turn off **Write Depth** and choose **Greater**.
4. Move the cube behind the wall and back in front. The hidden silhouette should turn red. The visible face should stay blue. Choose **Equal** and watch which surface the second draw can reach.

See [Unity’s Render Objects settings](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/renderer-features/renderer-feature-render-objects.html). The [depth trial](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/OcclusionTrial.cs) puts nine tiles on separate layers and [records all nine comparisons](../Validation/simulator/occlusion.json). Check transparent sorting, stencil and any camera override separately. A script that changes the depth function at runtime needs more material variants than an authored list.

### Drive a full-screen effect from C#

Choose **Add Renderer Feature / Full Screen Pass Renderer Feature**. Set the injection point to **After Rendering Post Processing**. Use **Fetch Color Buffer**, leave additional requirements empty and keep the depth and stencil attachment off. Assign a material that samples the blit source, for example URP’s **Fullscreen Invert Colors** graph. Give your script the same material asset as the pass.

```csharp
using UnityEngine;

public sealed class ImpactFlash : MonoBehaviour
{
    [SerializeField] Material effect;
    static readonly int Intensity = Shader.PropertyToID("_Intensity");

    public void SetStrength(float value)
    {
        effect.SetFloat(Intensity, Mathf.Clamp01(value));
    }
}
```

Call `SetStrength(0.25f)` from your damage response, then return to zero. Set the value before the camera renders. The [color trial](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/InversionTrial.cs) uses the Shader Graph shipped with URP 17.7 and [records five frames](../Validation/simulator/inversion.json). Set the viewer to **Full Screen Pass** to compare them.

PolySpecs measures the selected pass in Unity. **PS193** lists the scalar and range you can animate, if available. A pass with fixed inputs needs a rebuild after material changes. Reading time, other camera buffers or an additional texture can prevent export. Use a camera color target and review the [color model](#map-a-color-shader) and [Unity’s injection points](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/renderer-features/renderer-feature-full-screen-pass.html). Check the effect with your other passes enabled.

## Adapt a custom pass

PolySpecs inspects each camera’s active renderer during standalone export. [BuildReport.rendererFeatures](https://polyspecs.dev/api/buildreport/#rendererFeatures) lists the feature scripts, disabled entries and omitted pipeline effects. Check the camera’s renderer override and active quality level if a feature is missing.

| Unity code | How to use it |
| --- | --- |
| [ScriptableRendererFeature](https://polyspecs.dev/bindings/unityengine-rendering-universal/#type-rendering-universal-scriptablerendererfeature) | Build the pass in `Create`. Filter cameras in `AddRenderPasses` and enqueue in the required order. Passes with the same event retain enqueue order. |
| [Render Graph](https://polyspecs.dev/bindings/unityengine-rendering-rendergraphmodule/) | Use `RecordRenderGraph`, read the active color and [create an output texture](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/render-graph-create-a-texture.html). Add a [blit](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/render-graph-blit.html) and assign the result to `UniversalResourceData.cameraColor`. A graph handle expires with the camera invocation. |
| [Port a compatibility pass](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/render-graph.html) | In Unity 6.7, move work from `Configure` and `Execute` into `RecordRenderGraph`. Declare every input and output. Earlier URP projects can still run the compatibility path where Unity provides it. |
| [Frame data](https://polyspecs.dev/bindings/unityengine-rendering/#type-rendering-contextcontainer) | Share an authored `ContextItem` between passes for one camera. Clear references in `Reset`. Store persistent outputs in a separate render texture. |

### Crop or mirror a camera view

Use a blit when a monitor or rear-view mirror needs a different part of a game camera. A source rectangle uses normalized UV coordinates. A destination viewport uses pixels. For example, this [Blitter](https://docs.unity3d.com/Packages/com.unity.render-pipelines.core@17.0/api/UnityEngine.Rendering.Blitter.html) call starts at the right edge, moves left across half the image and keeps the full height.

```csharp
using UnityEngine;
using UnityEngine.Rendering;

static class MirrorView
{
    // The caller owns both RTHandles and submits the command buffer.
    public static void Record(CommandBuffer cmd, RTHandle source, RTHandle mirror)
    {
        var rightHalf = new Vector4(-0.5f, 1f, 1f, 0f);
        Blitter.BlitCameraTexture(cmd, source, mirror, rightHalf, 0f, true);
    }
}
```

The first two components set the scale. The last two set the offset. In [Render Graph](https://docs.unity3d.com/Packages/com.unity.render-pipelines.core@17.0/api/UnityEngine.Rendering.RenderGraphModule.Util.RenderGraphUtils.html), pass `new Vector2(-0.5f, 1f)` and `new Vector2(1f, 0f)` as the scale and offset of `AddBlitPass`. Use a separate output handle. Select clamp-nearest for pixel art or clamp-bilinear for a smoother image.

- To draw into part of a texture, set the target and viewport before `Blitter.BlitTexture`. Enable a scissor to clip that draw without stretching the image. Disable it before drawing outside the rectangle.
- PolySpecs combines the sampling rectangles of successive camera copies into one view. Keep the requested UVs between 0 and 1. Use the full camera image for a filter that samples neighboring pixels. A single resolve cannot preserve arbitrary earlier layers or the rounding of every intermediate texture.
- Use mip zero for a recorded camera. For a texture with a mip chain, `Blitter` accepts a finite fractional level. The point sampler reads the base level. Bilinear sampling uses the nearest available level and filters within that level. This follows the [Unity Metal comparison](../Validation/Players/Twill/Runtime/TwillTrial.cs). Render Graph subresources and `CopyTexture` still use integer indices.
- Both paths write a single 2D color target at its base mip. A [floating-point target](Cameras.md#preserve-values-above-white) can retain HDR values during offscreen filtering. If a cropped image shifts by one texel, check [the viewport and scissor together](../Validation/Players/Pane/Runtime/PaneTrial.cs). At a texel boundary, point sampling can select the neighboring texel.

### Select objects by layer

Use `Camera.TryGetCullingParameters` to obtain a copy of the [culling parameters](https://polyspecs.dev/bindings/unityengine-rendering/#type-rendering-scriptablecullingparameters). Set the layer mask, distances or frustum planes before calling `Cull`. Feed the result, filtering settings and drawing settings into a renderer list. Use that list during the same camera invocation.

The [layer check](../Validation/simulator/urp-filter.json) clears the camera to green and draws the yellow cube on layer 22. The red cube on layer 21 stays hidden. A [second check](../Validation/simulator/urp-targetsweep.json) changes the mask twice and compares the camera with a persistent copy.

### Draw a renderer list

Use a camera's culling result with drawing settings and filtering settings. Narrow the layer mask and queue range before creating the list. If a shader tag matters, check the tag on each material pass. A renderer with two materials can contribute to different lists.

A list keeps the settings from the time it was created. Build the next list after changing the material, shader override or `RenderStateBlock`. In the [stencil example](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/RenderListFeature.cs), one draw writes the mask and the next reads it. The [comparison](../Validation/simulator/renderlist.json) samples the normal mask, its inverse and the restored image.

#### Filter and sort a transparent pass

A GameObject layer, a rendering layer and a sorting layer are independent. This example selects GameObjects on layer 8, keeps the renderers with bit 0 or 2 set and includes sorting layer values from −2 through 4. Change all three to match the layers in your project.

```csharp
var filter = new FilteringSettings(RenderQueueRange.transparent, 1 << 8, 0x5u);
filter.sortingLayerRange = new SortingLayerRange(-2, 4);

var order = new SortingSettings(camera) {
    criteria = SortingCriteria.CommonTransparent,
    distanceMetric = DistanceMetric.CustomAxis,
    customAxis = Vector3.up
};
var draw = new DrawingSettings(new ShaderTagId("UniversalForward"), order);
draw.SetShaderPassName(1, new ShaderTagId("SRPDefaultUnlit"));
```

Pass `draw` and `filter` into `RendererListParams` with that camera's culling results. Start with two overlapping transparent objects at different heights. Reverse the axis and check their overlap. If the order stays the same, check that they share a sorting layer, order in layer and material queue. Those keys take precedence over distance. See Unity’s [sorting criteria](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Rendering.SortingCriteria.html) and [filter settings](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Rendering.FilteringSettings.html).

- Use `FilteringSettings.defaultValue` for an inclusive filter. A zero-initialized filter has no enabled layers. Queue bounds are inclusive from 0 to 5000. An inverted interval is empty.
- Sorting uses the camera, renderer bounds or a custom axis. Opaque depth buckets are approximate. Verify overlapping surfaces when priorities tie. The Lens controls GPU batching.
- `excludeMotionVectorObjects` compares the current and previous world transforms. This covers rigid movement across frames. It misses deformation that leaves the transform unchanged. The filter can select renderers for an override material. It does not generate a native motion-vector texture. BatchRendererGroup submissions are outside this path.

### Select a pass and draw a second view

A material can use different kernels in successive blits. Set the material pass index on each blit and give the intermediate color texture its own handle. In [Crosswind](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/CrosswindFeature.cs), the first pass filters across the image and the second filters along it. The feature looks up a literal shader name at runtime. Check `Shader.Find` for null and inspect `isSupported`. A resolved name alone tells you little about how a custom effect will look.

For a second view in a raster pass, save the camera matrices, call `SetViewProjectionMatrices` and issue the draws. Restore both the view and projection before drawing from the main camera again. Set the viewport in target pixels and restore it too. [Vista](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/VistaFeature.cs) shifts two objects and draws a third into a 32 × 32 inset using the original matrices.

[Crosswind results](../Validation/simulator/crosswind.json) and [Vista results](../Validation/simulator/vista.json) each compare four 64 × 64 color targets against Unity. The largest RGB difference in these tests was one level out of 255. Test your own shader passes and camera targets at their actual resolution.

### Check attachments

For a geometry draw, bind one color attachment. For a full-screen effect, a **Render Graph raster pass** can split one input image across several color outputs. This works well for operations like separating a mask from a tinted image.

1. Give each output a distinct texture. Bind slot zero and any additional slots through seven with `SetRenderAttachment`. Use the same dimensions, first mip and first slice across attachments.
2. Read a separate source through `_BlitTexture` or `_MainTex`. For framebuffer fetch, bind the input slot with `SetInputAttachment` and `AccessFlags.Read`. Read it at the current pixel with `LOAD_FRAMEBUFFER_INPUT` and keep the viewport full size.
3. Draw a full-screen triangle. Route channels and apply constant or uniform scales and offsets. Keep each output independent. PolySpecs translates the supported math into separate draws that see the same source image. Account for the extra reads and writes in the frame budget.
4. Sample each output in a later pass. A texture cannot be both an attachment and a sampled texture in one pass. Copy a transient result into a persistent target before the pass ends if you need it later.

Compare [Trichrome](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Trichrome/Runtime/TrichromeTrial.cs) for multiple outputs and [Groundglass](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Groundglass/Runtime/GroundglassTrial.cs) for framebuffer reads. For buffered work, see [compute passes](GPU.md#record-a-compute-pass).

### Split a camera image

Choose a background color. Unity’s URP multiple render targets example writes red, green and blue into separate textures. On each pass the camera sees a dark stripe in a different position. Both players record every fourth pixel along the center row of each output. A black row means that channel is absent.

Start with white. Look for the same dark stripe in all three outputs. Then choose cyan. Red should disappear, and the stripe should move left in green and blue. The [signed recording](../Validation/simulator/trichrome.json) compares four backgrounds, three target indices and 72 RGBA samples per background. These are measured scan lines. They cover one row of each image.

For a case where channels differ, [inspect the compute heatmap](GPU.md#inspect-a-compute-heatmap).

### Inspect culling and shadow inputs

Check `CullingResults` in the camera pass that produced it. Compare the culling planes, visible lights and reflection probes, and their index maps. [Eclipse](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Eclipse/Runtime/EclipseTrial.cs) exercises directional, spot and point shadow transforms. Shadow matrices and caster bounds can be available even when a shadow texture is missing. In the [attachment trial](../Validation/simulator/renderstamp.json), Unity supplied two shadow textures and the Lens supplied neither. Call `TextureHandle.IsValid()` before sampling optional inputs and choose a fallback for missing ones.

Check [PS446](https://polyspecs.dev/diagnostics/#PS446) for unavailable shader inputs and [PS449](https://polyspecs.dev/diagnostics/#PS449) for render state limits. Use the first translated pass and symmetric stencil operations. Test custom depth comparisons, separate front and back states and custom blend factors separately. Device instancing cost can differ from a desktop draw.

### Map a texture filter

For a spatial filter, the exporter can measure one to eight passes. Use positive color weights. The exporter tests the response of the RGB channels, a separate tint or gain and the alpha policy against GPU renders. Use at most 25 positive taps within 12 texels of the center at unit distance. Fractional offsets can expand the work to several samples per tap. The limit is 48 samples per pass after expansion.

Sample the camera color through `_BlitTexture`, or use `_MainTex` with `_MainTex_TexelSize` on a mesh blit. Use at most one scalar for distance in texels and one color or vector for tint. Avoid time, depth, shader variants and extra texture inputs. The exporter checks the result against test images at several spacings. Read **PS193** to confirm which property it recognized and how many samples each pass needs. Check bright edges on a dark background and the alpha channel.

For a pause menu, record the passes on the camera that owns the effect. Alternate between distinct source and destination textures. Give each pass its own material property block for the offset, so a later edit cannot change the earlier sample positions. [Warriors](Animation.md#test-an-optimized-character) uses a Kawase blur with this setup. Check the title text separately from the softened scene behind it.

### Map a color shader

Use a single pass that reads `_BlitTexture`. Keep all four output channels between 0 and 1. The exporter renders test patterns in Unity and verifies the result against independent colors, dimensions and borders. The Lens evaluates the fitted coefficients on the GPU during the camera’s final draw. It does not ship the HLSL source.

| Operation | Supported form |
| --- | --- |
| Color mix | Add a constant and weighted red, green, blue and alpha values. Combine several of these passes. |
| Color curve | Add products of two channels, including a channel squared. Use one curve per camera chain. |
| Neighbor filter | Sample a fixed 3 × 3 area with `_BlitTexture_TexelSize.xy` and clamp at the edges. Weights can differ by channel and must preserve a flat color. Run this first, before the mix and curve. Keep the texture dimensions unchanged. |
| Animated material | Change the one Range named in PS193. The exporter checks both ends and intermediate settings. Rebuild after changing other properties. |

A finite test can miss differences. Try the brightest and darkest parts of your game and compare the output with the feature disabled. Depth, time-dependent shaders, extra textures, arbitrary curves and HDR output need a separate implementation. For changes in sample spacing, check the [texture filter limits](#map-a-texture-filter).

## Check contact shading

If the current quality level uses URP screen-space ambient occlusion, the exporter reports **PS329**. The Lens approximates contact shadows from depth on game panels and explicit render textures. Check a corner beside an object and a flat, unobstructed surface. The [Simulator measurement](../Validation/simulator/obscurance.json) exercises both perspective and orthographic views. It checks contact contrast only.

The spatial viewer, stacked cameras and transparent objects can differ from URP. Compare the active [quality profiles](../Validation/rendering-profiles.json). The Arcade PC profile emits PS329. The Mobile profile omits this feature. Strict builds reject warnings, so choose the profile for your target and review the result in Preview.

## Limits and diagnostics

- Use single-sample 2D textures. Keep a dedicated depth attachment for each color target. Use an equal-size full-image copy for `AddCopyPass` and [a blit](#crop-or-mirror-a-camera-view) for resampling. Budget for the [target limits](Cameras.md#budget-a-render-target), including extra views for persistent copies. Keep each camera within 64 queued passes, 128 graph operations and 64 graph texture handles including camera resources.
- Treat custom pass ordering as an approximation around the Lens draw. Graph callbacks run in recorded order. Pass culling, native render-pass merging, independent attachment loads, arbitrary depth or stencil access, deferred rendering and parallel compute queues need adaptation.
- [PS191](https://polyspecs.dev/diagnostics/#PS191) indicates a renderer or callback mismatch. [PS192](https://polyspecs.dev/diagnostics/#PS192) identifies a feature script that cannot be translated. [PS193](https://polyspecs.dev/diagnostics/#PS193) describes the captured material. [PS194](https://polyspecs.dev/diagnostics/#PS194) blocks an incompatible color transform.
- Large or adaptive blurs, temporal effects, time-dependent shaders, arbitrary HLSL and HDR output need a separate implementation. For a simple background and foreground, try [PolyImagePass](Cameras.md#map-one-image-pass).

See the [validation procedure](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#urp-renderer-features) and [supported features](Compatibility.md#rendering-and-cameras).
