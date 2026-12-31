# Vehicles and split screens

Drive two cars on one screen, then try a lobby that adds a camera as each player joins. Both use the game's own C# controls. A split screen divides the Unity game surface. It leaves the wearer's view of the room alone.

For two sticks on the same panel, see [two-handed games](Games.md).

## Drive two cars

1. Start with a Unity 6.7 LTS URP project. In **Window / Package Manager**, install **Cinemachine** and open its **Samples** tab. Import **3D Samples** and open **SplitScreenCar**. The [capture manifest](../Validation/camera-projects.json) lists the tested versions and scene hashes.
2. Enter Play Mode. Close the help panel and check that each player has a separate camera. Note which brake controls each car. Stop Play Mode.
3. In **Tools / PolySpecs / Build and Preview**, choose **Standalone game** and **Game view on screen**. Keep native libraries enabled with **Adaptive** or **PhysX** for 3D physics. Add these IDs under [Additional source packages](Packages.md#choose-additional-source-packages).

```text
com.unity.cinemachine
com.unity.splines
```

4. Run **Analyze**. Look at the shader and component warnings. Build the SPK and open the project in Lens Studio. Use the SPECS Simulator first. On glasses, select **Preview Lens** and pinch **Close**.
5. Pinch below the middle on the left and drag up to accelerate the red car. Drag sideways to turn. Release and press **space** below the screen to brake. Use the right side for the blue car and **M1** to brake it. The control regions are side by side even though the camera views are stacked.
6. Use both hands, then lower one. Only its car should lose throttle. If either input sticks, compare the [control trace](../Validation/simulator/drive.json) with the [input setup](Input.md#steer-and-press-at-the-same-time).

## Join a local game

Use Unity’s [PlayerInputManager](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/manual/player-input-manager-component.html) when a button, an action or a call from your lobby should create a player. For a small working example, import **Input System → Samples → Simple Multiplayer** and open `SimpleMultiplayerDemo`.

1. Join with two gamepads. Trigger the first player’s teleport and make sure the second stays put.
2. Call `DisableJoining()`. A third gamepad should leave the player count unchanged. Call `EnableJoining()` and try again.
3. Remove the middle player, then rejoin. Resolve the returning player by device or `playerIndex`. A position in `PlayerInput.all` can change when someone leaves.
4. Call `DeactivateInput()` on one player. Check that the other players still respond, then call `ActivateInput()` and check again.

The [three-player recording](../Validation/simulator/tandem.json) uses three virtual gamepads. See the [C# driver](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Tandem/Runtime/TandemTrial.cs) for the join, leave and trigger sequence. Pairing several physical controllers with one pair of glasses needs a separate hardware check.

### Configure a lobby

- Give the player prefab a **Player Input**, a default action map and a **Camera**. Set the camera reference on **Player Input**. Resolve actions on the joined player's own action asset.
- Assign the prefab on **Player Input Manager**. Choose the join behavior, enable **Split Screen** and set the player limit. To keep a score strip free, set the split screen area. Use a fixed number of screens if players should keep their slots when someone leaves.
- For a manual join, pick **Join Players Manually** and pass the device that triggered the lobby action. Check for a failed join before showing a new HUD. The example below expects the manager in the Inspector.

```csharp
using UnityEngine;
using UnityEngine.InputSystem;

public sealed class Lobby : MonoBehaviour
{
    [SerializeField] PlayerInputManager manager;

    public void Join(InputAction.CallbackContext context)
    {
        if (!context.performed || !manager.joiningEnabled) return;
        var device = context.control.device;
        if (PlayerInput.FindFirstPairedToDevice(device) != null) return;
        var player = manager.JoinPlayer(pairWithDevice: device);
        if (player != null) Debug.Log(player.playerIndex);
    }
}
```

The [join replay](../Validation/simulator/crew.json) uses two virtual gamepads and a keyboard with a mouse. It checks player slots, per-device input, HUD visibility, camera layout and leaving the game against Unity Play Mode. A hand ray is a pointer. It does not create a physical gamepad. The experimental [Bluetooth input](Input.md#test-haptics-and-a-bluetooth-gamepad) registers the gamepads reported by SPECS as separate devices. Test the number of controllers you need on the glasses. Use one active UI EventSystem or test independent per-player EventSystems through [Play to Lens](Player.md).

## Compare camera views

Each [Camera.rect](https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/camera/rect) gives the lower left corner, width and height in fractions of the game screen. Follow the colored samples below to see which camera drew a point, then inspect a Cinemachine scene at the same frame in Unity and the Simulator.

The [viewport check](../Validation/simulator/windows.json) samples an 8 × 4 grid in eight layouts. A camera with higher depth draws later. At a vertical divider the right viewport owns the boundary. At a horizontal divider the upper one does. A screen-space overlay can cover all windows. A view with a target texture goes to [that texture](Cameras.md) instead.

The [sky check](../Validation/simulator/sky.json) compares 250 RGB samples across ten settings. The exporter captures a static environment in six directions. The background follows the camera's rotation and projection. Translation alone should leave it still. Check seams, fine detail and animated sky materials separately.

### Read the camera comparison

The test samples frames 2, 30 and 60 without gameplay input. A camera counts as selected if its name, Cinemachine channel mask, active virtual camera and projection type agree. A matching view also needs position within 1 cm, rotation and field of view within 0.25°, orthographic size and clip distances within 0.01 Unity units and aspect and viewport coordinates within 0.0001. An image readback checks for visible content. It cannot establish identical lighting, materials or motion between frames.

**Independent scenes.** The Simulator selected the same camera as the Unity Editor in all 69 checks. Only 46 views met every tolerance. Both tests step at 30 Hz, but the elapsed time at scene load can differ. This matters for effects that start from `Time.time`. For example, [Cutscene](../Validation/simulator/cameras05.json) selected the right camera at all three frames and differed by up to 2.77° in rotation.

**Continuous player run.** The [20-level comparison](../Validation/simulator/relay.json) loads all 20 scenes in order. It uses the frame schedule from a Unity 6.7 macOS player and records enabled cameras in `Camera.allCameras` order. This matters when two cameras have the same depth.

All 69 views matched camera selection and stayed within the pose, lens and viewport limits. The largest position and rotation differences were 3.91 mm and 0.035°. All 60 image samples contained visible content. Check the update phase and Rigidbody interpolation when following a moving target.

For a motion test, open **CameraMagnets**. Close the help panel and toggle each of the four controls. The character should stay put. Leave all four on. Drag right from the lower left part of the game while pressing the lower right to jump. Check the camera as the character passes through the colored regions. See the [control and movement replay](../Validation/simulator/magnets.json).

## Set up a vehicle

Use a dynamic Rigidbody for the chassis. Place [WheelCollider](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/WheelCollider.html) components on child objects. Give the chassis its own collider. Keep the visible wheel meshes separate from the suspension mounts.

```csharp
using UnityEngine;

public sealed class DriveWheel : MonoBehaviour
{
    [SerializeField] WheelCollider wheel;
    [SerializeField] Transform visual;
    public float throttle, brake, steering;

    void FixedUpdate()
    {
        wheel.motorTorque = throttle * 450f;
        wheel.brakeTorque = brake * 1500f;
        wheel.steerAngle = steering * 25f;
    }

    void LateUpdate()
    {
        wheel.GetWorldPose(out var position, out var rotation);
        visual.SetPositionAndRotation(position, rotation);
    }
}
```

Feed normalized actions into the public fields. Apply drive torque only to driven wheels and steering only to steering wheels. Check ground contact with `GetGroundHit` before reading force and slip.

PolySpecs selects the PhysX vehicle library for builds that use wheels. PS371 means that native physics is disabled or the compact backend is selected. A vehicle can have up to 20 wheels. The suspension, sprung masses and tire curves use the authored settings. The force response is an approximation. A [controlled drive](../Validation/simulator/axle.json) compares acceleration, turning, braking, contacts and 60 traction cases with Unity. Check your own wheel scale, road, grip and stopping distance before tuning a game for glasses. For a side-scrolling 2D vehicle, use [WheelJoint2D](Physics.md#wire-a-wheel-motor).

### Check wheel behavior separately from camera tracking

In the [60-frame Roadster comparison](../Validation/observations/roadster.json), both chassis stayed within 10 mm of the Unity player. All 240 ground-contact flags matched. Wheel speed differed by 22.8 rpm on average and by up to 245.3 rpm. Suspension force and tire slip also differed. The camera test above can pass while a vehicle still handles differently.

For a driving game, compare the wheels at the same fixed steps. Start with throttle, braking and steering, then check contact and sprung mass. Finally plot rpm, slip and braking distance. Check these values before using a wheel speed threshold to trigger a gear change or a skid effect.
