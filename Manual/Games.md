# Play a two-handed game

Pinch one stick to move a player and the other to control an opponent. You can try both hands in Football, follow a scene change in Maze, or use the same layout for your own Unity game.

## Choose a layout

1. Open a copy of your project in **Unity 6.7 LTS** and [install the PolySpecs bridge](Install.md). Check that each control works in Unity first.
2. Open **Tools / PolySpecs / Build and Preview**. Choose **Standalone game** and enable **Game view on screen** under **Screen and input**.
3. Start with **Screen controls → Adaptive**. Leave **Screen keys** empty. Use **Analyze**, resolve build errors and choose **Build SPK**.
4. [Open Lens Studio](Device.md) and look below the game screen. Pinch the center of a stick. While holding the pinch, move to steer. Open your hand to stop. Either hand can take a free stick. Crossing your hands keeps each stick with its original grip.

| Layout | Use it for | Try this |
| --- | --- | --- |
| Adaptive | Games that change action maps | Walk with one stick, then open a menu and click with the other hand. |
| Dual Stick | Separate WASD and arrow controls or two analog sticks | Drag the left stick up and the right one down. |
| Movement | One player and a separate pointer | Pinch with the left hand to move and the right to click. |
| Driving | Steering, gas and brake | [Drive a car](Multiplayer.md#drive-two-cars) with one pinch. |
| Pointer Only | A board or touch UI | Pinch over the game with either hand. |

If Adaptive shows only one stick, check your bindings. Two alternative bindings on **one action** usually mean one player. Independent actions with opposing keys in each group can request two sticks. Direct reads like `Keyboard.current.wKey.isPressed` can also reveal controls as the game runs. A binding picker that scans most of the keyboard is ignored. Set **Dual Stick** explicitly to keep both controls available from the start.

For a batch build, pass `-polyControls DualStick`. For an [Editor export](Projects.md), set the same option in C#.

```csharp
var options = new PolySpecs.Editor.BuildOptions
{
    gameView = true,
    screenControls = PolySpecs.Editor.ScreenControls.DualStick,
    includeBuildScenes = true
};
```

The two sticks feed the left and right sticks of **one logical gamepad**. They can also supply two keyboard groups. Games that require two separate devices need [device pairing](Rebinding.md). A held stick can follow a compatible screen through a scene load. Release and pinch again after the screen changes size. Submit buttons need a new press after a scene change.

## Try Unity Playground

Download [Unity Playground](https://github.com/Unity-Technologies/UnityPlayground/tree/1784663d1790de7015b3adaa29e57c3276a8f19d) separately. Use the examples under `Assets/UnityTechnologies/Playground/Examples`. Install the Input System, 2D Sprite and 2D Tilemap packages. The test used **Input System Package (New)** under **Active Input Handling**. The [pinned source list](../Validation/playthrough.lock.json) covers all 91 C# files and seven scenes in this import. Those files match upstream.

| Scene to open | Hand controls | What to check |
| --- | --- | --- |
| Football | Move both sticks independently | Win at three goals. Check that the ball resets after each point. |
| Adventure | Move with the stick | Collect three stars and reach the win panel. |
| Defender | Aim with the stick and hold Space | Hit three targets. Check the score as shots leave the cannon. |
| Lander | Steer with the stick and thrust with Space | Slow down before landing and check the win panel. |
| MazeLevel0 | Move with the stick | Collect coins, cross into the next maze and reach the exit. |
| Roguelike | Walk into items and trade | Check inventory changes, then unlock the door and collect the treasure. |

For **MazeLevel0**, include **MazeLevel1** in the build. Export the other games individually. For a missing action button, enter its Unity KeyCode name in **Screen keys**, such as `Space`. This replaces automatic button selection. You can specify up to six keys.

## Compare the runs

Choose a game to inspect the recorded inputs and the difference between Unity and Lens Studio. Each point is a checkpoint. The time between points can vary.

**Separate games** loads the games one after another in one Unity Play Mode session. Each game starts in a fresh signed Lens. **All seven levels** starts in an empty scene and loads the games in sequence in one Unity 6.7 macOS player and one signed Lens. Both runs use the same input plan. The Lens receives hand rays at a fixed simulation rate of 30 Hz.

The continuous run preserves the player’s opening clock and scene schedule. It supplies no expected poses or scores to the Lens. In Defender, the separate Editor run has three points at checkpoint four. The player has two. Each Lens matches its corresponding reference. Use the same launch path when investigating a mismatch.

Try **Roguelike** and select **Adventurer**. The [separate Lens](../Validation/simulator/merchant.json) agrees on the trade, the door and the treasure. Four of 14 position checks exceed 4 cm. Loading other scenes first in Unity can change the order of contacts during a collision. In **All seven levels**, both sides load the preceding games and all 14 position checks pass. For a reproduction, record the scenes loaded before the collision along with the clock and input events.

[Check the input plan](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Fixtures/playthrough.json) and [inspect the continuous run](../Validation/simulator/sequence.json). The comparison checks the active scene, score, win and loss panels and relevant object counts. It also checks each watched object’s position within **4 cm** and angle within **0.25°**. In a 2D game the distance is measured in Unity world units, with one unit treated as one metre.

The frame rate uses elapsed time between actual Simulator callbacks. Separate runs exclude five startup ticks. The continuous run includes the first interval. Both include level changes and stalls. The p95 is the time at or below which 95% of intervals finished. Compare it with **33.3 ms** for 30 fps. This measures the instrumented Simulator run. Verify tracking, appearance and sustained performance [on glasses](Device.md#record-useful-evidence).

## Try PaddleGameSO

Use a separate copy of [Unity’s ScriptableObject demo](https://github.com/UnityTechnologies/PaddleGameSO/tree/1cf25681333058c27468c1c2eb49591e7d72ef9f). The reference uses the Unity 6.7 macOS player. Both targets use the same migrated project.

1. Allow Unity to upgrade `Ball.cs` and `Paddle.cs`. Regenerate `PaddleBallControls.cs` from its Input Actions asset. The test used **Both** under **Active Input Handling**.
2. Keep Editor tooling out of player builds. In this revision that includes the Editor assembly and three assembly references in Editor folders, plus Editor-only calls in `AudioSourceController.cs` and `ButtonSelectionBinder.cs`. In the test project we added an Editor-only assembly under `Assets/Core/EventChannels/Editor` and referenced it from the Editor folders in `RuntimeSets`, `SceneManagement` and `TutorialInfo/Scripts`. The 12 scene files match upstream.
3. Open `Assets/Scenes/Bootloader_Scene.unity`. Enable **Include build scenes** with the bootloader first, followed by **Classic**, **Hockey** and **Foosball**. Export at 16:9 with Adaptive controls.
4. Choose **Play**, then **Classic**. Move the paddles in opposite directions. Pause and check that the ball and paddles stop. Resume and play to five points. Press **R** to restart, then pause and quit to the menu.
5. Start **Hockey** and **Foosball** in turn. Try both paddles, pause and resume, score a goal and return to the menu. Check both digits on the score display.

Before judging the graphics, [bake the Visual Effect Graphs](Projects.md#capture-effects) and check text in Unity. The recorded build reports two graphs without a visible frame cache and a static Roboto font that Unity’s Advanced Text Generator could not shape. The score test checks the strings and vertex counts. It cannot certify the glyph shapes or menu styling.

Compare the [ordinary run](../Validation/simulator/matchroom.json) with the [controlled run](../Validation/simulator/matchclock.json). Both compare the first goal in Hockey and Foosball and the full winning sequence in Classic. The ordinary run keeps game time moving through the menu transition. A faster load can give the ball extra physics steps before the first input. Even two Unity runs can produce different scores.

For repeatable comparisons, pause scaled time when requesting the level and restore it after activation. Let the loading UI use unscaled time. The controlled replay starts its input coroutine on the first Update, matching the Unity player, then applies the same controls and checks the scaled and fixed clocks. It allows 1 mm of position error on each axis and 10 microseconds of clock error. Use the ordinary run to assess behavior without that loading policy.

## Choose when to read input

Use Unity’s [InputSettings.UpdateMode](https://docs.unity3d.com/Packages/com.unity.inputsystem@6.7/api/UnityEngine.InputSystem.InputSettings.UpdateMode.html) for the code that reads your actions.

| Mode | Where to read | What happens to a short press |
| --- | --- | --- |
| Dynamic | `Update` | The Input System processes queued events after the frame’s physics steps and before Update. |
| Fixed | `FixedUpdate` | Each physics step consumes eligible events. A press and release can both reach one step. |
| Manual | After `InputSystem.Update()` | The queue waits for the explicit call. Polling the same control again does not drain it. |

Press and release can both occur between updates. Check the press and release edges separately. Events shorter than the Lens sampling interval can still be missed. For a paused menu, use Dynamic or keep a manual input loop running. Physics steps stop when `Time.timeScale` reaches zero.

For a recorded regression, [capture the input events](InputRecording.md) and log the scene, score and pose at the first point where the runs differ. Check for scripts that use scaled time during pause. Run the same test after loading a level or reconnecting a controller.

## Record a fixed simulation rate

Use `Time.captureDeltaTimeRational` for a deterministic frame duration such as 30,000/1,001 Hz. Change `Time.fixedDeltaTime` separately if the physics loop needs a different rate. Restore both settings after recording. An explicit fixed step stays in effect when another scene becomes active.

```csharp
using UnityEngine;
using Unity.IntegerTime;

public sealed class CaptureClock : MonoBehaviour
{
    RationalTime previous;

    void OnEnable()
    {
        previous = Time.captureDeltaTimeRational;
        var rate = new RationalTime.TicksPerSecond(30000, 1001);
        Time.captureDeltaTimeRational = new RationalTime(1, rate);
    }

    void OnDisable()
    {
        Time.captureDeltaTimeRational = previous;
    }
}
```

`Time.timeAsRational` reports a count and rate. Convert to a common rate before adding or subtracting two values. Fractional time scales can produce a zero increment on a coarse clock. For slow motion, choose a finer rate with more ticks per frame.

The [clock test](../Validation/simulator/duration.json) compares 2,176 values from 63 checks, including integer words, float bit patterns, time scaling, rate changes and fixed updates. All matched the Unity 6.7 player. A fixed game clock can advance by one simulated second while much more time passes on the device. Use [elapsed frame intervals](Performance.md) for performance.
