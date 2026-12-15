# Build a spatial scene

Start with a scene small enough to understand at a glance. You’ll place a cube at arm’s length, give it a C# behavior, then add a two-hand grab and test the same scene in Lens Studio.

## Place the stage

Create a Universal 3D scene, keep one camera tagged MainCamera and add **Tools / PolySpecs / Add Scene Volume**. Use **Centimeters Per Unit** equal to 100. Set the camera position to (0, 0, 0), rotation to (0, 0, 0) and near plane to 0.01. Create a cube at (0, 0, 0.55) with local scale (0.08, 0.08, 0.08). Use a URP Unlit material with a bright base color.

In this configuration the eight-centimeter cube starts 55 cm from the initial camera. The stage offset is in viewer-relative meters. Position and scale inside the stage remain Unity units. A 20 cm per unit tabletop game makes the same cube 1.6 cm wide. Check reach and tracking thresholds after changing scale.

Leave **Align Camera** enabled. With **Follow Viewer** off, the stage stays where you placed it as you move your head. **Follow Camera** applies authored camera motion to the content. Keep it off for this first test.

## Give it behavior

Add a MonoBehaviour named **TurnOnPress** to your cube. This script uses one primary press. Test with the Space key in Unity and with a tap in preview.

```csharp
using PolySpecs;
using UnityEngine;

public sealed class TurnOnPress : MonoBehaviour
{
    public float degrees = 30f;

    void Update()
    {
        if (SpecsInput.Down)
            transform.Rotate(Vector3.up, degrees);
    }
}
```

The cube should turn once per press. In standalone mode the exporter follows supported calls from Unity callbacks. Inspector fields become scene data. A runtime type name alone is insufficient to discover a component through arbitrary reflection.

To build an object during play, try [adding a behaviour and cloning its live state](Objects.md). You can compare the source, both copies of a script and their children one frame at a time.

## Make it grabbable

Remove the turning component for this test so only XRI drives the cube. Choose **Tools / PolySpecs / XR / Add hand rig**. Select the cube and choose **Make selection grabbable**. Check that it has one collider and a grab interactable. Keep a single interaction manager.

Open **Hands Simulator** in Play Mode and select Ray. Aim at the cube, hold a pinch, move across the preview and release. Change to Fingertip to test direct interaction. Add the second hand to test rotation and scale.

## Compare the two runtimes

Exit Play Mode, save the scene and use **Build and Preview / Analyze**. Check **Diagnostics** for unsupported components. Build an SPK into a fresh folder. In Lens Studio verify the material, apparent scale, movement and grab release before adding new features.

If a script fails analysis, choose **Geometry only** to inspect the scene without gameplay. For an assembly dependency, inspect the player build and the reported [package calls](Packages.md#inspect-a-build). Use **Play to Lens** while testing any paths that still require the Editor.
