# Multi-touch input

Give each hand its own drag, tap or press on a Unity game screen. Glasswing uses Unity’s Enhanced Touch API to steer a butterfly. It also works with a single mouse or a sequence of one-handed pinches.

![Two wing lights and their target flowers on the game texture captured in Lens Studio Simulator](../docs/public/images/wing-start.jpg)

## Run Glasswing

1. [Open the Arcade project](Arcade.md). Load `Assets/PolySpecs Arcade/Glasswing/Glasswing.unity`. Set the Game view to 16:10 for the same framing as the Lens.
2. Press Play. Drag the mint light to the left flower and let go. It snaps to the center when you release close enough. Repeat with the coral light and watch the first star fill.
3. In **Tools → PolySpecs → Build and Preview**, analyze the active scene. Export a standalone Lens. Keep the display settings on automatic to use the values on the camera.
4. In Lens Studio, open the generated project. Use a press and drag in Preview or test with a tracked hand. For simultaneous drags, move both hands to the panel and pinch once on each side. You can also slide two index fingertips across the panel.
5. Pull a held hand out of tracking. The interrupted light should return to its position before that drag. Complete all five pairs, then press **Again**. Canceling that press leaves the score intact.

A successful pair needs both lights inside their targets for 0.42 seconds. Release the first light near the center if you need that hand to reach the second one. Watch the dotted trail to find the next target.

![A completed flight in the Simulator with all five stars lit](../docs/public/images/wing-win.jpg)

## Place the screen

Choose the main orthographic camera. Select **Add Component → PolySpecs → Game Screen**. The `PolyScreen` component changes the exported panel without changing the camera’s orthographic size, player speed or physics units.

| Setting | Glasswing | What to check |
| --- | --- | --- |
| Aspect Ratio | 1.6 | Width divided by height. Match the Game view to compare positions. |
| Width Meters | 0.30 | At this aspect the panel is 18.75 cm tall. |
| Distance Meters | 0.56 | Measured along the forward axis. Pick a depth that the player can reach comfortably. |
| Allow Poke | On | Accept the index tip at the panel surface when the build also allows poke. |
| Pointer Only | On | With adaptive controls, keep both hands available for touches. Leave this off to detect movement controls. |

