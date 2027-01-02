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

## Animate a hitbox

A crouch can change the visible sprite and the shape used by physics in the same clip. Put the **Animator**, **Sprite Renderer** and **Capsule Collider 2D** on the character. In **Window / Animation / Animation**, key the sprite, the capsule’s **Size Y** and **Offset Y**. To keep the bottom of a vertical capsule still, lower the offset by half the height you remove. Leave **Size X** unkeyed to preserve the width.

| Shape | Examples of properties you can key |
| --- | --- |
| 2D box and capsule | Offset and size, one axis at a time |
| 2D circle | Offset and radius |
| 3D box | Center and size |
| 3D sphere and capsule | Center and radius, plus height on a capsule |

Key the collider on its actual child path. Use a single component of each animated type there. The bridge applies continuous curves through the corresponding Unity property. Enable and trigger flags use discrete values. If a script also writes a property in the same frame, check the last writer in the exported scene.

[Wicket](../Validation/simulator/wicket.json) checks the selected sprite, 2D shapes and a child’s 3D colliders across clip boundaries. The [2D platformer](Projects.md#run-the-2d-platformer) records an enemy’s capsule while the player jumps and collects tokens. For a missed hit, compare the collider size and offset with the sprite on the same update, then inspect the [physics step](Physics.md).

## Interrupt a transition

Suppose a character is blending from idle into a run when a hit arrives. Select the idle-to-run transition in the Animator. Set [Interruption Source](https://docs.unity3d.com/6000.0/Documentation/Manual/class-Transition.html) to **Current State Then Next State** if the hit transition from idle should take priority over one from run. Check **Ordered Interruption** and the order of the arrows leaving each state.

Send the hit during the blend. Log `IsInTransition(0)`, the current and next state hashes, and `GetAnimatorTransitionInfo(0).normalizedTime`. Compare the pose immediately before and after the hit. The incoming blend should start from the evaluated pose. If a trigger survives, check whether its transition was eligible and won the interruption.

- [Counterplay](../Validation/simulator/counterplay.json) compares transition order, trigger consumption and poses across several interruption policies.
- [Tempo](../Validation/simulator/tempo.json) varies controller speed, state speed and the speed parameter independently. Compare the state’s `speedMultiplier` as well as its normalized time.
- [Loadout](../Validation/simulator/loadout.json) switches animation overrides at runtime. Check the [authored clips and controller changes](../Validation/Runtime/Clients/LoadoutTrial.cs) when reusing one controller for several characters.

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

## Sample a pose and bind properties

For a non-legacy clip, put an **Animator** on the exact GameObject passed to `AnimationClip.SampleAnimation`. A child Animator cannot supply the binding root. Scrub a known time in a standalone Unity player and compare the affected properties after sampling. A successful Editor preview can miss this setup issue.

Use `GenericBindingUtility` to read or change exported animation channels in batches. [Easel](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Easel/Runtime/EaselTrial.cs) binds a Light and script fields, changes an object reference and toggles a child.

1. Choose a root and call `GetAnimatableBindings` on the target, or `CreateGenericBinding` for a known field. Use the same root for `BindProperties`. Keep the target components and referenced assets in the export.
2. Keep the three returned arrays separate for continuous values, discrete values and object references. Check for `BoundProperty.Null` before using a channel. Read a baseline with `GetValues`. Write the changed values with `SetValues`, using the indexed overload when needed.
3. In a `finally` block, call `UnbindProperties` on each array before disposing it. Rebind after replacing the target.

In the Unity 6.7 player check, `GetCurveBindings` returns the serialized descriptors for legacy clips. A non-legacy clip can still sample a pose with an empty descriptor list. Check the property you need in the exported scene. Arbitrary native component fields and custom property drawers are outside this check.

## Add an animation job

Use a job when a character needs a procedural adjustment after a clip has supplied the pose. For example, apply a recoil offset to an animated weapon mount. Keep the pose in the animation stream until the graph writes it back.

1. Start with a Generic rig and a looping clip. Include a local position curve for a child called **Mount**. Keep the Transform exposed on an optimized rig.
2. Save this component as `Recoil.cs`. Add it to the Animator object, assign the clip and drag **Mount** into the field. Use the graph as the Animator’s only source for this test.
3. Call `Kick` from a button, a pinch or your fire action. Watch the mount move back along its parent’s Z axis, then return to the animated pose. Disable and enable the object to check graph cleanup.

```csharp
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

[RequireComponent(typeof(Animator))]
public sealed class Recoil : MonoBehaviour
{
    public AnimationClip clip;
    public Transform mount;
    PlayableGraph graph;
    AnimationScriptPlayable effect;

    struct Offset : IAnimationJob
    {
        public TransformStreamHandle handle;
        public float distance;

        public void ProcessRootMotion(AnimationStream stream) { }

        public void ProcessAnimation(AnimationStream stream)
        {
            var p = handle.GetLocalPosition(stream);
            p.z -= distance;
            handle.SetLocalPosition(stream, p);
        }
    }

    void OnEnable()
    {
        var animator = GetComponent<Animator>();
        if (!clip || !mount || !mount.IsChildOf(transform)) return;
        var job = new Offset { handle = animator.BindStreamTransform(mount) };
        graph = PlayableGraph.Create("Recoil");
        var source = AnimationClipPlayable.Create(graph, clip);
        effect = AnimationScriptPlayable.Create(graph, job, 1);
        graph.Connect(source, 0, effect, 0);
        effect.SetInputWeight(0, 1f);
        var output = AnimationPlayableOutput.Create(graph, "Pose", animator);
        output.SetSourcePlayable(effect);
        graph.Play();
    }

    public void Kick()
    {
        if (!graph.IsValid()) return;
        var job = effect.GetJobData<Offset>();
        job.distance = 0.06f;
        effect.SetJobData(job);
    }

    void Update()
    {
        if (!graph.IsValid()) return;
        var job = effect.GetJobData<Offset>();
        job.distance = Mathf.MoveTowards(job.distance, 0f, Time.deltaTime * 0.3f);
        effect.SetJobData(job);
    }

    void OnDisable()
    {
        if (graph.IsValid()) graph.Destroy();
    }
}
```

[AnimationScriptPlayable](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Animations.AnimationScriptPlayable.html) stores a copy of the job. Write it back after changing a field. Create a concrete [IAnimationJob](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Animations.IAnimationJob.html) struct in a player assembly. For a separate source package, [include its assembly](Packages.md#choose-additional-source-packages). The compiler keeps both callbacks, including explicit interface implementations. Execution in a Lens is sequential.

Keep scene handles for external targets and stream handles for the animated hierarchy. Input streams are read-only. Read them during the callback and write to the output stream. Never cache an AnimationStream between frames. Before calling `AsHuman()`, check `stream.isHumanStream` and verify the [Avatar](Humanoid.md).

### Check the supplied pose

The [Unity Animation C# Jobs examples](https://github.com/Unity-Technologies/animation-jobs-samples/tree/8345d25a8e4898b9d10415eda1cdb64faa5a9fdf) run with the original job scripts. The Full Body IK controller uses an empty selection in both players because `UnityEditor.Selection` is available only inside the Editor. The [test exporter](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Editor/StrandsExport.cs) adds a recorder to a scene copy. It builds a macOS player and a signed Lens from that same copy.

| Example | What to watch |
| --- | --- |
| [Damping](../Validation/simulator/springchain.json) | Successive joints follow the moving root. Check the end of the chain. |
| [SimpleMixer](../Validation/simulator/pairmix.json) and [WeightedMaskMixer](../Validation/simulator/maskmix.json) | Compare the same joint under two clips and per-joint weights. |
| [TwoBoneIK](../Validation/simulator/armreach.json) | Inspect the elbow as well as the hand. |
| [LookAt](../Validation/simulator/neckaim.json) | Compare the neck rotation as the target moves. |
| [FullBodyIK](../Validation/simulator/effector.json) | Follow hands and feet as the Humanoid job applies its goals. |

All 10,600 joint observations in the six replays were within 1 mm and 0.25° of the Unity player. The recorder samples frame 1 and every eighth frame through 192. This check measures skeleton motion. Compare skinned vertices, materials and frame times separately.

For controller-driven graphs, the [Chorus comparison](../Validation/simulator/chorus.json) covers 300 readings across parameter defaults, clip and mixer inputs, controller state, output weights and animation events. For a cinematic sequence, [inspect a Timeline](Playables.md#inspect-a-timeline).

## Compare a jump

Use both players to check the same controller on a sloped playground. Follow the root across the floor, then switch to a joint to see the motion relative to the root. **Takeoff**, **Apex** and **Landing** select moments from the recording. The left and right keys move one sample at a time.

The [Starter Assets test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Ridgeline/Runtime/RidgelineTrial.cs) uses the third-person controller, follow camera, Animator and Humanoid rig from Unity’s [Client Driven sample](https://github.com/Unity-Technologies/com.unity.multiplayer.samples.bitesize/tree/215156271b77e451c36a90410dee8a641e3e89b9). The driver sends movement, sprint and jump through the same public methods as the virtual controls. Both players use a fixed 1/60-second game step. A recording spans four game seconds. See the [separate wall-clock measurements](Performance.md#compare-two-players) for Simulator frame times.

The prefab uses **Send Messages**. Four saved event listeners refer to missing methods (PS218), and one UI action is unresolved (PS425). The input driver calls the virtual controls directly. Check your action map and listeners before switching to **Invoke Unity Events**. This comparison does not exercise those listeners, hand input or networked play.

Each point compares one frame after the controller and camera update. Pose coordinates use the character’s local axes. The route uses world X and Z. The measurements include all three coordinates, even when two markers overlap in the selected view.

Keep the Humanoid Avatar and its source clips together. When the controller blends two motions, PolySpecs mixes muscle values and translated joints before positioning the hips. During a transition with **IK On Feet**, the solver uses the blended sole target and the Avatar’s knee bend axis. Test a compressed landing as well as an upright walk.

For your own character, inspect the root first. If its path changes, check collision flags, input timing and movement speed. If the path matches and a foot still slips, check the Avatar mapping, transition time and foot IK settings. Compare the follow camera separately, especially at takeoff.

[View the signed recording](../Validation/simulator/ridgeline.json) · [Check the comparison tolerances](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/ridgeline-measures.mjs)

## Test an optimized character

Use [Unity’s Warriors project](https://github.com/UnityTechnologies/InputSystem_Warriors/tree/b7945bd71c7d47cc1876dd1d046c811fa3a311a4) to check a character with a weapon, camera effects and an input prompt. The [project snapshot](../Validation/warriors.lock.json) tracks the scene, models, shaders, controls and scripts. The character uses **Optimize Game Objects**. You can leave that setting enabled.

1. Use a copy, open it in Unity 6.7 LTS and resolve package imports. The comparison uses Cinemachine 2.10.5, Input System 6.7 and URP 17.7. Keep the gameplay code and check the character in Unity first.
2. Port the custom Kawase blur pass to [URP Render Graph](RendererFeatures.md#map-a-texture-filter). Resolve any missing TextMesh Pro shader includes using the version installed with uGUI. The reference project changes one renderer feature and keeps the other 24 C# files.
3. [Install the bridge](Install.md#add-the-packages). Open **Assets / Scenes / Scene_Example_Warriors**. Choose **Standalone game** with a 16∶9 [game panel](Panels.md) and [Adaptive controls](Games.md#choose-a-layout). List `com.unity.cinemachine` and, if installed, `com.unity.splines` under [Additional source packages](Packages.md#choose-additional-source-packages).
4. Start the round, move with the left control, then press **E** on the panel. Follow the weapon through the attack. Press **P** to pause and again to resume. Check the input label, player badge and menu as well as the feet and hands.

An optimized model can report an empty `SkinnedMeshRenderer.bones` array even while it animates. PolySpecs asks Unity to reconstruct the hierarchy on a temporary copy and uses that order to drive the skin. Exposed transforms such as a weapon mount retain their attachments. For direct script access to a particular transform, expose it in the model importer. If the exporter cannot recover the hierarchy, check [PS134](https://polyspecs.dev/diagnostics/#PS134).

The [Simulator comparison](../Validation/simulator/warriors.json) records 144 updates and 25 poses. It compares character, renderer, hand and tool transforms with a Unity macOS player, checks Animator state, menu state and labels, and uses 58 measured joint matrices to reconstruct 3,322 vertices per pose. These are geometry and state checks. Inspect shadows, floor contrast and the pause blur separately.

### Read or bake a skin

Use [BakeMesh](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/SkinnedMeshRenderer.BakeMesh.html) to capture a deformed pose for use by another component. Reuse a destination mesh and release it when done. Pass `true` for `useScale` when the destination should include renderer scale.

```csharp
using UnityEngine;

public sealed class CapturePose : MonoBehaviour
{
    public SkinnedMeshRenderer source;
    public MeshFilter preview;
    Mesh pose;

    public void Capture()
    {
        if (!pose) pose = new Mesh();
        source.BakeMesh(pose, false);
        preview.sharedMesh = pose;
    }

    void OnDestroy()
    {
        if (preview && preview.sharedMesh == pose) preview.sharedMesh = null;
        if (pose) Destroy(pose);
    }
}
```

Place **Preview** at the source renderer's transform and assign matching materials. Move it to the side after capture. Compare a bent elbow under a nonuniform parent scale, then repeat after changing the mesh or a blend shape. The [deformation test](../Validation/simulator/deformation.json) checks attributes, weights, bone order and current and previous buffer reads.

Accessing the mesh from C# can retain additional source data in the package. Variable-length weight streams can contain more than four influences. The Lens draw uses up to four weights per vertex. Check [PS132](https://polyspecs.dev/diagnostics/#PS132) for reductions. Include a fast-moving joint in any visual test.

## Replay a movement

Use an Animator recording to scrub a dodge, inspect a transition or show a short finish-line replay. Record only the frames you need. The Lens keeps the sampled channels in memory. Start recording before the action, let the Animator advance, then stop recording before entering playback.

```csharp
using UnityEngine;

public sealed class PoseReview : MonoBehaviour
{
    [SerializeField] Animator actor;

    public void BeginTake() => actor.StartRecording(90);

    public void Review()
    {
        actor.StopRecording();
        if (actor.recorderStartTime >= 0f)
            actor.StartPlayback();
    }

    public void Seek(float fraction)
    {
        if (actor.recorderMode != AnimatorRecorderMode.Playback) return;
        actor.playbackTime = Mathf.Lerp(actor.recorderStartTime,
            actor.recorderStopTime, fraction);
        actor.Update(0f);
    }

    public void Resume() => actor.StopPlayback();
}
```

Connect a slider’s **On Value Changed** event to **Seek**. Set its range to 0–1. A full buffer can discard its earliest frames, so use the Animator’s recorded time range. In the [four-frame example](../Validation/simulator/rewind.json), the last four samples span 0.5625–0.875 seconds. The recording also checks crossfades, seeking and the values of parameters between samples.

[PS517](https://polyspecs.dev/diagnostics/#PS517) marks pose playback. It skips script, animation event and IK callbacks. Restoring a character pose leaves physics, scores and inventory where they are. Store those separately for a gameplay rewind.

For a live character stepping onto a moving platform, use `Animator.MatchTarget` on the base layer with root motion enabled. Compare the character’s position at the start and end of the matching window. The [humanoid comparison](../Validation/simulator/footing.json) checks root placement and interruption. Review [PS516](https://polyspecs.dev/diagnostics/#PS516) when blending an animation into the match.

## Verify the export

Review **PS137** for overlapping motions and **PS138** for missing or ambiguous receivers. Reproduce a blend at the same X and Y in Unity and on the Lens. Inspect `GetCurrentAnimatorClipInfo(0)` for each clip’s contribution and compare the resulting pose.

| Check | What it measures |
| --- | --- |
| [Cue Sheet](../Validation/simulator/cue-sheet.json) | A signed export and its Lens Studio project. The Simulator reports 1,294 values including 60 callbacks, curve samples, clip weights and pool state. |
| [BlendSpaceChecks](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.bridge/Tests/Editor/BlendSpaceChecks.cs) | The host runtime compares 139,333 weights and 43,145 positions from 107 Unity blend trees. |
| [AnimationClockChecks](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Assets/BridgeChecks/PlayMode/AnimationClockChecks.cs) | The host runtime compares 654 playback snapshots covering crossfades, reverse playback, pauses, queue order and looping. |

The host comparisons use an absolute tolerance of 0.00001. In a wider development sweep, eight of 215,282 positions exceeded that tolerance. The largest difference was about 0.000102. Keep adjacent motions far enough apart to distinguish them, especially in directional trees with inputs well outside the authored range. Very large freeform trees above 128 motions evaluate all pairs. Check frame time on the target scene.

The tests cover selected Transform curves and exported component bindings. Arbitrary properties, custom animation jobs and every Humanoid transition still need project-specific verification. Device timing requires a separate test on the glasses.
