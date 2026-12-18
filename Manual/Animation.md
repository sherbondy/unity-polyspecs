# Animation and blend trees

Drive a character with two Animator parameters, place a callback at the instant its foot touches the ground, and verify the result with the same inputs in Unity and the Simulator.

## Choose a blend tree

Select **Fast** in the chart and switch between the three modes. Simple directional has one rightward clip. Freeform directional can mix a walk and a run in that direction. Cartesian compares the two coordinates directly.

Drag the white dot or use the X and Y sliders. The chart uses the same weight calculation as a standalone Lens. **Unity + Simulator match** appears only where the displayed weights agree with both recordings. If you’re reading on GitHub, open **Animation and blend trees** in the [offline manual](Releases.md#read-the-manual-offline) to use the chart.

1. Select your Animator Controller in Unity. In the Animator window, add two Float parameters named `X` and `Y`.
2. Create a state from a new Blend Tree. Double-click it, select the tree and choose [2D Freeform Directional](https://docs.unity3d.com/6000.7/Documentation/Manual/BlendTree-2DBlending.html). Assign **X** and **Y**.
3. Add an idle motion at (0, 0), a walk at (1, 0) and a run at (2, 0). Add the other directions your character can face. To reproduce the chart, place Forward at (0, 1), Left at (−1, 0), Back at (0, −1) and Forward left at (−0.25, 1.5).
4. Drive the parameters with movement in the character’s local space. At (1.5, 0) the walk and run each contribute 50%. Keep the speed in your input. Normalizing the vector first would make the run unreachable.

```csharp
using UnityEngine;

public class MotionDriver : MonoBehaviour
{
    public Animator player;

    public void Move(Vector3 worldVelocity)
    {
        Vector3 local = player.transform.InverseTransformDirection(worldVelocity);
        player.SetFloat("X", local.x);
        player.SetFloat("Y", local.z);
    }
}
```

Use **Simple 1D** for a single speed axis. Use **Direct** to supply a separate float per clip. With **Normalize Blend Values** on, a sum above one is scaled back to one. A sum below one still leaves room for the default pose. For example, two position clips with weights of 0.25 each leave half their influence to the rest position.

## Trigger a footstep

Add this script to the GameObject with the Animator. Assign an AudioSource and a short footstep clip. In the Animation window, select the walk clip, move the playhead to contact and add an event named **Step**. Set its **Float** to 0.8.

```csharp
using UnityEngine;

public class Footstep : MonoBehaviour
{
    public AudioSource speaker;
    public AudioClip sound;

    void Step(AnimationEvent cue)
    {
        float gain = cue.floatParameter;
        if (cue.isFiredByAnimator)
            gain *= cue.animatorClipInfo.weight;

        if (gain > 0.05f)
            speaker.PlayOneShot(sound, gain);
    }
}
```

Both walk and run may send an event during a blend. The gain follows each contributing clip. If your game needs one gameplay action per footfall, choose a single owner for that action. Disabling an individual script on an active GameObject does not prevent it from receiving the message.

Use one unambiguous method per name. Receivers can take no argument, or one `int`, enum, `float`, `string`, exported `UnityEngine.Object` reference or [AnimationEvent](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AnimationEvent.html). Read `animationState` for a legacy event and `animatorStateInfo` or `animatorClipInfo` for an Animator event. Check the corresponding firing flag first.

`clip.events` returns copies. Assign the edited array back or use `AddEvent`. Clip edits affect every player sharing that clip. Instantiate a copy if only one character should hear the new cue. Literal method names help the exporter keep the right callbacks. Building names at runtime may keep additional methods and increase the package size.

## Reuse a character

- Set `animator.enabled = false` to pause its clock.
- When returning the character to a pool, set `keepAnimatorStateOnDisable` before hiding the GameObject or its parent. Enable it to retain controller parameters and playback time.
- Set `writeDefaultValuesOnDisable` to restore the bound pose on hide. Without it, the visible pose at that moment can become the next baseline. Use `WriteDefaultValues()` to reset the pose explicitly.

For characters with an Avatar, check [retargeting and root motion](Humanoid.md). For scripted transitions, see [Playables and Timeline](Playables.md).

## Build a clip at runtime

For a procedurally timed prop, add the legacy **Animation** component to its root. Give the moving child the name **Arm**. This script creates two [runtime curves](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/AnimationClip.SetCurve.html) and queues the return trip.

```csharp
using UnityEngine;

public class Lever : MonoBehaviour
{
    public Animation motion;

    void Start()
    {
        motion.AddClip(Travel("Raise", 0, 0.2f), "Raise");
        motion.AddClip(Travel("Lower", 0.2f, 0), "Lower");
        motion.Play("Raise");
        motion.PlayQueued("Lower");
    }

    AnimationClip Travel(string label, float from, float to)
    {
        var clip = new AnimationClip { name = label, legacy = true };
        var curve = AnimationCurve.Linear(0, from, 0.4f, to);
        clip.SetCurve("Arm", typeof(Transform), "localPosition.y", curve);
        return clip;
    }
}
```

Transform position curves take ownership of the vector. Keep the child’s X and Z at zero or author those axes too. A repeating clip can keep a queued clip waiting indefinitely. To interrupt immediately, call `Play` or select `QueueMode.PlayNow`. A queued state has its own time, weight and speed. Retrieve and adjust the state that the queue call returns.

## Verify the export

Review **PS137** for overlapping motions and **PS138** for missing or ambiguous receivers. Reproduce a blend at the same X and Y in Unity and on the Lens. Inspect `GetCurrentAnimatorClipInfo(0)` for each clip’s contribution and compare the resulting pose.

| Check | What it measures |
| --- | --- |
| [Cue Sheet](../Validation/simulator/cue-sheet.json) | A signed export and its Lens Studio project. The Simulator reports 1,294 values including 60 callbacks, curve samples, clip weights and pool state. |
| [BlendSpaceChecks](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.bridge/Tests/Editor/BlendSpaceChecks.cs) | The host runtime compares 139,333 weights and 43,145 positions from 107 Unity blend trees. |
| [AnimationClockChecks](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Assets/BridgeChecks/PlayMode/AnimationClockChecks.cs) | The host runtime compares 654 playback snapshots covering crossfades, reverse playback, pauses, queue order and looping. |

The host comparisons use an absolute tolerance of 0.00001. In a wider development sweep, eight of 215,282 positions exceeded that tolerance. The largest difference was about 0.000102. Keep adjacent motions far enough apart to distinguish them, especially in directional trees with inputs well outside the authored range. Very large freeform trees above 128 motions evaluate all pairs. Check frame time on the target scene.

The tests cover selected Transform curves and exported component bindings. Arbitrary properties, custom animation jobs and every Humanoid transition still need project-specific verification. Device timing requires a separate test on the glasses.
