# Record and replay input

A short recording can tell you whether a missed press happened before an action fired or after the game handled it. Use the same trace to test a timing change repeatedly. This guide uses the Input System 6.7 package in Unity 6.7 LTS.

## Follow a press

Unity’s Input Recorder sample listens for **R** to start or stop capture and **P** to replay it. Follow **A** through 14 input updates. Step to update 4, then 11. The key stays down through an update with no new keyboard state.

A frame marker preserves the gap between key changes. At the end of this recording, four keyboard events and four frame markers occupy 220 bytes. The playback cursor counts both kinds of events. Compare the [Unity and Simulator readings](../Validation/simulator/recorder.json) for the original sample.

## Try the Unity sample

1. Open **Window → Package Manager**. Select **Input System** and import **Input Recorder** from **Samples**.
2. Open **InputRecorderSample** and enter Play Mode. Focus the Game view. Tap **R**, press and hold **A** for a moment, release it, then tap **R** again.
3. Tap **P**. The recording drives the keyboard state again. Disable other keyboard shortcuts that might share these keys before diagnosing your own actions.
4. For a standalone Lens, use [the export steps](Install.md). The signed sample check drives the same shortcuts from a test driver. On glasses, connect capture and replay to [an action](Input.md) or [a UI button](UI.md) instead of asking players to use a keyboard.

## Record a hand

Add this component to a GameObject. Call **Begin** once the right hand is tracked. Release the pinch, pinch again, then call **PlayBack**. Use different controls for transport and gameplay so a recorded gesture cannot restart its own capture.

```csharp
using UnityEngine;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.Hands;

public sealed class HandTrace : MonoBehaviour
{
    InputEventTrace trace;
    InputEventTrace.ReplayController player;

    public void Begin()
    {
        var hand = XRHandDevice.rightHand;
        if (hand == null || !hand.isTracked.isPressed) return;
        Stop();
        trace = new InputEventTrace(hand, 64 * 1024);
        trace.recordFrameMarkers = true;
        trace.Enable();
    }

    public void PlayBack()
    {
        if (trace == null) return;
        trace.Disable();
        player?.Dispose();
        player = trace.Replay()
            .WithAllDevicesMappedToNewInstances()
            .PlayAllFramesOneByOne();
    }

    public void Stop()
    {
        player?.Dispose();
        player = null;
        trace?.Dispose();
        trace = null;
    }

    void OnDisable() => Stop();
}
```

This example creates a separate input device for playback. Observe it in `player.createdDevices` or bind a test action to `<XRHandDevice>/pinchValue`. A binding restricted to the live right-hand device can exclude the new device. Call **Stop** to release it. The trace carries controls such as pinch value, wrist position and aim rotation. It does not contain a video or a complete XR Hands joint stream.

## Choose a device

The standalone recorder handles **Keyboard**, **Mouse**, **Gamepad**, **XRHMD**, **XRController**, **XRHandDevice** and **MetaAimHand**. The XR devices need their layouts in the export. Test the layout your game actually binds to. A hand pose and a controller pose can use different offsets even when the controls have similar names.

For [touchscreen gestures](Touch.md), read the contacts directly or record the hand controls that drive them. This recorder does not capture raw Touchscreen, Pen, Joystick or custom device packets. A recording can include typed text and hand movement. Keep test traces local and leave text fields out of recordings you share.

## Choose the timing

| Goal | Replay operation |
| --- | --- |
| Inspect a single change | `PlayOneEvent()` advances through one state change. Read the result after the next input update. |
| Recreate a hold or a double tap | Capture with `recordFrameMarkers` and use `PlayAllFramesOneByOne()`. |
| Retain timing across different frame rates | `PlayAllEventsAccordingToTimestamps()` schedules each event relative to its recorded time. |
| Check the final state | `PlayAllEvents()` queues the entire sequence. Intermediate poses can pass within one update. |

Stop capture before starting playback. Dispose the controller before clearing or replacing the trace. If your game uses random numbers, animation or physics, restore the same initial state before each run. Input replay alone cannot reproduce an entire game session.

## Set a budget

A fixed buffer replaces older events as it fills. At 30 updates per second, one 240-byte hand event and one 20-byte marker per update use about 7.8 kB per second. The 64 KiB example holds about eight seconds at that rate. More devices or more frequent state changes shorten the window.

Use `WriteTo` and `ReadFrom` with a stream or a path under [game storage](LocalAssets.md). Recordings created during play use runtime memory and storage. A trace included in the project also counts toward the 25 MB package ceiling. Prefer short traces that contain only the devices you need.

## What the tests cover

The [sample check](../Validation/simulator/recorder.json) compares the recorder state, event count, byte count, playback cursor and key states in Unity and a signed Simulator run. Its 112 readings cover a synthetic sequence of keyboard updates. They do not measure physical input latency or compare rendered pixels.

A [second test](../Validation/simulator/playback.json) exercises state and delta events, device remapping, input actions, monitor timers, filters, text, binary streams and XR poses. It uses generated input. A successful replay does not establish support for every native device layout, custom driver or operating system text service.

For the Unity APIs, see [recording events](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/record-events.html), [reading state events](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/read-state-events.html), [InputEventTrace](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.LowLevel.InputEventTrace.html) and [ReplayController](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.LowLevel.InputEventTrace.ReplayController.html).
