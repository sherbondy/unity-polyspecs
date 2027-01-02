# Input actions and XRI interactors

Start with the input asset your game already uses. Follow one action from a binding to the moment a hand hovers, selects and releases an object. The same test works with the [XRI Starter Assets](Rig.md) and an original scene.

For gamepad navigation and sensitivity controls, [connect a settings menu](InputMenus.md). For project-wide actions or PlayerInput notifications, [rebind an action](Rebinding.md) and try the exported picker. For a name field or keyboard shortcut, [follow a word from composition to commit and look up a key](Composition.md).

For two independent screen drags or an existing mobile game, start with [multi-touch input](Touch.md). For a world-space target, use the ray, direct or poke interactor that matches the action.

To reproduce a short sequence of key or hand changes, [record and replay input](InputRecording.md).

## Inspect a ray

Choose a line type and an aim angle. Each view uses a separate **Unity Play Mode capture**. The heading and reference frame also vary across cases. Mint shows travel up to the first collision. Dashes continue to the end of the sampled path. The chart projects the points along the initial heading and rescales each view to fit. Vertical guides are one metre apart.

A curved ray tests consecutive straight segments. The distance in `RaycastHit.distance` starts at the beginning of the segment that hit. To place a marker at the target, use the hit point. To measure how far along the path a grab travels, add the lengths of earlier segments. A straight-line distance from the hand will usually be shorter.

The standalone query, pointer, UI hit test and line visual share the sampled path. The [comparison test](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/xr-paths.test.mjs) checks 147 points, six first hits and three misses against Unity. The [Lens Studio trace](../Validation/simulator/rays.json) exercises the exported C# probe. Keep **Sample Frequency** at or below 128 and test fast motion against narrow colliders. A different reference transform or a missing layer mask can move a landing point.

## Read an XR hand

If a game already uses [UnityEngine.XR.InputDevices](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/XR.InputDevices.html), read the head or either hand by node. Check tracking on every frame before using a cached pose.

```csharp
using UnityEngine;
using UnityEngine.XR;

public static class TrackedHands
{
    public static bool TryRightPosition(Transform trackingOrigin, out Vector3 world)
    {
        var device = InputDevices.GetDeviceAtXRNode(XRNode.RightHand);
        if (device.isValid &&
            device.TryGetFeatureValue(CommonUsages.isTracked, out bool tracked) && tracked &&
            device.TryGetFeatureValue(CommonUsages.devicePosition, out Vector3 position))
        {
            world = trackingOrigin.TransformPoint(position);
            return true;
        }
        world = default;
        return false;
    }
}
```

Pass the tracking space transform, typically the camera offset under the XR Origin. The input is in Unity meters. Apply that transform once for world space. For individual joints request `CommonUsages.handData` and read the bones, or use XR Hands. Hide the cursor and release any pending gesture when tracking stops. Query available features before reading a thumbstick, eye data or haptics.

The [device recording](../Validation/simulator/trackednodes.json) moves each hand in and out of view. It compares the XR node, hand data and XR Hands joints on the same frame. The poses are generated in the Simulator. Check the alignment with your own fingers on SPECS.

## Follow a binding

1. In the Input Actions editor find the action bound to the interactor’s **Select** reader. Check the action type, device usage, binding path and interaction. Make sure the map gets enabled.
2. For a rig with hand bindings, test the hand control first. On a controller-only map, a hand can supply trigger and grip aliases. A matching native hand binding on the same side suppresses the automatic controller alias to avoid duplicate presses. Stick directions and physical face buttons still need a source.
3. Check **Activate** and **UI Press** separately. A UI press may use a different reader from object selection. Test a slow pinch, a hold and a release outside the original collider. Verify that exactly one source selects.
4. For a sticky or toggle reader, repeat the press and check that the expected edge ends the interaction. For direct touch follow [Poke and Unity UI](UI.md). Tracking loss should cancel any active interaction.

An unconnected control and a connected control reading zero can have different effects. XRI fallback composites can use a secondary source when the primary device is absent. A supported device reading zero still owns its control. PS421 flags optional layouts that require an explicit adapter, including eye gaze and the spatial Android mouse.

For tap and hold timing, [follow one press through the interaction callbacks](Interactions.md). Compare a release, a second tap and an XRI stick sweep.

## Use an action in C#

