# Humanoid animation

Use one walk cycle on characters with different proportions. Unity fits the motion to each Avatar during export. The Lens plays the fitted poses and moves each character through the scene.

## Race the walkers

Release **Mint** first. When the gold needle reaches the white band, release **Amber**. The shorter walker needs a head start. Finish within 200 ms to win.

**Watch test run** replays the hand inputs used in Lens Studio, including a canceled press. Pause during a stride and step forward one frame at a time. Watch which foot stays planted as the other leg swings.

The browser runs the [exported scene and scripts](https://github.com/sherbondy/unity-polyspecs/tree/main/Examples/stride-sync) at a fixed 60 Hz. It draws the skinned Unity meshes in a side view with browser controls. Use the [sample in Lens Studio](https://polyspecs.dev/samples/stride-sync/) for the original scenery, text, XRI buttons and camera.

## Open the Unity scene

1. In [PolySpecs Arcade](Arcade.md), open **Assets / PolySpecs Arcade / Stride Sync / Stride Sync.unity**. To build a copy in an existing project, install all three [packages](Install.md) and choose **Tools / PolySpecs / Samples / Stride Sync**.
2. Select **Mint walker** and **Amber walker**. Both Animators point to **Walkers** and play **Stride**. Compare their **Avatar** fields. Each character has a separate skeleton, bone names and body proportions.
3. Enter Play Mode. Use **A**, **D** and **R** for Mint, Amber and Reset. In the [Hands Simulator](Hands.md) try releasing a pinch on Mint, then lift a fingertip off Amber. Cancel a pinch by disabling tracking before release. The walker should stay on the line.
4. Exit Play Mode, [build a standalone Lens](Build.md) and repeat the race. Check the soles against the lane marks. Both characters should cross the stripe without sliding or snapping back when the clip loops.

## Bring your own character

Start with one Animator and a walk or run clip that has forward travel.

1. In Unity’s model importer, choose **Rig / Animation Type / Humanoid**. Configure a valid Avatar for the character. For an optimized import, check the [skeleton and attachments](Animation.md#test-an-optimized-character) in a running build. See [Unity’s retargeting guide](https://docs.unity3d.com/6000.7/Documentation/Manual/Retargeting.html).
2. Assign that Avatar and a controller to the Animator. Add the clip as a state. For a continuous walk, enable **Loop Time**. To let the clip move the character forward, leave **Bake Into Pose** off for **Root Transform Position (XZ)**. Verify the loop and heading in Unity’s [root motion settings](https://docs.unity3d.com/6000.7/Documentation/Manual/RootMotion.html).
3. Enable **Apply Root Motion**. First check a straight path in Unity. If the character stays in place, inspect the source clip and any `OnAnimatorMove` handler on the same GameObject.
4. Place a second character beside the first. Assign the same controller and the second character’s own Avatar. Compare the soles at contact and the distance traveled after two cycles.
5. Run **Analyze**. Resolve **PS134** before testing. Build and compare the same two cycles in Lens Studio. Check the [package budget](Build.md) after adding another rig, clip or mirror variant.

## Choose who moves the character

**Amber** uses the Animator’s built-in displacement. **Mint** implements [OnAnimatorMove](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MonoBehaviour.OnAnimatorMove.html). Use this hook when gameplay needs to steer, constrain or measure the step. Attach the component beside the Animator, assign **Motor** and let just one component write the root.

```csharp
using UnityEngine;

public sealed class WalkStep : MonoBehaviour
{
    public Animator motor;

    void OnAnimatorMove()
    {
        transform.position += motor.deltaPosition;
        transform.rotation *= motor.deltaRotation;
    }
}
```

[`deltaPosition`](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Animator-deltaPosition.html) is the displacement for this animation update in world space. Apply it once. Multiplying it by `Time.deltaTime` a second time makes the character move too slowly. To keep Unity’s built-in handling inside the callback, call `motor.ApplyBuiltinRootMotion()` instead of those two assignments.

Use [Animator.GetBoneTransform](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Animator.GetBoneTransform.html) to attach an object to a hand or read a foot after animation. Check `isHuman` first and handle a missing optional bone. See [Animator bindings](https://polyspecs.dev/bindings/unityengine/#type-animator) and [StrideDriver](https://polyspecs.dev/api/stridedriver/).

## What the Lens plays

The exporter creates a temporary copy of the skeleton and asks Unity to evaluate each required Avatar, clip and state variant. It samples up to 60 times per second with a cap of 7,200 intervals per clip, keeps constant tracks compact and reduces redundant keys. The exported rig carries its own scale, joint map, body pose and root movement. A loop advances from the previous endpoint.

| Feature | Scope |
| --- | --- |
| Humanoid controller | Referenced, valid Avatars with accessible bone hierarchies. Rebuild after changing a rig or adding a clip. |
| Mirroring and Foot IK | Unity evaluates the requested variants during export. A baked foot plant cannot adjust to new terrain. |
| Blends and masks | Test the actual layer weights, masked body parts and root channel. [Playables](Playables.md) and Timeline have separate limits. |
| Runtime changes | Use an exported Avatar for runtime muscle poses, IK targets and gaze. Rebuild after changing the mapping or hierarchy. Test custom state machine behaviors separately. |
| Generic animation | Use transform tracks or [export root motion](Rendering.md#move-a-generic-rig). A Generic clip keeps its authored skeleton. |

## Move a character at runtime

Set position, rotation, weight and hint targets from [OnAnimatorIK](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/MonoBehaviour.OnAnimatorIK.html). Use an Animator and a Humanoid Avatar with accessible bones. Inspect elbows and knees when a target is near full extension. **PS328** marks the geometric solver. Head and eye direction, roll and joint limits can differ from Unity.

For [HumanPoseHandler](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/HumanPoseHandler.html), include the matching Animator in a scene or reachable prefab. The exporter samples that Avatar to map muscle channels to rotations. Check missing joints and twist bones with your own calibration. **PS331** marks this conversion.

### Check the whole pose

Set a target for one hand, move it across the body, then compare the elbow and spine as well as the wrist. With a partial IK weight, the pose going into the solver matters. For a muscle-driven character, apply the pose and read it back separately. Keep the original channel values when you need an exact round trip.

The following comparisons use Unity 6.7 Play Mode and standalone Lenses. Each cell links to the recorded measurements for that rig. A pose must agree within 1 mm and 0.25°. Muscle channel values must agree within 0.001.

| Measurement | Dummy | Pilot | Teddy | Total |
| --- | ---: | ---: | ---: | ---: |
| Reach targets | [40 / 40](../Validation/simulator/pkgavatardummy.json) | [40 / 40](../Validation/simulator/pkgavatarpilot.json) | [40 / 40](../Validation/simulator/pkgavatarteddy.json) | 120 / 120 |
| IK bone poses | [416 / 416](../Validation/simulator/pkgavatardummy.json) | [320 / 416](../Validation/simulator/pkgavatarpilot.json) | [371 / 416](../Validation/simulator/pkgavatarteddy.json) | 1,107 / 1,248 |
| Applied poses | [600 / 600](../Validation/simulator/pkgmuscledummy.json) | [648 / 648](../Validation/simulator/pkgmusclepilot.json) | [216 / 216](../Validation/simulator/pkgmuscleteddy.json) | 1,464 / 1,464 |
| Channels read back | [1,123 / 1,140](../Validation/simulator/pkgmuscledummy.json) | [1,117 / 1,140](../Validation/simulator/pkgmusclepilot.json) | [1,110 / 1,140](../Validation/simulator/pkgmuscleteddy.json) | 3,350 / 3,420 |
| Tilted idle | [144 / 144](../Validation/simulator/pkgslopedummy.json) | [144 / 144](../Validation/simulator/pkgslopepilot.json) | [144 / 144](../Validation/simulator/pkgslopeteddy.json) | 432 / 432 |
| Tilted stride | [144 / 144](../Validation/simulator/pkgslopedummy.json) | [144 / 144](../Validation/simulator/pkgslopepilot.json) | [144 / 144](../Validation/simulator/pkgslopeteddy.json) | 432 / 432 |

The [reach test](../Validation/Packages/Runtime/AvatarTrial.cs) measures endpoints and whole-body motion separately. The [muscle test](../Validation/Packages/Runtime/MuscleTrial.cs) records bone transforms and channel values. For the [slope test](../Validation/Packages/Runtime/SlopeTrial.cs), the character rotates through a series of inclinations while playing idle and stride clips. Test moving platforms and uneven ground in the game too.

## Check the measurements

The [Unity Play Mode test](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Assets/BridgeChecks/PlayMode/StrideChecks.cs) records two cycles on each Avatar. The [offline comparison](../Validation/stride.json) measures the root, ten joints, motion deltas and velocity at 121 instants per rig, including the starting pose. It also checks four foot contacts per walker and replays the race at six update schedules.

The [signed simulator run](../Validation/simulator/stride-motion.json) and [separate package installation](../Validation/simulator/kit-stride.json) compare root, hip and foot positions against the first Unity cycle as the characters advance. The limit is 1 mm. These tests cover this walk on a level track. Check slopes, contact timing and sustained frame rate on your own device.
