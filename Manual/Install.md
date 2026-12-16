# Install PolySpecs

Add PolySpecs to an existing Unity project. For a new project, use the [Arcade starter](Arcade.md) with all 21 scenes and the packages already installed.

## Prepare the project

Use **Unity 6000.2.6f2** with URP 17. To follow the first game tutorial, create a **Universal 3D** project. For export, install **Lens Studio 5.25.2** and **Node.js 22.12+** on an Apple silicon Mac. You can play the samples in Unity before connecting glasses.

## Add the packages

1. Download and extract the **polyspecs** SDK ZIP from [GitHub Releases](https://github.com/sherbondy/unity-polyspecs/releases/latest). Copy the three `.tgz` files into a `LocalPackages` folder next to your project's `Assets` folder. Leave the tarballs intact and keep them there while the project references them.
2. Open **Window / Package Management / Package Manager**. In the add menu choose **Install package from tarball**. Select **com.polyspecs.bridge**.
3. Let Unity finish compiling. Repeat for **com.polyspecs.xr** to add hand tracking, then **com.polyspecs.samples** for the example scenes. Use matching versions.
4. In **Project Settings / Player**, set **Active Input Handling** to **Input System Package (New)** or **Both**. Restart Unity if prompted.

## Check the installation

Save your scene. Choose **Tools / PolySpecs / Samples / Orbit Foundry**. Enter Play Mode and open **Tools / PolySpecs / XR / Hands Simulator**. Choose **Right**, **Tracked** and **Ray**. Aim at the gold planet, pinch, move it to the middle ring and release. The counter should advance.

Stop Play Mode and follow [Build and inspect](Start.md#3-build-and-inspect) to export the scene. To use your own assets, [build a spatial scene](Author.md) or [map a 2D game to a panel](Panels.md).

## Use a different version

Save edited samples under a new scene name. End any live session with **Forget keys**, install the matching tarballs from the [release archive](https://github.com/sherbondy/unity-polyspecs/releases) and rebuild your Lenses. Keep private development hosts out of shared packages. See [development security](../SECURITY.md).
