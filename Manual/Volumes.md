# Volumes and color grading

Make a room cooler when a player steps inside it. Put a local [URP Volume](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/Volumes.html) on the room and use the player's transform as the camera's volume trigger. The camera can stay still while the game changes color.

## Build a color zone

1. Start with an orthographic game screen or [camera texture](Cameras.md#add-a-live-monitor) in a URP project. Select the camera and enable **Post Processing**. Include the room's layer in its **Volume Mask**. Set **Volume Trigger** to a player Transform. If empty, it follows the camera.
2. Add a **Global Volume** for the normal look. Assign a profile and give the volume a low priority, such as −5. Set Bloom to zero if you want to compare colors without a halo.
3. On an empty object at the origin, add a **Box Collider** two units wide, centered on that object. Enable **Is Trigger** so the box does not block movement. Add a **Volume**, choose **Local**, set **Blend Distance** to 2 and **Weight** to 1. Leave priority at 0.
4. Create a profile. Choose **Add Override / Post-processing / Color Adjustments**. Enable **Post Exposure** and set it to −0.55. Add **White Balance** and enable **Temperature** at 12. Each override needs its own checkbox.
5. Move the trigger from x = 4 to 2 to 0 with y and z at zero. In Play Mode, check the blended exposure at each stop. With the other exposure overrides off, expect 0, −0.4125 and −0.55. At x = 2 the nearest point on the box is one unit away. The squared distance falloff gives the volume 75% influence.
6. Choose **Standalone game**, run **Analyze** and export. Repeat the movement in Lens Studio Simulator. Check the screen and any monitor textures. These effects process rendered game images. They do not change the world seen through the glasses.

## Inspect the recorded colors

Compare the [24-color chart](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Editor/ColorRoomTrials.cs) from Unity with the same camera in Lens Studio. Each tile shows one measured point. The interactive [color comparison](https://polyspecs.dev/volumes/#inspect-the-recorded-colors) lets you change the grading mode, step and sample position.

Try **Lower red midtones**, then **Raise red midtones**. A script moves the same key in a color curve. Switch to **Unity / Simulator** to compare the two outputs. **Error ×40** amplifies the absolute error in each channel. Black means all three channels match at that point. The peak button selects the point with the largest channel difference anywhere in the current step.

| Unity settings | Points per step | Steps | Largest channel error |
| --- | ---: | ---: | ---: |
| [Gamma, LDR grading](../Validation/simulator/colorgamma.json) | 72 | 17 | 5 / 255 |
| [Linear, LDR grading](../Validation/simulator/colorlinear.json) | 72 | 17 | 5 / 255 |
| [Linear, HDR grading](../Validation/simulator/colorhdr.json) | 72 | 17 | 3 / 255 |
| [Optical effects](../Validation/simulator/lensoptics.json) | 96 | 10 | 2 / 255 |

The grading runs use the same 96 × 64 target, three sample points per tile and a 32-step lookup table. The output is 8-bit RGB even in the HDR grading run. This checks the grading math on a standard-range chart. It leaves highlights above white, other output formats, device optics and sustained frame times unmeasured.

## Change a profile in C#

Use [Volume.profile](https://docs.unity3d.com/Packages/com.unity.render-pipelines.core@17.7/api/UnityEngine.Rendering.Volume.html) when a change belongs to one room. Accessing this property can create a local copy of the shared profile. Use `sharedProfile` for changes that should reach every volume still using the same asset. In the Editor those edits can persist after Play Mode.

```csharp
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public class RoomLight : MonoBehaviour
{
    public Volume room;

    public void Dim(bool dimmed)
    {
        var profile = room.profile;
        if (!profile.TryGet<ColorAdjustments>(out var grade))
            grade = profile.Add<ColorAdjustments>();

        if (dimmed)
            grade.postExposure.Override(-0.55f);
        else
            grade.postExposure.overrideState = false;
    }
}
```

Call `Dim(true)` on entry and `Dim(false)` on exit. Disabling the override restores the influence of lower-priority volumes. Setting the exposure to zero would still contribute an override.

Check [camera data](https://docs.unity3d.com/Packages/com.unity.render-pipelines.universal@17.7/api/UnityEngine.Rendering.Universal.UniversalAdditionalCameraData.html) for the mask, trigger and update mode. In **Via Scripting** mode, call `camera.UpdateVolumeStack()` after a trigger or profile change. Inspect the effective values on the camera's stack. The [volume test](../Validation/simulator/viewstudio.json) checks profile ownership, priority, layer selection, local falloff and manual updates.

## Use a Built-in camera

For an existing Built-in Render Pipeline game, keep **Post Processing** installed. The test project uses package 3.5.4. The Lens reads the saved `PostProcessLayer`, `PostProcessVolume` and `PostProcessProfile` settings directly.

1. On the camera, set **Layer** to include your volume objects. Set **Trigger** to the transform that should drive the effect.
2. Create a global volume with a vignette. Add a higher-priority local volume on the same layer with a trigger collider. Override its vignette color and choose a blend distance.
3. Enter the local volume, disable it, then leave it and turn it back on. Compare the edges and center of the camera image in Unity and Simulator. The [Afterglow scene](../Validation/Runtime/Clients/AfterglowTrial.cs) exercises six such states.

The Lens color pass handles saved settings for bloom, color grading, vignette, grain, chromatic aberration and lens distortion. Test the image under motion. Bloom uses a single neighborhood filter, grain uses a different noise pattern, and Unity’s final dithering can change byte values in a flat color. Custom image effects, scripting changes to individual profile parameters, masked vignettes, external HDR lookup tables and custom tonemapping are outside this path. Check [PS447](https://polyspecs.dev/diagnostics/#PS447) and [PS448](https://polyspecs.dev/diagnostics/#PS448) before shipping.

## Inspect an HDRP profile

Keep the original render pipeline installed when testing an HDRP project. Check the **Volume** components in each scene. The exporter keeps the included profiles and their built-in HDRP parameters, including non-public fields. A script can copy a profile, query its components and blend supported values. Check [PS443](https://polyspecs.dev/diagnostics/#PS443) for parameter values that need individual review.

The [HDRP profile test](../Validation/simulator/highvolume.json) compares 30 observations in Unity and the Simulator. It reads Bloom and Visual Environment, edits a local profile, blends float, Boolean and integer parameters, and confirms that the shared profile stays unchanged.

[PS447](https://polyspecs.dev/diagnostics/#PS447) identifies a missing rendering effect. The Lens does not run HDRP lighting, sky rendering, quality settings or post-processing passes. Compare the image separately with the [original text scenes](Packages.md#compare-the-scenes). Custom components, nested parameter containers and pipeline-specific interpolation require separate checks.

## Choose effects

- **Color and tone** · The [grading script](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/ColorRoomTrial.cs) combines exposure, contrast, hue, saturation, temperature, tint, channel mixing, lift, gamma, gain, split toning, shadows, midtones, highlights and vignette. Try the same camera with Neutral and ACES tonemapping.
- **Curves and lookup textures** · The bridge exports authored curves and handles runtime key changes. For a [Color Lookup](https://docs.unity3d.com/6000.7/Documentation/Manual/urp/post-processing-color-lookup.html), match the active URP asset's lookup size. A size of 32 uses a 1024 × 32 strip. Keep the full resolution in the build and check the texture budget. Try a contribution of 0, 0.65 and 1.
- **Optics** · The [optics script](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/LensOpticsTrial.cs) combines Panini projection, lens distortion and chromatic aberration. Verify the edges at the target field of view. Test pointer alignment separately if a distortion moves an interactive element.
- **Bloom and film grain** · [PS448](https://polyspecs.dev/diagnostics/#PS448) identifies approximations. Bloom samples one neighborhood and grain uses animated noise. Compare the look in motion. Lens dirt, streaks and a particular noise texture can differ.
- **Depth and time** · Depth of field, motion blur and screen-space lens flares can contribute settings to the stack without producing an image effect. Check [PS447](https://polyspecs.dev/diagnostics/#PS447). Temporal history, URP antialiasing and dithering need separate review. Custom volume components require explicit rendering and blending support.

For a custom full-screen effect, see [URP renderer features](RendererFeatures.md). For the world-space size of your experience, use [PolyVolume](https://polyspecs.dev/api/polyvolume/). It controls scene placement independently of URP color volumes.