The following component reads a controller trigger and counts performed events. Place it on an active GameObject. Set a breakpoint in Unity first, then display the values on a label or inspect them in a test. A hand-only map with its own native controls should bind the action directly to those controls.

```csharp
using UnityEngine;
using UnityEngine.InputSystem;

public sealed class TriggerProbe : MonoBehaviour
{
    public float pressure;
    public int presses;
    InputAction select;

    void OnEnable()
    {
        select = new InputAction("Select", InputActionType.Button);
        select.AddBinding("<XRController>{RightHand}/{Trigger}")
              .WithProcessor("scale(factor=0.75)")
              .WithInteraction("press");
        select.performed += Count;
        select.Enable();
    }

    void Count(InputAction.CallbackContext context) => presses++;
    void Update() => pressure = select.ReadValue<float>();
    void OnDisable() => select.Dispose();
}
```

A processor changes the value you read. Button thresholds, press interactions and action phase can use different information. Verify all three when tuning a gesture. The [Input System reference test](https://github.com/sherbondy/unity-polyspecs/blob/main/tests/input-pipeline.test.mjs) compares 22 actions over 15 gamepad states. A separate [Lens Studio probe](../Validation/simulator/inputs.json) checks generated bindings, axis values, callback delivery and release.

| Layer | Portable subset | Check in your scene |
| --- | --- | --- |
| Sources | Hands, wrist, poke and aim poses, selected HMD controls, pointer, pinch and twist, injected keys, gamepad and controller controls | Handedness, tracking flags and whether a fallback is active |
| [Bindings](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/bindings.html) | Project-wide maps, binding masks, saved overrides, selected runtime setup calls, 1D, 2D and 3D composites, one or two modifiers, selected XRI fallbacks and [typed C# composites](Interactions.md#combine-parts-in-c) | Part names, order of modifiers and which side wins on simultaneous input |
| Processors | Scale, invert, normalize, clamp, axis and stick dead zones, selected vector variants, registered C# processors | Order and parameters on both binding and action |
| [Interactions](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/Interactions.html) | Press behaviors, tap, slow tap, multi-tap, hold, XRI sector sweeps and [registered C# interactions](Interactions.md#write-a-timed-interaction) | Project press and release thresholds, duration and the frame when a callback arrives |

Standalone runs on sampled frames. Several changes between frames may collapse into one. Test custom layouts, conflicting controls, device extensions and rapid event sequences on your target. Use [Play to Lens](Player.md) to keep project-specific C# in Unity while testing a mapped input.

## Test a custom device

Start with a short input recording. Log the device ID, input event time, control value and action phase at each change. Compare the first event after a reconnect with the last one before the disconnect. A neutral control and a removed device take different paths through the action map.

- [Feeder](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Feeder/Runtime/FeederTrial.cs) registers a device layout, reads previous state and checks a composite action. [Rotor](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Rotor/Runtime/RotorTrial.cs) exercises device callbacks and remapped state. Check signed values and offsets with [Vernier](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Vernier/Runtime/VernierTrial.cs) when a packed field reads incorrectly.
- [Transducer](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Transducer/Runtime/TransducerTrial.cs) checks discovery, synchronization, reset and resumption. Use [Troupe](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Troupe/Runtime/TroupeTrial.cs) to follow device pairing and action ownership when two players share a session.
- For an XRI reader, compare [Arpeggio](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Arpeggio/Runtime/ArpeggioTrial.cs) with [Glissade](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Glissade/Runtime/GlissadeTrial.cs). Check which component enables the action, the pressure at press and release, and the state after tracking loss.

These tests supply software devices and commands. Confirm [physical controller output](#test-haptics-and-a-bluetooth-gamepad), text composition and sensor availability on the intended hardware.

## Use a generated action class

Select your [Input Actions asset](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/action-assets.html), turn on **Generate C# Class** and choose **Apply**. Keep the generated file in the player assembly. A generated class normally loads its action maps from embedded JSON. PolySpecs compiles the class that Unity generated, including the callback interfaces.

For example, generate `Rally` from [the test asset](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Fixtures/Rally.inputactions). The **Cockpit** map contains **Drive**, **Boost** and **Recover**.

```csharp
using UnityEngine;

public sealed class Steering : MonoBehaviour
{
    Rally controls;
    public Vector2 Direction { get; private set; }

    void Awake() => controls = new Rally();
    void OnEnable() => controls.Cockpit.Enable();
    void Update() => Direction = controls.Cockpit.Drive.ReadValue<Vector2>();
    void OnDisable() => controls.Cockpit.Disable();
    void OnDestroy() => controls.Dispose();
}
```

[Save binding overrides](Rebinding.md) separately. `InputActionAsset.ToJson()` describes the original bindings. `InputActionMap.FromJson` also accepts flat action lists with names such as `Cockpit/Drive`. In a project using schema 1, loading a versionless asset upgrades processor parameters. A custom C# processor must be registered before the asset loads for Unity to resolve an enum field.

For a game with two players, see [PlayerInputManager](Multiplayer.md#join-a-local-game) and [two independent cars](Multiplayer.md#drive-two-cars).

## Run the Unity input samples

Open **Package Manager → Input System → Samples**. Start with **Simple Demo**. Use the same stick and button sequence in each scene. The signed comparisons below use the original Unity scenes with a test driver that supplies a virtual gamepad and records the result.

| Scene | What to check |
| --- | --- |
| [Using State](../Validation/simulator/readpad.json) | Read the current device directly. |
| [Using Actions](../Validation/simulator/directpad.json) | Enable actions and compare the callbacks. |
| [Using Action Asset](../Validation/simulator/mappedpad.json) | Follow the bindings in the serialized action asset. |
| [Using Player Input](../Validation/simulator/playerpad.json) | Check the player’s own actions and paired gamepad. |

For **In-Game Hints**, move toward the cube. Check that the prompt changes at pickup range. Pick up the cube, turn, then throw it. The [recording](../Validation/simulator/reach.json) compares the prompts, parenting, kinematic state and motion. The [input driver](../Validation/Runtime/Clients/ReachTrial.cs) shows the sequence.

For **Gamepad Mouse Cursor**, follow the [Virtual Mouse Input](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.UI.VirtualMouseInput.html) component. Use its software cursor and send the virtual mouse through the EventSystem. Click each button once, then scroll the list. Check the [cursor, button counts and list position](../Validation/simulator/menupointer.json). If a button fires twice, look for a second binding that submits the selection while the virtual mouse clicks.

These checks supply device state in software. To try the same controls on glasses, [pair a gamepad](#test-haptics-and-a-bluetooth-gamepad) or map hand input to the actions. The Simulator results do not measure Bluetooth latency.

## Follow two touches

In **Package Manager → Input System → Samples**, import **On-Screen Controls**. Open `OnScreenControlsSample` and move both sticks. Lift the left finger while you hold the right stick. The left stick should return to center while the right stick keeps its value.

Step through the [Unity and Simulator recordings](../Validation/simulator/touchpad.json). The dots show the virtual gamepad axes. Expand **Compare values** for both readings. Of 1,248 paired values, 1,138 match exactly. Differences stay below 0.000001 on the sticks and 0.00002 canvas units on the handles. Button, key and touch states agree on all 96 samples. **UI** shows each stick’s `RectTransform.anchoredPosition` in canvas units. The [test driver](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Touchpad/Runtime/TouchpadTrial.cs) queues touches on an 800 × 600 display and samples the controls in `LateUpdate`.

| Sample | What to look for |
| --- | --- |
| 27 | The left stick stays off center while a second touch presses the north button. |
| 39 | Both sticks move on the same virtual gamepad. |
| 42–43 | The left UI handle returns first. The gamepad reads zero on the next sample. The right stick stays active. |
| 59 | The virtual keyboard holds A and B together. |
| 87–88 | After both contacts are cancelled, the touchscreen releases. Advance one sample to see West and the right stick return to idle. |

For a hand-controlled game, keep separate pointer IDs for the two hands. Check what happens when one hand leaves tracking while the other stays on a control. A single `primaryTouch` flag cannot tell you which finger owns a drag. Use the [pointer event](#follow-a-drag-through-ugui) for that.

For a game with a pause menu, import **UI vs. Game Input**. Fire once, open the menu, select a button, then resume and fire again. Compare menu visibility, action maps, aim and projectiles with the [recorded run](../Validation/simulator/turnstile.json). If a shot fires when you select a button, inspect the active action map and the events bound to **Submit** and **Fire**.

## Steer and press at the same time

For WASD and arrow keys on separate sticks, [try a two-handed game](Games.md). Use the [input timing guide](Games.md#choose-when-to-read-input) for actions read in FixedUpdate or after a manual update.

Use [on-screen controls](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/on-screen-controls.html) to exercise the same gamepad actions on a touch surface.

1. Add a Canvas with a **Graphic Raycaster**, an EventSystem and an **Input System UI Input Module**. On a world-space Canvas, assign the event camera. Give each control a raycastable Image.
2. Add **On-Screen Stick** to one Image, set **Control Path** to `<Gamepad>/leftStick` and set **Movement Range** to 150. Keep it under a RectTransform.
3. Add **On-Screen Button** to a second Image and set **Control Path** to `<Gamepad>/buttonSouth`. Bind **Boost** to that button. Drag the stick and press boost with a second contact.
4. Release boost first. Steering should continue until its own contact ends. Cancel either contact and check that its action returns to rest. A [signed Simulator test](../Validation/simulator/cockpit.json) repeats the sequence using the generated class.

A stick can have a nonzero vector and two zero child axes. The vector uses a circular dead zone. Each child has its own one-dimensional dead zone. With Unity’s default thresholds of 0.125 and 0.925, a horizontal half throw reads 0.46875. Use `ReadUnprocessedValue()` to inspect the raw position.

In the UI module, use **Pass Through** actions for Point and Click. Keep the touch wildcard in both bindings, for example `<Touchscreen>/touch*/position` and `<Touchscreen>/touch*/press`. A binding to `primaryTouch` follows only one contact. Check the [pointer behavior](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.UI.UIPointerBehavior.html) before testing simultaneous input.

| Pointer behavior | When to choose it |
| --- | --- |
| Single Mouse or Pen But Multi Touch and Track | Default for a steering pad and boost button. Touches and tracked hands keep separate targets. Moving the mouse switches back to the cursor. |
| All Pointers As Is | Keep a cursor active while pointing with hands or interacting with a separate touch surface. |
| Single Unified Pointer | Use one cursor for every device. A second contact takes control, so a two-finger steering pad needs a different setting. |

For a hand ray, assign **Tracked Device Position** and **Tracked Device Orientation** and bind Click to the trigger. For [XRI direct poke](UI.md), use the XR UI Input Module instead. Keep a single active input module on the EventSystem. Test release over the original control, release over a different control and tracking loss during a drag.

An extension sending raw stick axes can call `global.PolySpecs.setGamepad({leftStick: [0.5, 0], rawSticks: true})`. Omit `rawSticks` when the sender already applied the dead zone. Bluetooth and on-screen sticks supply raw values.

PS440 flags missing UI parents and custom isolated action bindings. Use the standard pointer path for this test. The virtual controls share a logical device with other sources of the same layout. Test simultaneous input from the actual peripherals before assigning two players.

## Follow a drag through uGUI

The replay follows five touches on two Images with pointer handlers. Select **Drop** and step back once. The first Image still receives `OnPointerUp` even though the finger is over the second. Step forward again to see the second Image receive `OnDrop`.

For a custom inventory, read the source object from `eventData.pointerDrag`. Read the current hit from `eventData.pointerCurrentRaycast.gameObject`. With `InputSystemUIInputModule` or `XRUIInputModule`, an eligible release over the original click target delivers a click. Otherwise a drag can deliver a drop to the handler under the pointer. The legacy `StandaloneInputModule` can deliver both a click and a drop on the same release. Clear the drag preview in `OnEndDrag` for every path.

Use the incoming `pointerId` to identify an active interaction. It can change when the same finger touches the screen again. Snapshot the values you need during the callback. Unity can reuse the event object after the contact ends.

[Inspect the recording](../Validation/simulator/pointerowners.json) or [repeat the Unity and Lens Studio test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/README.md#replay-controls-poses-and-text). The comparison checks 17 fields per callback, including the hit, press owner, click count and UI Toolkit pointer ID. Compare the second touch with **New touch**. The panel reuses a free finger slot even when the Input System assigns a new touch ID. Keep each capture keyed by the pointer ID from the event system that delivered it. It uses simulated touch input. Check pinch and poke separately on your [hand rig](Rig.md).

## Keep existing Input Manager controls

Use **Project Settings → Input Manager** to review the game’s axis names and bindings. The exporter carries the project’s axis table when code reads a named axis or button. An axis looked up from a serialized string can work even if the exporter cannot infer a matching screen key. Check **Screen keys** on the [game panel](Panels.md#put-the-panel-within-reach).

```csharp
void Update()
{
    float turn = Input.GetAxis("Horizontal");
    float raw = Input.GetAxisRaw("Horizontal");
    if (Input.GetButtonDown("Jump"))
        Debug.Log($"Jump while steering {turn:F2} (raw {raw:F2})");
}
```

- For digital movement, check positive, negative and alternate bindings. Smoothed keys use sensitivity, gravity and snap. Raw keys skip smoothing. Duplicate rows for one name use the largest magnitude.
- The left-hand stick drives the first two joystick axes and directional keys. A configured analog movement axis takes priority over simulated arrow keys. Mouse axes use changes in pointer position or wheel input.
- Keep capitalization exact. **PS457** identifies a missing list or invalid source. **PS458** flags a literal name that is absent. Reading an unknown name at runtime can throw `UnityException`.
- In Dual Stick, axes 0 and 1 use the WASD stick and axes 3 and 4 use the arrow stick. These are zero-based axis indexes. Test opposing directions on both sticks in the same frame.
- Test press, hold and release on separate frames, then call `Input.ResetInputAxes()` and verify the next frame. [HandPad](../Validation/simulator/handpad.json) covers named axes, key edges, joystick buttons and reset in the Simulator.

For a custom joystick layout, pass a complete snapshot to the Lens API. The joystick number starts at 1. Button indices and array positions start at 0.

```js
const api = global.PolySpecs
api.setJoystick(2, { name: "Flight", axes: [0.25, -0.8], buttons: [0, 3] })
// Send this on a later update to release and center.
api.setJoystick(2, { name: "Flight", axes: [0, 0], buttons: [] })
// Disconnect when the input source leaves.
api.setJoystick(2, null)
```

`GetJoystickNames` lists connected logical sources and can include **PolySpecs Hand Pad**. `IsJoystickPreconfigured` matches a connected name. These values describe the Lens input sources. They cannot identify a desktop operating system’s driver profiles.

## Test a custom device layout

Register the layout before calling `InputSystem.AddDevice`. If the layout matches a product description, test the device both before and after registering a more specific matcher. Reacquire controls after a layout change. The [layout comparison](../Validation/simulator/devices.json) includes queued values, registration, removal and device replacement. Layouts define how Unity reads data. They cannot provide a native driver for new hardware. Supply events through the input available to the Lens.

## Adapt an input source

For a private simulator test, add a [Lens extension](Interop.md) and send `LensBridge.Send("test.pad", "down")` from a Unity script. Send `"up"` on a later frame and `"disconnect"` when finished. Bind an action to `<Gamepad>/rightTrigger` to observe both the analog value and release.

```javascript
function polyExtension(topic, value) {
    if (topic !== "test.pad") return
    const api = global.PolySpecs
    if (value === "down") {
        api.setGamepad({ rightTrigger: 0.8, leftStick: [0.3, 0] })
    } else if (value === "up") {
        api.setGamepad({})
    } else if (value === "disconnect") {
        api.setGamepad(null)
    }
}
```

The standalone host accepts complete states. Send neutral values for a release and `null` for disconnect. Pausing clears injected sources. Avoid two writers on one channel. Disable the private driver before testing real input.

| Call on `global.PolySpecs` | Values |
| --- | --- |
| `setController(2, state)` | 1 for left or 2 for right. Supply `primary2DAxis`, `secondary2DAxis`, `trigger`, `grip`, selected buttons, clicks and touches. Tracking poses come from the spatial input path. |
| `setGamepad(state)` | Left and right sticks, triggers, shoulders, stick buttons, face buttons, d-pad, start and select. Use two numbers per axis pair and 0–1 for triggers. |
| `setJoystick(index, state)` | Input Manager device 1–16 with up to 28 axis values and button numbers 0–19. Set state to `null` to disconnect. |
| `setKeys(["a", "space"])` | The set of held key names. Use an empty array to release all keys. |
| `setGaze(pose)` | A Unity world position in metres and a normalized rotation in x, y, z, w order. This requires a real source or an explicit test pose. |
| `setMouse(state)` | Optional world pose, `scroll` pair, `click`, `secondaryClick` and `tertiaryClick` for spatial mouse bindings. |

## Reset a device without firing a tap

Use `InputSystem.ResetDevice(device)` to cancel actions driven by that device. For a mouse, a soft reset clears the button state and preserves position. Use `InputSystem.ResetDevice(mouse, true)` to include controls marked `dontReset`. Read the change reason in `InputSystem.onDeviceChange` if the UI needs to distinguish a soft reset from a hard reset.

Try resetting a held mouse while a gamepad is still driving a second action. The mouse action should cancel without completing a tap. The gamepad action should remain pressed. Compare the [reset sequence](../Validation/Runtime/Clients/ResetsTrial.cs) and [recorded phases](../Validation/simulator/resets.json).

When implementing a replay, keep raw device bytes separate from processed values. A stick's input processor can change the value returned by `ReadValue()`. Consume event pointers inside the callback and copy any state you need later. The [packet comparison](../Validation/simulator/packets.json) covers state edits, button bits and changes against the current device.

## Read a mouse packet

A Lens extension can call `setMouse` with a scroll pair and primary, secondary or middle button state. The standalone host sums wheel deltas delivered before the next script frame. `Input.mouseScrollDelta` reads the two axes. The legacy `Mouse ScrollWheel` axis returns one tenth of the vertical delta. The next frame reads zero unless new input arrived. A quick secondary click can have both edges in the same frame.

```js
function polyExtension(topic, value) {
    if (topic !== "test.wheel") return
    global.PolySpecs.setMouse({scroll: [0, 1], secondaryClick: true})
    global.PolySpecs.setMouse({secondaryClick: false})
}
```

Map a hand gesture to an action or send an explicit delta if the game depends on a scroll wheel. A pinch does not produce wheel ticks by itself. [Summit](../Validation/simulator/summit.json) tests wheel input in an upstream mesh editor and compares the collider it produces.

[Display](https://polyspecs.dev/bindings/unityengine/#type-display) exposes one logical display. The default standalone width is 1,280 pixels and height follows the aspect ratio. The resolution reports a nominal 60 Hz and DPI falls back to zero. These values are for game layout. To measure actual rendering cadence, use the [frame meter](Performance.md#read-the-frame-meter). Multiple monitors, moving a window and changing the device display mode are outside this mapping.

## Tune an existing rig

- **Gaze**. A gaze interactor can use head pose or a supplied gaze pose. Set target-specific dwell and auto-release times. Gaze assistance can switch divergent rays and hold the choice during selection. This does not provide eye tracking or trajectory correction.
- **Snap volumes**. Assign a trigger collider and target. Check closest-point selection with an obstacle in front. Test the disable-while-selected option. PS435 identifies incomplete volumes.
- **Grab movement**. Compare Instantaneous, Kinematic and Velocity Tracking with a moving hand. Check attach easing, smoothing, damping, throw direction and rotation. Try the same object with frame timing changes. The standalone solver approximates the physics response.
- **Distance manipulation**. With an axis bound, rotate, translate and scale an attached object. Check scroll input separately over a ScrollRect. The [manipulation trace](../Validation/simulator/manipulation.json) checks a directional control, simulated haptic routing and release. Momentum and custom transformers need separate verification.
- **Hand menus**. Bind palm anchors, menu UI and the tracking preset. Check the palm-facing threshold and the return after tracking loss. PS436 identifies incomplete settings. Compare [follow and stabilization](../Validation/simulator/follow.json) with the raw pose. The pose used to draw a displaced finger can differ from the joint used by gameplay.

## Read motion and location

In **Build and Preview → Screen and input**, enable only the sources your standalone game needs. Leave both options off for a recording that supplies its own sensor events.

| Option | Data available to scripts | What to check |
| --- | --- | --- |
| **Head motion** | Attitude, gravity, angular velocity and acceleration estimated from tracked head poses | [PS510](https://polyspecs.dev/diagnostics/#PS510). A tracking interruption can break a motion sequence. Do not treat these samples as a raw IMU stream. |
| **Location and compass** | Precise position and a north-aligned heading from the [Snap location service](https://www.developers.snap.com/spectacles/about-spectacles-features/apis/location) | [PS509](https://polyspecs.dev/diagnostics/#PS509). Check access, accuracy, startup delay and permission denial on SPECS. There is no magnetic field vector or measured heading error in degrees. |

For a command-line build, the flags are `-polyTrackedMotion true` and `-polyLocationServices true`. In an Editor script set `BuildOptions.trackedMotion` or `BuildOptions.locationServices`. The two options are independent. If the Lens also connects to the internet, review Snap’s [Transparent Permission requirements](https://www.developers.snap.com/spectacles/permission-privacy/transparent-permission) before distribution. Explain the feature before requesting location. Avoid putting coordinates in logs or exported traces.

For a game that only needs one location fix, connect a button to `Locate` on this component. Use **Input Manager (Old)** or **Both** for this example. Assign a visible indicator to **Ready**. A rejected or delayed request leaves it off. This component owns the service while it runs, so share one instance across consumers.

```csharp
using UnityEngine;

public sealed class LocationGate : MonoBehaviour
{
    public GameObject ready;
    bool pending;
    float deadline;

    void OnEnable() => ready.SetActive(false);

    public void Locate()
    {
        if (pending || !isActiveAndEnabled) return;
        ready.SetActive(false);
        if (!SystemInfo.supportsLocationService || !Input.location.isEnabledByUser) return;
        pending = true;
        deadline = Time.realtimeSinceStartup + 20f;
        Input.location.Start(20f, 10f);
    }

    void Update()
    {
        if (!pending) return;
        var state = Input.location.status;
        if (state == LocationServiceStatus.Running)
        {
            var fix = Input.location.lastData;
            if (fix.horizontalAccuracy > 0 && fix.horizontalAccuracy <= 50f)
            {
                Stop();
                ready.SetActive(true);
                return;
            }
        }
        if (state == LocationServiceStatus.Failed || Time.realtimeSinceStartup >= deadline)
            Stop();
    }

    void OnDisable() => Stop();

    void Stop()
    {
        if (!pending) return;
        pending = false;
        Input.location.Stop();
    }
}
```

With the Input System, check the device’s `current` property, enable it with `InputSystem.EnableDevice` and stop sampling when the last consumer exits. To compare the same motion on a desktop and a Lens, use `ReadUnprocessedValue()` in device coordinates. With `InputSystem.settings.compensateForScreenOrientation` enabled, `ReadValue()` rotates the reading for the active screen. A landscape panel and a desktop window can return different values for the same event.

The [device layout test](../Validation/simulator/devices.json) checks both readings for accelerometer, gyroscope, gravity, linear acceleration and attitude events. The [sensor comparison](../Validation/simulator/sextant.json) also tests switching compensation on and off. The [Unity Remote comparison](../Validation/simulator/quiver.json) supplies device messages in memory. Neither run measures a live GPS fix, remote connection or physical sensor accuracy.

## Test haptics and a Bluetooth gamepad

Keep **Bluetooth gamepad** off for distribution. In a private standalone build choose the option in Build and Preview, set `BuildOptions.bluetoothGamepad`, or pass `-polyBluetoothGamepad true`. This requests experimental Lens APIs and emits PS313. The adapter uses Snap’s [GameControllerModule](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.GameControllerModule.html) and [GameControllerSession](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.GameControllerSession.html) to register a separate Input System gamepad for each controller reported by the session. For local multiplayer, read actions from each player’s `PlayerInput`. Reading `Gamepad.current` for both players can give control of both to the same person.

Enable extra devices only for games that use them. Both options require **Bluetooth gamepad** and a controller that advertises the capability.

| Build and Preview | Editor script | Command line | Input System devices |
| --- | --- | --- | --- |
| Gamepad motion | `BuildOptions.bluetoothMotion` | `-polyBluetoothMotion true` | A gyroscope and accelerometer for the controller. Enable the sensors before reading them. |
| Gamepad touchpad | `BuildOptions.bluetoothTouchpad` | `-polyBluetoothTouchpad true` | A separate touchscreen. Touch positions map to the game screen, with the origin at the lower left. |

Test the [join and leave sequence](Multiplayer.md) in Lens Studio with simulated input. On SPECS, pair the pads you plan to use. Hold a stick on one pad while disconnecting the other. The remaining player should keep moving. Reconnect and check the player assignments, optional sensors and rumble. The Simulator cannot confirm how many physical pads can connect at once.

`HapticImpulsePlayer` and `SimpleHapticFeedback` can route to a compatible extension. Set `polyExtension.haptic = function(side, amplitude, duration, frequency) { ... }` and return `true` only if the output accepted the request. Duration is in seconds. This callback takes priority over pad rumble. A dual-motor pad approximates frequency and cannot address each hand separately. Rumble requests are bounded to five seconds. Hand tracking alone has no actuator. Use a visible hover and press response even when testing haptics.
