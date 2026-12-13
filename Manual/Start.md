# Your first Lens

Build **Orbit Foundry**, a tabletop game where you grab planets and dock them in matching rings. Start in Unity, inspect a standalone Lens in Lens Studio and finish on SPECS. You can do the first three steps without glasses.

## 1. Prepare Unity

Use a **Universal 3D** project. The tested combination is Unity 6000.2.6f2 on Apple silicon, Lens Studio 5.25.2, the SPECS 27 preview and Node.js 22.12 or later. Install the [three Unity packages](Install.md) in order. This preview is independent of Unity and Snap.

Save any open scene. Choose **Tools / PolySpecs / Samples / Orbit Foundry**. The builder generates an editable scene and its assets. In the Hierarchy, find the main camera, the scene volume, the interaction rig and the planet objects.

![The generated Orbit Foundry scene in the Unity Editor](../docs/public/images/orbit-unity.png)

## 2. Play with a hand

Enter **Play Mode**. Open **Tools / PolySpecs / XR / Hands Simulator**. Choose **Right**, **Tracked** and **Ray**. Aim at the gold planet. The ring changes size and color over a valid target.

Pinch, move the gold planet into the middle socket and release. Blue goes on the right and coral on the left. Press **Show paths** for a visual guide. At 3 / 3, press **Reset**. Exit Play Mode before exporting.

![The simulated hand rig in the Unity Editor](../docs/public/images/hands-sim.png)

## 3. Build and inspect

Open **Tools / PolySpecs / Build and Preview**. Select **Standalone game**. Keep the default 23 MB budget. Select **Analyze**, open each diagnostic and resolve errors. Choose **Build SPK**. A successful build reports a verified signature and a byte count. An exported project alone has no verified package size.

![Build configuration and package results inside Unity](../docs/public/images/polyspecs-build.png)

Choose **Open Lens Studio** or open `Project/PolySpecs.esproj` from the output folder. Select **SPECS 27** in Preview. Drag the planets to their sockets with a mouse. Check the game state and the Logger. A mouse checks the touch path. Finger tracking requires separate testing.

![Orbit Foundry in Lens Studio after a completed round](../docs/public/images/orbit-complete.jpg)

## 4. Try the glasses

[Pair the glasses](Device.md), send the preview and place the board in front of you. Raise one hand. Look for two markers at your fingertips and a ray toward the target. Grab, release and reset. Try the right-hand V to reveal paths. Test while turning your head.

For live edits, [pair a Play to Lens host](Player.md) instead. To create your own game, [start a spatial scene](Author.md) and check [standalone support](Compatibility.md) as you introduce new components.

## If the first build fails

- **There is no PolySpecs menu.** Check compilation in the Unity Console. Confirm the local packages still exist where Package Manager expects them.
- **Unity cannot locate a tool.** Select the Lens Studio executable in Advanced settings. Set `POLYSPECS_NODE` to the absolute path of the Node executable if Unity Hub does not inherit your shell environment.
- **The screen is empty.** Verify the MainCamera tag, active root, volume scale and placement. Confirm the preview is running as SPECS 27. Check the first error in the Lens Studio Logger.
- **The package is too large.** Open Diagnostics, identify the largest contributions and follow [the build guide](Build.md).
