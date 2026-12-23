# Playables and Timeline

Use a PlayableGraph to drive a pose from game state, blend animation clips or send custom C# data to a scene object. Use a PlayableDirector when a designer should edit the sequence, tracks and bindings in Unity.

## Drive Pocket Rail

Start on **Sun**. As soon as the first gold parcel disappears, switch to **Moon** for both blue parcels. Switch to **Sun** for the fourth and back to **Moon** for the last. If you miss one, the train will come around again.

The train runs the [exported sample](https://polyspecs.dev/samples/pocket-rail/). Select **Pause** and **Step** through a switch. The clip time moves forward while the two weights trade places. **Watch test run** replays the same pinch, poke, score and reset checks as the [Simulator run](../Validation/simulator/rail-play.json). It resets the board when it finishes.

The browser draws the exported triangles in a flat view and uses HTML for the labels and controls. Each line button sends a ray to the original Canvas button. The game advances in 1/60 s steps and pauses when this panel leaves the screen. For hand tracking, stereo, actual text layout and draw cost, test the generated Lens.

## Open the scene

1. Open the [Arcade starter](Arcade.md). Choose **Assets / PolySpecs Arcade / Pocket Rail / Pocket Rail.unity**. In an existing project with the three packages, choose **Tools / PolySpecs / Samples / Pocket Rail** to generate the scene.
2. Select **Pocket Rail** and inspect the two AnimationClip references, **Sun** and **Moon**. The **Locomotive** Animator receives the mixed pose. It can have an empty Controller field.
3. Enter Play Mode. Choose Moon and let the train run for one loop. The two high parcels should stay in place. Take Sun on the next loop and press **Again** after the fifth delivery.
4. Export a [standalone Lens](Build.md). Check the report for unsupported animation channels and **PS175**. Run the project in Lens Studio. Try aiming at a line, pinching and releasing. Repeat by pressing and withdrawing an index fingertip. [Poke and Unity UI](UI.md) explains the interactor settings.

![The Unity Play Mode camera during a switch to the Moon line. The train’s wheels, lantern and five delivery points share one animation clock.](../docs/public/images/rail-journey.png)

## Blend two clips

Each route has the same horizontal motion. The clips differ in height and rotation. Changing speed separately on each clip would pull the train back and forth along the track. Instead the game samples both at one normalized position, then sets complementary weights.

This component uses the same graph layout as [PocketRail.cs](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.samples/Runtime/PocketRail.cs). Attach it to a GameObject with an Animator, assign two clips that animate the same transform and drag **Phase** and **Sun Weight** in Play Mode.

```csharp
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

[RequireComponent(typeof(Animator))]
public sealed class RoutePreview : MonoBehaviour
{
    public AnimationClip sun, moon;
    [Range(0, 1)] public float phase = 0.3f;
    [Range(0, 1)] public float sunWeight = 1f;

    PlayableGraph graph;
    AnimationClipPlayable a, b;
    AnimationMixerPlayable mixer;

    void OnEnable()
    {
        if (!sun || !moon) return;
        graph = PlayableGraph.Create("Routes");
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        a = AnimationClipPlayable.Create(graph, sun);
        b = AnimationClipPlayable.Create(graph, moon);
        mixer = AnimationMixerPlayable.Create(graph, 2);
        mixer.ConnectInput(0, a, 0, 1);
        mixer.ConnectInput(1, b, 0, 0);
        var output = AnimationPlayableOutput.Create(
            graph, "Engine", GetComponent<Animator>());
        output.SetSourcePlayable(mixer);
        graph.Play();
    }

    void Update()
    {
        if (!graph.IsValid()) return;
        a.SetTime(phase * sun.length);
        b.SetTime(phase * moon.length);
        mixer.SetInputWeight(0, sunWeight);
        mixer.SetInputWeight(1, 1f - sunWeight);
        graph.Evaluate(0);
    }

    void OnDisable()
    {
        if (graph.IsValid()) graph.Destroy();
    }
}
```

`Evaluate(0)` samples the requested times without adding a second time step. In the game, `Mathf.MoveTowards` changes the weight over about 180 ms. A parcel only counts when the train crosses its stop on the right line. The burst is a separate visual effect. [Unity’s PlayableGraph reference](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Playables.PlayableGraph.html) and the [PolySpecs graph member list](https://polyspecs.dev/bindings/unityengine-playables/#type-playables-playablegraph) cover the graph operations.

### Pick a clock

| Mode | Standalone behavior | Use it for |
| --- | --- | --- |
| GameTime | Advances with scaled frame time | Gameplay that should slow down with the world |
| UnscaledGameTime | Advances with the unscaled frame delta | UI while gameplay is paused |
| Manual | Advances on explicit evaluation | A slider, replay or synchronized poses |
| DSPClock | Uses the unscaled frame clock and reports PS175 on a director | Replace sample-accurate scheduling before export |

Use one owner for each graph. A copied handle still points to the original graph or node. Test validity on teardown and let scheduled destruction finish. Avoid recreating a graph to reset a game. The standalone scene caps active and retiring graphs at 256, nodes and outputs at 4,096 each per graph, individual port counts at 4,096 and the combined port budget at 131,072. Traversal depth is bounded at 256. Normal C# execution limits still apply.

### Write a behavior

A `ScriptPlayable<T>` uses a concrete `PlayableBehaviour` with a default constructor. The compiler keeps the constructor and the callbacks overridden by this type. For a template, give the behavior its own state in `Clone` when sharing a reference would let two nodes modify the same object.

```csharp
using UnityEngine;
using UnityEngine.Playables;

public sealed class LampPulse : PlayableBehaviour
{
    public float peak = 1f;

    public override void ProcessFrame(
        Playable playable, FrameData info, object playerData)
    {
        var lamp = playerData as Light;
        if (!lamp) return;
        var seconds = (float)playable.GetTime();
        lamp.intensity = peak * (0.5f + 0.5f * Mathf.Sin(seconds * 4f));
    }
}
```

Connect an output before playing the graph. In this example `lamp` is a scene Light, and `graph` lives on the owning component.

```csharp
var pulse = ScriptPlayable<LampPulse>.Create(graph);
pulse.GetBehaviour().peak = 1.5f;
var outlet = ScriptPlayableOutput.Create(graph, "Lamp");
outlet.SetUserData(lamp);
outlet.SetSourcePlayable(pulse);
graph.Play();
```

Use `PrepareFrame` to change inputs and `ProcessFrame` to apply the result. Release resources when the playable is destroyed. Review [Unity’s ScriptPlayable guide](https://docs.unity3d.com/6000.7/Documentation/Manual/Playables-ScriptPlayable.html) and [the translated callbacks](https://polyspecs.dev/bindings/unityengine-playables/#type-playables-playablebehaviour). The [graph probe](../Validation/simulator/graph.json) checks lifecycle, weights and callbacks. The [clock probe](../Validation/simulator/clocks.json) compares scaled time, unscaled time and deferred destruction with Play Mode.

For a procedural pose correction after a clip or mixer, [connect an animation job](Animation.md#add-an-animation-job). Use a ScriptPlayable for gameplay data that lives outside the animation stream.

### Test two outputs

Bind each output to a different Animator and step the graph with `Evaluate`. Change the weight of only the second input and check the pose on both characters. If they move together unexpectedly, inspect the output targets and source playables before adjusting the animation curves.

[Chorus](../Validation/Players/Cadence/Runtime/ChorusTrial.cs) exercises manual graphs, clip and layer mixers, controller parameters, a crossfade and multiple outputs. The [comparison](../Validation/simulator/chorus.json) checks 300 readings across eight stages. Run the same transitions with your controller, especially when events start or stop a graph.

## Crossfade two sounds

For background music that changes when a player enters a room, connect two looping clips to an `AudioMixerPlayable`. Drive both weights with one value. This example owns a single graph and sends the result to an existing AudioSource. Assign both clips and the speaker in the Inspector, and disable **Play On Awake** on the speaker.

```csharp
using UnityEngine;
using UnityEngine.Audio;
using UnityEngine.Playables;

public sealed class RoomMusic : MonoBehaviour
{
    [SerializeField] AudioSource speaker;
    [SerializeField] AudioClip outside, inside;
    PlayableGraph graph;
    AudioMixerPlayable mixer;

    void OnEnable()
    {
        graph = PlayableGraph.Create("Room music");
        var a = AudioClipPlayable.Create(graph, outside, true);
        var b = AudioClipPlayable.Create(graph, inside, true);
        mixer = AudioMixerPlayable.Create(graph, 2, true);
        graph.Connect(a, 0, mixer, 0);
        graph.Connect(b, 0, mixer, 1);
        var output = AudioPlayableOutput.Create(graph, "Music", speaker);
        output.SetSourcePlayable(mixer);
        SetBlend(0);
        graph.Play();
    }

    public void SetBlend(float strength)
    {
        if (!graph.IsValid()) return;
        float t = Mathf.Clamp01(strength);
        mixer.SetInputWeight(0, 1 - t);
        mixer.SetInputWeight(1, t);
    }

    void OnDisable()
    {
        if (graph.IsValid()) graph.Destroy();
    }
}
```

With `SetBlend(0.5f)`, each input contributes half its gain. Adjust the clips in Unity if they differ in loudness. To move the mix to another speaker, retain the [AudioPlayableOutput](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Audio.AudioPlayableOutput.html) and call `SetTarget`. The [mixer trial](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/SoundstageTrial.cs) changes targets, seeks with a delay and changes the loop and speed of one input. Its [recording](../Validation/simulator/soundstage.json) compares 278 graph values. Check the [voice budget](Audio.md#playback-and-limits) and listen for timing on glasses.

### Cue sound on a Timeline

Bind an Audio track to an AudioSource on the director. Overlap the clips to create a crossfade. Preview before, during and after the overlap. If you replace the AudioSource while playing, call `director.SetGenericBinding(track, replacement)` followed by `director.RebindPlayableGraphOutputs()`. Check that the previous speaker falls silent and the new speaker takes over.

The [Timeline trial](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/TheatreTrial.cs) drives two clips and animates the track mix. Its [304 measurements](../Validation/simulator/theatre.json) cover the graph and its bindings. These tests cannot measure the delay from a hand input to audible output.

## Inspect a Timeline

The chart compares Unity’s **Gameplay Sequence Demo** with the signed Lens. In Package Manager, open **Timeline → Samples**, import the demo and open its scene. Select the main PlayableDirector to follow the animation, camera and control tracks. Scrub past the can to see the second director take over its motion.

1. Choose **Player** and **Largest gap**. The ring marks the Unity player and the dot marks Lens Studio. The plot uses the same scale for both. When the symbols overlap, read the distance and angle beside the plot.
2. Select **Can** and choose **Nested start**. At frame 418, the child Timeline starts and the can becomes active. Step back one frame to see the transition. Drag the slider to frame 623 to see the child pause.
3. Choose **Signal**. At frame 601 the jogging AudioSource changes from 100% volume to 10%. This reads the property after the callback. It does not measure speaker output.

The [Timeline report](../Validation/simulator/cutscene.json) compares 660 frames at 30 steps per second. All 7,920 world poses landed within 1 cm and 1° of the Unity player. Active means `activeInHierarchy`, including objects outside the camera view. The frame intervals measure desktop Simulator work. The game clock advances at a fixed rate regardless of how long each frame takes.

The check covers transforms, activity, both clocks and one signal. Compare the final look and sound on the glasses, especially materials, lighting, particles and audio timing. The chart uses measurements from the scene. To run the demo, import its assets from Unity.

## Bind a Timeline

Use the Timeline package for this workflow. Pocket Rail only needs the built-in Playables and Animations APIs.

1. Create a PlayableDirector and a [Timeline asset](https://docs.unity3d.com/Packages/com.unity.timeline@6.7/api/UnityEngine.Timeline.TimelineAsset.html). Disable **Play On Awake** when a hand should start it.
2. Add an [Animation track](https://docs.unity3d.com/Packages/com.unity.timeline@6.7/api/UnityEngine.Timeline.AnimationTrack.html), bind its Animator on the director and drop an existing clip on the track. An Activation track can show an object only during the middle of that motion.
3. Add a Signal track and bind a SignalReceiver. Use a SignalEmitter and assign its reaction to a small, observable state change. Play through the marker from just before it. Repeat after a loop, with **Emit Once** both on and off.
4. For scrubbing, pass a normalized value to a method like the one below. Pause before taking manual control. When you want the director to advance again, call `Resume()` on the paused director.

```csharp
public UnityEngine.Playables.PlayableDirector director;

public void Scrub(float value)
{
    director.time = Mathf.Clamp01(value) * director.duration;
    director.Evaluate();
}
```

Automatic playback dispatches supported signal crossings. Direct evaluation updates the pose and activation state without replaying every skipped signal. Derive any state that has to survive arbitrary seeking from time. Test the distinction with the [director probe](../Validation/simulator/director.json) and the [XRI lever](../Validation/simulator/lever.json). The lever changes input strength, scrubs forward and backward, releases and then loses tracking.

### Change a target

A generic binding uses the track as a key. An exposed reference inside a custom clip uses a property name. To replace the target for a track named **Motion**, pass a compatible Animator as `next`.

```csharp
foreach (var output in director.playableAsset.outputs)
{
    if (output.streamName != "Motion") continue;
    director.SetGenericBinding(output.sourceObject, next);
    director.RebindPlayableGraphOutputs();
    break;
}
```

For a clip with an `ExposedReference<T>`, set the corresponding name with `SetReferenceValue` and resolve the reference against the graph’s resolver. Assign defaults for missing references. A custom track can create a `ScriptPlayable<T>` mixer in `CreateTrackMixer`. Read each connected input’s weight, apply the contribution once per frame and restore any value you kept when playback stops. Compare [Unity’s PlayableDirector](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Playables.PlayableDirector.html) with [the standalone director](https://polyspecs.dev/bindings/unityengine-playables/#type-playables-playabledirector) and [Timeline bindings](https://polyspecs.dev/bindings/unityengine-timeline/).

## Check an action that locks input

A tool swing can temporarily disable movement. If you use an Animator controller, put the lock and release callbacks on the same clip. Test the slowest update rate you expect as well as normal play. With a zero-duration exit, a clip that reaches its end can send the release event without starting another loop. A state skipped entirely on its first update can send neither callback.

Also test an interruption before the release marker. Make your cancel and disable paths restore control if the action still owns it. The [event comparison](../Validation/simulator/loop.json) records both callbacks and the resulting control state for six actors.

## Check the result

![The initial Pocket Rail position in Lens Studio Preview. The gold and blue tracks separate just ahead of the engine.](../docs/public/images/rail-preview.jpg)

| Check | What was compared |
| --- | --- |
| [Pocket Rail](../Validation/simulator/rail-play.json) and [clean package install](../Validation/simulator/kit-rail.json) | Complete input sequence, five deliveries, win and restart. A separate [Play Mode comparison](https://github.com/sherbondy/unity-polyspecs/blob/main/tools/compare-rail.mjs) evaluates the exported C# at 334 recorded phases and weights. Peak position error was 0.595 mm or less. |
| [Animation clips](../Validation/simulator/clips.json), [controller](../Validation/simulator/machine.json) and [overrides](../Validation/simulator/overrides.json) | Transform samples, weighted and additive layers, states and blends, clip replacement by name or object, a second runtime Animator |
| [Track masks](../Validation/simulator/layers.json) | Transform masks, ease weights, marker and receiver edits |
| [Script mixers](../Validation/simulator/mix.json) and [custom tracks](../Validation/simulator/tracks.json) | Selected original Unity sample components drive a fader, time scale, lights, text and a moving transform in isolated scenes. See [upstream projects](Projects.md). |
| [Pose math](../Validation/simulator/pose.json) and [named colors](../Validation/simulator/palette.json) | Rotation and type checks plus Unity color values, also available as [swatches](https://polyspecs.dev/bindings/unityengine/#type-color) |

### Limits to plan for

- **Animation** supports selected Generic channels, transform masks and [Humanoid clips fitted to exported Avatars](Humanoid.md). Set up [clip events](Animation.md#trigger-a-footstep) on the animated object. Inspect [the animation bindings](https://polyspecs.dev/bindings/unityengine-animations/) before using a new mixer. Dense or weighted curves can be resampled. Check that the destination Avatar and clip are present at export. Foot placement uses sampled variants. Live IK targets require separate handling.
- **Timeline** exports selected animation, audio, activation, group, control and signal tracks and compiled custom tracks. Track volume, stereo pan and spatial blend can use curves. Bind a Control track to an existing object with a PlayableDirector and enable Control Playable Directors to run a nested Timeline. Check prefab spawning, particle simulation, custom track parameters and notifications separately. Each supported track accepts at most 2,048 clips. Unknown built-in assets can retain only duration. Check **PS175** before relying on an effect.
- **Coverage** is specific to the projects and sequences tested. These comparisons cover Unity, the portable runtime and desktop Lens Studio. They do not measure glasses performance, physical reach or every overload. Test a signed Lens on hardware before distribution. See [supported features](Compatibility.md).
