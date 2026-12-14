# URP renderer features

Use a renderer feature to change a game camera’s output. This guide adds a color effect to an orthographic game screen or a [camera texture](Cameras.md#add-a-live-monitor). The effect only sees game pixels. The physical view through the glasses stays unchanged.

## Try Harbor Grade

[Download Harbor Grade](https://polyspecs.dev/downloads/harbor-grade.zip) or inspect the [C# feature](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/HarborGradeFeature.cs) and [shader](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/HarborGrade.shader). The example works in URP 17 with either Render Graph or compatibility mode.

1. Start with a small URP scene. Try [Field Notes](Cameras.md#play-field-notes) in a copy of [PolySpecs Arcade](Arcade.md). Extract the ZIP and copy both source files into a folder under **Assets**.
2. Create a material. In its Shader menu choose **PolySpecs Checks / HarborGrade**. Set **Strength** to 0.62 and **Response** to 0.
3. Select the Universal Renderer Data asset used by your game camera. In its Inspector choose **Add Renderer Feature / Harbor Grade Feature**. Assign the material. See [Unity’s setup guide](https://docs.unity3d.com/6000.2/Documentation/Manual/urp/urp-renderer-feature.html).
4. Enter Play Mode. Toggle the feature. Red areas should turn purple and blue areas should turn teal. If the same renderer draws a monitor and the main panel, the monitor can receive the effect twice.
5. Exit Play Mode. In **Tools / PolySpecs / Build and Preview** choose **Standalone game** and **Analyze**. Look for `HarborGradeFeature (script)` under **URP renderer features**. Check that PS193 names `_Strength`.
6. Build the SPK and open the project in Lens Studio. Compare the same view in Simulator. Check both bright and dark areas, especially if you use transparency.

In the [Field Notes run](https://polyspecs.dev/reports/harbor.json), the game screen and viewfinder both used Harbor Grade. The check followed the animated strength for 60 frames, took three different pictures using ray and poke input, then reset the album.

Renderer settings apply to every camera that uses that renderer. To isolate an experiment, duplicate the renderer data, add it to the active URP asset’s renderer list and select that renderer on the test camera.

## Compare the colors

The [recorded comparison](https://polyspecs.dev/renderer-features/#compare-the-colors) uses 24 opaque swatches in a 96 × 64 game texture. Select a swatch to see the RGB values read from Unity and Lens Studio. A difference of 1 means one step on a scale of 0 to 255.

The test samples the centers of the tiles at frames 14, 48 and 84. It checks channel values independently of silhouette coverage. Try [one pass](https://polyspecs.dev/reports/urp-palettegrade.json), [two passes](https://polyspecs.dev/reports/urp-palettedouble.json) and [changing strength](https://polyspecs.dev/reports/urp-palettedial.json). The reports include the signed package hash and the measured RGB arrays. These measurements describe the Simulator.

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

## Adapt a custom pass

PolySpecs inspects each camera’s active renderer during standalone export. [BuildReport.rendererFeatures](https://polyspecs.dev/api/buildreport/#rendererFeatures) lists the feature scripts, disabled entries and omitted pipeline effects. Check the camera’s renderer override and active quality level if a feature is missing.

| Unity code | How to use it |
| --- | --- |
| [ScriptableRendererFeature](https://polyspecs.dev/bindings/unityengine-rendering-universal/#type-rendering-universal-scriptablerendererfeature) | Build the pass in `Create`. Filter cameras in `AddRenderPasses` and enqueue in the required order. Passes with the same event retain enqueue order. |
| [Render Graph](https://polyspecs.dev/bindings/unityengine-rendering-rendergraphmodule/) | Use `RecordRenderGraph`, read the active color and [create an output texture](https://docs.unity3d.com/6000.2/Documentation/Manual/urp/render-graph-create-a-texture.html). Add a [blit](https://docs.unity3d.com/6000.2/Documentation/Manual/urp/render-graph-blit.html) and assign the result to `UniversalResourceData.cameraColor`. A graph handle expires with the camera invocation. |
| [Compatibility mode](https://docs.unity3d.com/6000.2/Documentation/Manual/urp/compatibility-mode.html) | Configure a fixed-size [RTHandle](https://polyspecs.dev/bindings/unityengine-rendering/#type-rendering-rthandle), execute a pooled command buffer and release owned resources in `Dispose`. Check the mode under **Project Settings / Graphics / URP / Render Graph**. |
| [Frame data](https://polyspecs.dev/bindings/unityengine-rendering/#type-rendering-contextcontainer) | Share an authored `ContextItem` between passes for one camera. Clear references in `Reset`. Store persistent outputs in a separate render texture. |

### Select objects by layer

Use `Camera.TryGetCullingParameters` to obtain a copy of the [culling parameters](https://polyspecs.dev/bindings/unityengine-rendering/#type-rendering-scriptablecullingparameters). Set the layer mask, distances or frustum planes before calling `Cull`. Feed the result, filtering settings and drawing settings into a renderer list. Use that list during the same camera invocation.

The [layer check](https://polyspecs.dev/reports/urp-filter.json) clears the camera to green and draws the yellow cube on layer 22. The red cube on layer 21 stays hidden. A [second check](https://polyspecs.dev/reports/urp-targetsweep.json) changes the mask twice and compares the camera with a persistent copy.

### Map a color shader

Use one pass that samples the current pixel of `_BlitTexture`. Each output channel can be a weighted sum of the four input channels plus a constant. Keep the full output in the 0 to 1 range. The exporter tests 512 RGBA inputs across two target shapes on Unity’s graphics device. The Lens combines supported color transforms in a single resolve.

A finite probe can miss differences. Check the real scene, especially gradients, edge filtering, alpha and multiple passes. Changing **Response** in Harbor Grade adds a nonlinear curve. Return it to 0 to use the portable version.

## Limits and diagnostics

- Use one single-sample 2D color attachment, mip zero and a full-image copy. Budget for the [target limits](Cameras.md#budget-a-render-target), including extra views for persistent copies. Keep each camera within 64 queued passes, 128 graph operations and 64 graph texture handles including camera resources.
- Treat custom pass ordering as an approximation around the Lens draw. Graph callbacks run in recorded order. Pass culling, native render-pass merging, independent attachment loads, arbitrary depth or stencil access, deferred rendering, compute and built-in SSAO need adaptation.
- [PS191](https://polyspecs.dev/diagnostics/#PS191) indicates a renderer or callback mismatch. [PS192](https://polyspecs.dev/diagnostics/#PS192) identifies a feature script that cannot be translated. [PS193](https://polyspecs.dev/diagnostics/#PS193) describes the captured material. [PS194](https://polyspecs.dev/diagnostics/#PS194) blocks an incompatible color transform.
- Blur, temporal effects, time-dependent shaders, arbitrary HLSL and HDR output need a separate implementation. For a simple background and foreground, try [PolyImagePass](Cameras.md#map-one-image-pass).

See the [validation procedure](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#urp-renderer-features) and [supported features](Compatibility.md#rendering-and-cameras).