Set the width to zero for [automatic sizing](Panels.md#put-the-panel-within-reach). For an explicit size, use a width of 0.1 to 3 meters, distance of 0.25 to 5 meters and aspect of 0.1 to 10. A nonzero `BuildOptions.screenWidth`, `screenDistance` or `displayAspect` overrides that field across the build. A forced Movement or Pointer Only control profile wins over adaptive detection. Poke requires permission from both the build and the scene.

One active main camera drives the display. Remove its target texture and keep `PolyVolume` off the scene. Use [world-space interaction](Input.md) for objects in the room. An ordinary orthographic scene still gets an automatic [game screen](Panels.md) without this component. Changes to the authored screen take effect on export or a new live snapshot.

## Set the gesture scale

An XRI gesture can measure travel in physical units. Two game screens with the same pixel dimensions can cross a drag threshold at different distances. In **Build and Preview**, leave **Viewport DPI** at zero to use the display provider. To compare a recording, match the source resolution and set the same positive density with this field, `BuildOptions.viewportDpi` or `-polyViewportDpi`. Check `Screen.dpi` at startup.

- [Lodestar](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Lodestar/Runtime/LodestarTrial.cs) follows a touchscreen gesture through XRI controller values and ray poses. Try a short tap and a longer move. Lift one finger and verify the remaining pointer.
- [Slideway](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Slideway/Runtime/SlidewayTrial.cs) tests a horizontal page swipe over child controls. Repeat vertically to check scrolling, then tap a child without swiping.

Viewport DPI sets the logical game screen density. Use [hand tracking](Hands.md#where-the-ray-starts) to diagnose a displaced fingertip or beam origin.

## Keep a drag attached to one finger

Enable Enhanced Touch while the script is active. Store the `touchId` from the press. A finger is a reusable device slot. An index in `activeTouches` can change when another contact ends. Neither is a stable identifier for a drag.

```csharp
using UnityEngine;
using UnityEngine.InputSystem.EnhancedTouch;
using Contact = UnityEngine.InputSystem.EnhancedTouch.Touch;
using Phase = UnityEngine.InputSystem.TouchPhase;

public sealed class DragLight : MonoBehaviour
{
    public Camera view;
    int owner;
    Vector3 origin;

    void OnEnable() => EnhancedTouchSupport.Enable();

    void OnDisable()
    {
        if (owner != 0) transform.position = origin;
        owner = 0;
        EnhancedTouchSupport.Disable();
    }

    void Update()
    {
        foreach (var t in Contact.activeTouches)
        {
            var p = view.ScreenToWorldPoint(
                new Vector3(t.screenPosition.x, t.screenPosition.y, 0));
            p.z = transform.position.z;
            if (owner == 0 && t.began &&
                Vector3.Distance(p, transform.position) < 0.5f)
            {
                owner = t.touchId;
                origin = transform.position;
            }
            if (owner != t.touchId) continue;
            transform.position = t.phase == Phase.Canceled ? origin : p;
            if (t.ended) owner = 0;
        }
    }
}
```

Attach this to a sprite facing a camera that looks along the world Z axis. Assign **View**. Use the **Glasswing** script for a complete two-owner example with mouse fallback, cancellation, snap, hover, restart and focus handling. Call `Disable` once per `Enable`. When the last subscriber disables support, the bridge clears the finger history.

## Run the Unity Touch Samples

The [Unity Input System release](https://github.com/Unity-Technologies/InputSystem/releases/tag/1.20.2) includes `TouchSamples-1.20.2.unitypackage`. Import the sample into a separate project so it can own the build scene list. The five scenes share a menu and use a custom C# binding composite.

1. Use Unity 6.7 LTS with Input System, uGUI, Cinemachine and Splines installed. Choose **Input System Package (New)** under **Active Input Handling**. Reopen the Editor if prompted.
2. In the active build profile, enable only **Menu**, **Drawing**, **Rolling**, **Swiping** and **Tapping**, in that order. Open **Menu** and check the four buttons in Play Mode.
3. Open **Tools / PolySpecs / Build and Preview**. Select **Standalone game**, enable **Include build scenes** and **Game view on screen**. Set **Screen aspect** to **1.777778** for 16:9. Keep adaptive movement enabled for Rolling.
4. Add `com.unity.cinemachine` and `com.unity.splines` on separate lines under [Additional source packages](Packages.md#choose-additional-source-packages). This runs the camera code in the installed C# assemblies.
5. Analyze, build and open the Lens Studio project. Pinch to choose a game. Use the control in the upper left to return after each round.

| Scene | Try this | Look for |
| --- | --- | --- |
| Drawing | Pinch and drag diagonally, then let go. | The stroke stays visible when the brush disappears. |
| Rolling | Push the movement pad forward. Pinch with your other hand to jump. | The ball leaves the ground, then lands on the descending track. |
| Swiping | Swipe a falling object toward the matching bin. Release before the bin. | The object disappears and the score increases by one. |
| Tapping | Tap the target as the timing ring reaches it. | The score increases and releasing clears the press. |

The [five-scene replay](../Validation/simulator/contact.json) compares 31 checks and 39 readings in Play Mode and the Simulator. The Editor supplies touch and keyboard events. The [Play Mode test](../Validation/PlayMode/ContactChecks.cs) seeds the random generator before opening Swiping and restores the original state after the run. When testing manually, watch for another object landing in the gutter. It subtracts a point even if your swipe succeeds. The Lens receives two scripted hand rays. The drawing test also reads the result back from the render target. See the [source file checks](../Validation/touch-samples.json) for the exact sample inputs.

### Inspect the replay

These short windows exclude scene loads. Each interval comes from the Simulator clock while the replay supplies the game with a fixed simulation step. The timing includes the test code. Use a [longer device run](Performance.md#time-ten-minutes-on-glasses) for a sustained frame rate.

## Identify the sending hand

Call [SpatialInput.TryGetSource](https://polyspecs.dev/api/spatialinput/#TryGetSource) for each active contact. The result tells you which ray to use with a 3D object. Keep the touch ID for the lifetime of a drag. The Input System can assign a different finger index when the next press begins.

```csharp
foreach (var touch in UnityEngine.InputSystem.EnhancedTouch.Touch.activeTouches)
{
    if (!PolySpecs.SpatialInput.TryGetSource(touch, out var source)) continue;
    var pointer = PolySpecs.SpatialInput.Get(source);
    if (pointer.Tracked) Debug.DrawRay(pointer.Ray.origin, pointer.Ray.direction);
}
```

Enable Enhanced Touch as in the example above. In Play to Lens, turn on **Virtual touchscreen**. Touch, Left and Right are the three PolySpecs sources. The method returns false for expired records, other touchscreens and extra display touches. For an example that uses the ray with several controls at once, see [PICO Spatial UI](Projects.md#pico-spatial-ui).

## Replay a touch

The recording below comes from Unity Play Mode with Input System 1.14.2. Step through **Tap in one frame**. The raw press and release happen in one update. The active touch shows Began, then Ended on the next update. Under **Reuse a finger**, ID 8 uses the same slot as ID 7. The labels use screen pixels and the plot shows the part of the screen used in the test.

The [Unity recording](../Validation/Fixtures/touches/reference.json) has 29 updates. The [Simulator comparison](../Validation/simulator/touches.json) checks 3,980 values, including 105 action callbacks. It uses scripted samples at recorded times, so the comparison measures input semantics. Tracking accuracy and response time need separate device checks.

## Choose the API for your project

| API | Use | Details |
| --- | --- | --- |
| `EnhancedTouch.Touch.activeTouches` | Per-contact gestures in Update | Read positive lifetime IDs, screen positions, deltas, phases, tap data and history. A canceled touch has `ended` set. Inspect `phase` before committing a drop. |
| `Touch.onFingerDown`, `onFingerMove`, `onFingerUp` | Observe changes | Read `finger.currentTouch` during the callback. Copy values you want to keep. History holds up to 64 records per finger. |
| `Touchscreen.current` | Low-level controls | One primary control and ten physical slots. A released control can keep its last position. Use `press.isPressed` to test contact. |
| `InputAction` | Events from existing bindings | Try a Pass Through action bound to `<Touchscreen>/touch*` for individual changes. `<Touchscreen>/touch*/press` with Button combines holds. A Value action can keep its original driving control. |
| `UnityEngine.Input` | Legacy code | Use `touchCount`, `GetTouch(i)`, `touches` and `fingerId`. A finger ID can be reused. Get the terminal phase before discarding a drag. |
| `SpatialInput` or XRI | Handedness, ray and joint data | Use these when the identity of the hand matters. Contact ordering does not encode left or right. |

See Unity’s [Touch guide](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/touch-introduction.html) for how the two Input System APIs differ. Test your specific bindings. The event-level path targets simple single touch bindings without processors or interactions. Other action combinations use the frame sampler and can miss a sub-frame edge. Legacy input exposes the most recent state for each slot per update. Prefer Enhanced Touch for short taps.

## Test with Play to Lens

Turn on **Virtual touchscreen** in [Play to Lens](Player.md). Start the paired host and enter Play Mode. The Editor creates `PolySpecsTouchscreen` and feeds it normalized screen positions scaled to the Game view. An active physical mouse or an existing XR input module can also drive interactions. Check for duplicate callbacks before enabling several paths.

The [live Glasswing recording](../Validation/live-wing.json) follows five matches and a restart across 28 steps on loopback. Lens Studio supplies two projected rays, then index tips whose rays miss. Unity reads the input with the regular game script. The native Simulator checks the two light transforms returned by the Editor. No additional snapshots were needed during play.

The virtual screen projects each pointer through the game camera. A panel pointer carries aim in game coordinates. For skeletons and joint poses in the room, use a spatial scene without a game screen.

Use `PlayToLens.TouchCount` from an Editor script to see how many contacts the host has sent. It can change before the next player input update. Disconnect or disable the option to remove the virtual device. This option is off by default and does not synthesize operating system mouse clicks.

## Feed a reproducible test

A trusted [Lens extension](Interop.md) can use `global.PolySpecs.touch` to drive the game manually. Reserve an integer source ID for each concurrent contact. Keep the ID for its entire lifetime and end it explicitly.

```javascript
// Run on separate frames in the extension.
global.PolySpecs.touch(40, 0.28, 0.52, 'down')
global.PolySpecs.touch(40, 0.18, 0.65, 'move')
global.PolySpecs.touch(40, 0.18, 0.65, 'up')
```

The normalized camera coordinates start at the lower left. Use `cancel` for an interrupted drag. The source ID is local to the injection API. Unity assigns its own touch ID. Native Lens touch events are converted separately from their screen-space convention.

### Aim at a point on the game screen

For a camera game displayed on a panel, call `gameToScreen` on the frame that sends the touch. It projects the current game viewport into the Lens camera. Both arguments are normalized with a lower-left origin. The result is `null` when there is no panel or the point is outside the camera view.

```javascript
function contact(id, u, v, phase) {
    const host = global.PolySpecs
    const p = host.gameToScreen(u, v)
    if (!p) {
        if (phase !== 'down') host.touch(id, 0, 0, 'cancel')
        return false
    }
    return host.touch(id, p.x, p.y, phase)
}
```

Use the same ID on later frames while the viewer moves. The [two-control replay](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Interop/CockpitTrace.js) converts each position separately, holds a button during a stick drag and cancels a second press.

## Limits and troubleshooting

- A screen can hold ten touches. A normal pair of glasses provides two tracked hands. Hover alone creates no touch. A hand busy with movement controls may never reach a game target.
- Standalone maps positions to a 1,280-pixel-wide virtual screen. It rounds the height from the scene aspect. Scale positions through the camera or use `Screen.width` and `Screen.height`.
- The bridge can combine successive moves. It does not measure physical surface pressure, a contact ellipse, stylus tilt or multiple displays. Tracking loss cancels the contact. Check cancellation even if a control reports a tap.
- For a stuck press, inspect the ID and terminal phase, then pause and resume. For a missing poke, inspect both settings and confirm that the fingertip actually reaches the panel. A direct screen contact and [an XR Poke Interactor on a world Canvas](UI.md) use separate input paths.
- The [Glasswing test](../Validation/simulator/glasswing-trace.json) projects hand rays and index tips, deliberately misses with the ray during the touch test and checks a restart. The [upstream script test](../Validation/simulator/touchlab.json) places five unchanged scripts in a small test scene. Neither demonstrates every feature of the source projects.
