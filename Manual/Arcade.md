# PolySpecs Arcade

Open 22 editable scenes in one Unity project. All three PolySpecs packages are included. Unity downloads its dependencies the first time you open the project.

## Open the project

1. Download the **polyspecs-arcade** ZIP from [GitHub Releases](https://github.com/sherbondy/unity-polyspecs/releases/latest). Extract it into a new folder. In **Unity Hub / Add project from disk**, select **PolySpecsArcade**, the folder containing `Assets`, `Packages` and `ProjectSettings`.
2. Open it with **Unity 6.7 LTS (6000.7.1f1)**. Allow package resolution and shader import to finish. Enable the Input System and restart if prompted.
3. Open **Assets / PolySpecs Arcade / Orbit Foundry / Orbit Foundry.unity**. Enter Play Mode. Choose **Tools / PolySpecs / XR / Hands Simulator**, enable the right hand and drag to aim. Pinch a planet and release it in a matching ring.

## Run in Lens Studio

Install Node.js 22.12+ and Lens Studio 5.25.2 on an Apple silicon Mac. Exit Play Mode, choose **Tools / PolySpecs / Build and Preview** and select **Standalone game**. Run **Analyze**, then **Build SPK**. Choose **Open Lens Studio** and start the SPECS 27 simulator. See [Your first Lens](Start.md) for screenshots and device setup.

## Choose your next scene

Open another folder under **Assets / PolySpecs Arcade**. To generate a fresh copy, use **Tools / PolySpecs / Samples**.

| Try | Learn |
| --- | --- |
| [Hand Lab](https://polyspecs.dev/samples/hand-lab/) | Poke a button and inspect individual finger joints. |
| [Updraft](Controls.md#fly-updraft) | Turn a dial and move a slider with separate hands. |
| [Lightwell](Lightwell.md) | Turn paths by ray or fingertip until the sun powers all three stars. |
| [Echo Keys](Audio.md#play-echo-keys) | Listen to a phrase, repeat it by ray or poke and watch the live spectrum. |
| [Wind Chimes](Cloth.md#play-wind-chimes) | Steer a silk ribbon through three rings with rays or a direct poke. Use Simulator for the native cloth solver. |
| [Stride Sync](Humanoid.md) | Launch both walkers with a pinch or poke. Match the finish times within 200 ms. |
| [Breakwater](Terrain.md#play-breakwater) | Shape terrain and keep focus on a control after release. |
| [Ferry Desk](Forms.md) | Enter a name, scroll a list and issue a ticket with UI Toolkit. |
| [Glasswing](Touch.md) | Drag two lights with simultaneous touch input. |
| [Field Notes](Cameras.md#play-field-notes) | Render a live viewfinder and capture a still image. |

## Add a tracked tabletop

[Tide Bell](Tabletop.md) is an optional sample in the Arcade package. Install **AR Foundation 6.7.1**, then use Package Manager to import **PolySpecs Arcade → Samples → Tide Bell**. In **Tools / PolySpecs / Samples / Tide Bell**, choose **Practice board** for the Editor or **Tracked tabletop** to place a boat course on a real plane.

[Check supported features](Compatibility.md) before adapting a scene. The [MIT license](https://polyspecs.dev/license/) covers PolySpecs and its original samples.
