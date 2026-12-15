# PolySpecs Arcade

Open 19 editable scenes in one Unity project. All three PolySpecs packages are included. Unity downloads its dependencies the first time you open the project.

## Open the project

1. Extract the ZIP into a new folder. In **Unity Hub / Add project from disk**, select **PolySpecsArcade**, the folder containing `Assets`, `Packages` and `ProjectSettings`.
2. Open it with **Unity 6000.2.6f2**. Allow package resolution and shader import to finish. Enable the Input System and restart if prompted.
3. Open **Assets / PolySpecs Arcade / Orbit Foundry / Orbit Foundry.unity**. Enter Play Mode. Choose **Tools / PolySpecs / XR / Hands Simulator**, enable the right hand and drag to aim. Pinch a planet and release it in a matching ring.

## Run in Lens Studio

Install Node.js 22.12+ and Lens Studio 5.25.2 on an Apple silicon Mac. Exit Play Mode, choose **Tools / PolySpecs / Build and Preview** and select **Standalone game**. Run **Analyze**, then **Build SPK**. Choose **Open Lens Studio** and start the SPECS 27 simulator. See [Your first Lens](https://polyspecs.dev/start/) for screenshots and device setup.

## Choose your next scene

Open another folder under **Assets / PolySpecs Arcade**. To generate a fresh copy, use **Tools / PolySpecs / Samples**.

| Try | Learn |
| --- | --- |
| [Hand Lab](https://polyspecs.dev/samples/hand-lab/) | Poke a button and inspect individual finger joints. |
| [Updraft](https://polyspecs.dev/controls/#fly-updraft) | Turn a dial and move a slider with separate hands. |
| [Stride Sync](https://polyspecs.dev/humanoid/) | Launch both walkers with a pinch or poke. Match the finish times within 200 ms. |
| [Breakwater](https://polyspecs.dev/terrain/#play-breakwater) | Shape terrain and keep focus on a control after release. |
| [Ferry Desk](https://polyspecs.dev/forms/) | Enter a name, scroll a list and issue a ticket with UI Toolkit. |
| [Glasswing](https://polyspecs.dev/touch/) | Drag two lights with simultaneous touch input. |
| [Field Notes](https://polyspecs.dev/cameras/#play-field-notes) | Render a live viewfinder and capture a still image. |

[Browse all 19 samples](https://polyspecs.dev/samples/) or [check supported features](https://polyspecs.dev/support/). The [MIT license](https://polyspecs.dev/license/) covers PolySpecs and its original samples.
