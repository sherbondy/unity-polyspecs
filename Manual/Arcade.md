# PolySpecs Arcade

Open seventeen editable sample scenes in one Unity 6 project. The project already includes the three PolySpecs packages in its Packages folder. Unity Package Manager fetches Unity dependencies on the first launch. You need a network connection for that step.

1. Extract the ZIP into a new local directory. Use **Unity Hub / Add project from disk** and select **PolySpecsArcade**, the folder containing Assets, Packages and ProjectSettings.
2. Open it with Unity **6000.2.6f2**. Allow package resolution and shader import to finish. If prompted, enable the Input System and restart.
3. Open **Assets / PolySpecs Arcade / Orbit Foundry / Orbit Foundry.unity**. Enter Play Mode. Choose **Tools / PolySpecs / XR / Hands Simulator**, enable the right hand and drag to aim. Pinch a planet, move it to a ring and release.
4. Stop Play Mode. Open **Tools / PolySpecs / Build and Preview**. Install Node.js 22.12+ and Lens Studio 5.25.2 on macOS for the tested export workflow. Analyze the scene, build an SPK and open the generated **Project/PolySpecs.esproj** in Lens Studio.
5. Run the SPECS simulator. Validate the scene before moving to a physical device. Keep all Play to Lens output private.

Open **Assets / PolySpecs Arcade / Breakwater / Breakwater.unity** to edit a Unity terrain with two hands. Hover over **1** and look for gold rings on the first two banks. Press **1**, wait for the water to clear, then press **Sail**. The [terrain guide](https://polyspecs.dev/terrain/#play-breakwater) explains why the boat checks the heightmap before it moves.

Open **Assets / PolySpecs Arcade / Updraft / Updraft.unity** to try a custom XRI control. Match the gold stop on Wind and Lift, then press Fly. Reset during a delivery and try again with one hand on each instrument. The [interactive guide](https://polyspecs.dev/controls/#fly-updraft) lets you compare ray and poke input. See [Profiling and LOD](https://polyspecs.dev/performance/) to inspect a flight on the Simulator.

Open [Field Notes](https://polyspecs.dev/cameras/) to try a second camera. Choose a bird in the viewfinder, wait for focus and press Shutter. Photograph all three birds. Check that the album stays still as the camera moves, then press Again to release the photos.

Open [Glowbrook](https://polyspecs.dev/navigation/) to try pathfinding. Aim at a firefly to preview a route. Visit 1 and 2, swap bridges and visit 3. Return to 2, swap back and go Home. A partial path leaves the frog in place and shows a hint.

Choose another scene from the same Assets folder to test a different feature. Try [Pocket Rail](https://polyspecs.dev/playables/) for animation mixing. Press Sun and Moon to collect the five parcels. Try [Sky Dial](https://polyspecs.dev/toolkit/) for UI Toolkit. Turn both needles into the colored arcs. Let go and look for the next pair of targets. Try [Glasswing](https://polyspecs.dev/touch/) for multi-touch. Drag each wing light to its flower in a 16:10 Game view, then test simultaneous rays and index fingers on the exported screen. Play **Dusk Rally** to test 2D suspension and parking with four XRI controls. Choose **Port Shift** for a swinging crane with native physics. In Lens Studio, use **Run Simulator** to try a delivery. Use **Beacon Atlas** for scrolling and text entry or **Hand Lab** for XR Hands and poke controls. The **Samples** menu generates new copies and keeps existing scenes.

Read [the sample catalog](https://polyspecs.dev/samples/), [the first build guide](https://polyspecs.dev/start/), [supported features](https://polyspecs.dev/support/) and [development security](https://polyspecs.dev/security/). This is a developer preview. The MIT license covers the PolySpecs code and original samples. Unity, Snap and third-party dependencies retain their terms.
