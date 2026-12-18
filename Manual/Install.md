# Install PolySpecs

Add PolySpecs to an existing Unity project. For a new project, use the [Arcade starter](Arcade.md) with all 22 scenes and the packages already installed.

## Prepare the project

Use **Unity 6.7 LTS (6000.7.1f1)** with URP 17.7.0. Install the [Apple silicon Editor](https://unity.com/releases/editor/whats-new/6000.7.1f1) through Unity Hub. For the first game tutorial, create a **Universal 3D** project. For export, install **Lens Studio 5.25.2** and **Node.js 22.12+** on an Apple silicon Mac. You can play the samples in Unity before connecting glasses.

### Bring an existing game to Unity 6.7

Open a copy of the project in 6.7 and let Unity resolve packages and update scripts. Play a complete round in the Editor before adding PolySpecs. Save a screenshot and note the controls, camera position and any state you expect to persist. Use that round as your reference in Lens Studio.

Replace calls to `GetInstanceID()` with [`GetEntityId()`](Objects.md#look-up-a-live-object) and change the corresponding fields and dictionary keys to `EntityId`. Use `EntityId.None` for an empty selection.

For custom URP passes, check [Render Graph](RendererFeatures.md#adapt-a-custom-pass). For input, keep your action maps and choose [hand controls](Input.md) or a [2D panel](Panels.md) for the glasses. The [Arcade project manifest](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/manifest.json) lists the reference package versions.

## Add the packages

1. Download and extract the **polyspecs** SDK ZIP from [GitHub Releases](https://github.com/sherbondy/unity-polyspecs/releases/latest). Copy the three `.tgz` files into a `LocalPackages` folder next to your project's `Assets` folder. Leave the tarballs intact and keep them there while the project references them.
2. Open **Window / Package Management / Package Manager**. In the add menu choose **Install package from tarball**. Select **com.polyspecs.bridge**.
3. Let Unity finish compiling. Repeat for **com.polyspecs.xr** to add hand tracking, then **com.polyspecs.samples** for the example scenes. Use matching versions.
4. In **Project Settings / Player**, set **Active Input Handling** to **Input System Package (New)** or **Both**. Restart Unity if prompted.

### Optional tabletop tracking

For [Tide Bell](Tabletop.md), install **AR Foundation 6.7.1** from Unity Registry. Then open **PolySpecs Arcade → Samples → Tide Bell** in Package Manager and choose **Import**. The 22 starter scenes and the bridge work without this package.

## Check the installation

Save your scene. Choose **Tools / PolySpecs / Samples / Orbit Foundry**. Enter Play Mode and open **Tools / PolySpecs / XR / Hands Simulator**. Choose **Right**, **Tracked** and **Ray**. Aim at the gold planet, pinch, move it to the middle ring and release. The counter should advance.

Stop Play Mode and follow [Build and inspect](Start.md#3-build-and-inspect) to export the scene. To use your own assets, [build a spatial scene](Author.md) or [map a 2D game to a panel](Panels.md).

## Use a different version

Save edited samples under a new scene name. End any live session with **Forget keys**, install the matching tarballs from the [release archive](https://github.com/sherbondy/unity-polyspecs/releases) and rebuild your Lenses. Keep private development hosts out of shared packages. See [development security](../SECURITY.md).
