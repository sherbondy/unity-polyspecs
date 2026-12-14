# Install PolySpecs

This preview includes the bridge, the XR package and seventeen editable samples. Use macOS with Unity 6000.2.6f2 and a Universal 3D project. The tested export environment is Lens Studio 5.25.2 for SPECS 27 with Node.js 22.12 or newer.

1. Unzip the kit into a stable location. Keep the three .tgz archives intact. Copy them into a folder such as `LocalPackages` at the root of your Unity project, next to Assets. This keeps the paths portable.
2. In Unity, open **Window / Package Management / Package Manager**. Use **Install package from tarball** in the add menu. Install **com.polyspecs.bridge** first, then **com.polyspecs.xr**, then **com.polyspecs.samples**. Let Unity finish resolving dependencies and compiling each package before installing the next.
3. If Unity prompts to enable the Input System, allow the change and restart. In **Project Settings / Player**, check **Active Input Handling**. Choose **Input System Package (New)** or **Both**.
4. Save your current scene. Choose **Tools / PolySpecs / Samples / Orbit Foundry**. Enter Play Mode and open **Tools / PolySpecs / XR / Hands Simulator**. Pick Right, Tracked and Ray. Drag to aim. Hold a pinch, move a planet onto the matching ring, then release.
5. Exit Play Mode. Choose **Tools / PolySpecs / Build and Preview**. Select **Analyze**. Resolve any errors, use **Build SPK**, then **Open Lens Studio**. The generated `Project/PolySpecs.esproj` is the entry point for the SPECS preview.

Choose **Tools / PolySpecs / Samples / Breakwater** to try runtime terrain edits. Press **1** to clear the first two shoals. Wait for the **Sail** light. [Play all three crossings in a browser](https://polyspecs.dev/terrain/#play-breakwater).

For a custom XRI test, choose **Tools / PolySpecs / Samples / Updraft**. Aim at the Wind dial and drag to a gold stop. Move Lift to its matching mark. The Fly button turns mint. [Try the exported controls in a browser](https://polyspecs.dev/controls/#fly-updraft).

For a camera test, choose **Tools / PolySpecs / Samples / Field Notes**. Aim at a bird, pinch and wait for the shutter to become available. A second Unity camera supplies all the images. See [Cameras and textures](https://polyspecs.dev/cameras/) for the setup and memory limits.

For a navigation test, choose **Tools / PolySpecs / Samples / Glowbrook**. Catch the first firefly, visit the middle island, then swap bridges. [The navigation guide](https://polyspecs.dev/navigation/) shows how to use a baked floor or build a new surface at runtime. The built-in AI module is included. Install AI Navigation separately if you use its surface components.

For an animation test, choose **Tools / PolySpecs / Samples / Pocket Rail**. Start on Sun, then switch to Moon when the engine passes the first gold parcel. The [Playables guide](https://polyspecs.dev/playables/) covers both clips and their shared clock.

To upgrade, exit Play Mode and use **Forget keys** in Play to Lens. Install all three matching tarballs in the same order. Rebuild any live hosts before testing. To keep edits, save an existing sample under a new scene name before creating it again.

See the [getting started guide](https://polyspecs.dev/start/), [UI walkthrough](https://polyspecs.dev/ui/), [API reference](https://polyspecs.dev/api/) and [feature table](https://polyspecs.dev/support/).

Keep the .tgz files available while the project references them. Never put a private Play to Lens host in a shared package. See SECURITY.md for pairing and signing precautions. The MIT license applies to PolySpecs and its original examples. Third-party tools and dependencies retain their terms.
