# PolySpecs for Unity

Build a game in Unity and export it as a Lens for Snap SPECS. PolySpecs translates supported C# gameplay and scene data into a Lens Studio project. A standalone game runs on the glasses. For live iteration, **Play to Lens** runs your scripts in the Unity Editor and streams scene changes to a paired Lens.

[Get started](Manual/Start.md) · [Download on GitHub](https://github.com/sherbondy/unity-polyspecs/releases/latest) · [Try the samples](Manual/Arcade.md) · [Compatibility](Manual/Compatibility.md) · [Release benchmark](Manual/Releases.md#compatibility-at-a-glance)

<p>
  <a href="Manual/Start.md"><img src="docs/public/images/orbit-unity.png" width="49%" alt="Orbit Foundry in the Unity Editor"></a>
  <a href="Manual/Start.md"><img src="docs/public/images/orbit-start.jpg" width="49%" alt="Orbit Foundry running in Lens Studio Preview"></a>
</p>

## Play your first scene

1. Download the **polyspecs-arcade** ZIP from the [latest release](https://github.com/sherbondy/unity-polyspecs/releases/latest), unzip it and add **PolySpecsArcade** in Unity Hub. Open the project with **Unity 6.7 LTS (6000.7.1f1)**. If you cloned this repository, open **Playground** instead.
2. Open **Assets / PolySpecs Arcade / Orbit Foundry / Orbit Foundry.unity**. Enter Play Mode. Choose **Tools / PolySpecs / XR / Hands Simulator**, then **Right**, **Tracked** and **Ray**.
3. Aim at a planet, pinch, move it into the matching ring and release. Press **Show paths** to reveal the matches. Dock three planets to finish.

To try the game without installing Unity, [play Orbit Foundry in your browser](https://polyspecs.dev/).

For a game you can place in the room, [try Tide Bell](Manual/Tabletop.md). Start on a practice board, then use AR Foundation to detect a tabletop and save an anchor. Verify the saved location on glasses.

## How it works

PolySpecs compiles the C# methods reachable from your scenes for a small JavaScript runtime. It bundles the assets and native modules the game uses. Lens Studio handles rendering and hand tracking, and the exported logic runs locally. [Compare the build modes](Manual/Workflow.md) and check which [gameplay tests pass in each release](Manual/Benchmark.md).

## Export to SPECS

The tested export setup uses an Apple silicon Mac, Lens Studio **5.25.2**, the **SPECS 27** simulator and Node.js **22.12+**.

1. Exit Play Mode and open **Tools / PolySpecs / Build and Preview**. Choose **Standalone game**, run **Analyze** and resolve blocking errors.
2. Choose **Build SPK**. Check the signature and byte count, then choose **Open Lens Studio**. The generated project is `Project/PolySpecs.esproj`.
3. Play the same round in the SPECS simulator. [Send the preview to glasses](Manual/Device.md) to check hand tracking and performance.

The builder targets **23 MB** and rejects packages over **25,000,000 bytes**. [Automatic fitting](Manual/Build.md) can reduce exported texture sizes. Some scenes need smaller assets or fewer dependencies.

## Read the full manual

[Browse the manual](https://polyspecs.dev/start/) and [search Unity bindings](https://polyspecs.dev/bindings/) online.

Download the **polyspecs-manual** ZIP from the [same release](https://github.com/sherbondy/unity-polyspecs/releases) as your SDK. It includes the searchable Unity binding directory, sample walkthroughs and interactive comparisons. [Serve it locally](Manual/Releases.md#read-the-manual-offline) or open the [guides on GitHub](Manual).

## Bring your own project

[Follow two touches](https://polyspecs.dev/input/#follow-two-touches) through Unity’s On-Screen Controls sample. Compare gamepad readings with UI movement, [join a local game](Manual/Multiplayer.md#join-a-local-game) or [switch from controllers to hands](Manual/Hands.md#switch-from-controllers-to-hands).

[Compare a Starter Assets jump](https://polyspecs.dev/animation/#compare-a-jump) frame by frame. Inspect the character, camera and joints against Unity’s player, then [check frame times](Manual/Performance.md#compare-two-players) before adapting controls.

[Load a prefab by address](Manual/LocalAssets.md#spawn-a-resident-prefab), [select a sprite from an atlas](Manual/LocalAssets.md#load-a-sprite-by-name) or [capture a game image](Manual/Cameras.md#save-a-picture-of-the-game).

[Add an animation job](Manual/Animation.md#add-an-animation-job) or [inspect a Timeline](Manual/Playables.md#inspect-a-timeline). The manual includes a frame-by-frame comparison of Unity’s Gameplay Sequence Demo with Lens Studio.

[Start the first wave in Onslaught](Manual/Projects.md#start-a-wave). Follow a controller press through movement, triggers and firing. [Compare nine AI Navigation examples](Manual/Navigation.md#compare-the-nine-samples) to see how closely agents follow the same paths.

[Run Pinball from Unity’s Physics Examples](Manual/PhysicsCore.md). Use the original Flippers button, then [compare Unity and Lens motion](https://polyspecs.dev/physics-core-2d/#compare-pinball) frame by frame.

[Run Unity’s Input System samples](Manual/Input.md#run-the-unity-input-samples). Pick up and throw a cube, click a menu with the gamepad cursor or compare four ways to drive the same player. For hand interaction, [keep hover feedback on a locked control](Manual/Rig.md#gate-selection-with-c-filters).

For a URP game, [highlight a target behind a wall](Manual/RendererFeatures.md#highlight-an-object-behind-a-wall) or animate a full-screen flash. [Compare sampled colors](https://polyspecs.dev/renderer-features/#compare-camera-passes) from the Unity player and Lens Studio as the target moves.

For sound, [crossfade two clips](Manual/Playables.md#crossfade-two-sounds) or [cue dialogue on a Timeline](Manual/Playables.md#cue-sound-on-a-timeline). Check playback on the glasses.

For a puzzle game, [play Lightwell](Manual/Lightwell.md). Connect three stars by turning paths with a ray or fingertip. See how a queue walks the board, a set prevents loops and a stack handles undo.

[Run Unity’s 2D platformer](Manual/Projects.md#run-the-2d-platformer) to compare a jump, pickups and respawn. [Animate a hitbox](Manual/Animation.md#animate-a-hitbox) or [compare movement against Unity](Manual/Physics.md#inspect-the-2d-measurements). Check contact order, choose a solver and inspect a recorded pose at any of 11 steps.

For projectiles and streamers, [inspect Ribbon Flight](Manual/RibbonFlight.md). Replay a saved particle trail, join a line of particles and read the mesh data in C#.

[Trace a poke](https://polyspecs.dev/hands/#trace-a-poke) from hover to release. Compare [world-space uGUI](Manual/Rig.md) and [UI Toolkit](Manual/Toolkit.md#poke-a-world-space-document) with tracked hands.

[Try Unity’s XR Interaction Toolkit Examples](Manual/Stations.md). Insert a peg, carry a prize with the claw or unlock a door. Inspect the [hand paths](https://polyspecs.dev/xr-examples/#follow-the-hands) alongside each result.

[Build an inventory](Manual/Elements.md) with UI Toolkit. [Pick a card](https://polyspecs.dev/elements/#inspect-the-grid) to compare its bounds in Unity and Lens Studio, then change the tracks and localize a label.

[Run Unity’s Jobs101 scenes](Manual/Jobs.md). Follow one seeker in all four implementations. [Compare its nearest target](https://polyspecs.dev/jobs/#find-the-nearest-target), then use a stream to collect results from a job.

[Play Unity’s Match 3 sample](Manual/Projects.md#play-match-3) with a pinch ray or a fingertip. Disable the bot, try both levels and [compare moves and score](Manual/Projects.md#compare-a-game-input) against the macOS player.

[Try Unity Playground](Manual/Games.md) with two hand controls. Play both sides in Football or keep moving as Maze changes levels. [Compare the paths](https://polyspecs.dev/games/#compare-the-runs) from separate Editor launches and one continuous seven-level run in a Unity 6.7 player.

[Move an optimized character](Manual/Animation.md#test-an-optimized-character) with Unity’s Warriors project. Check a weapon attachment and a pause menu, then compare a captured mesh to the live pose.

[Drive two cars](Manual/Multiplayer.md) with hand rays or [build a local lobby](Manual/Multiplayer.md#join-a-local-game) with PlayerInputManager. Compare the camera selection, split layouts, wheel contacts and braking with Unity before testing on glasses.

For touch input, [run Unity’s Touch Samples](Manual/Touch.md#run-the-unity-touch-samples). Draw, jump, swipe and tap with two hand rays. [Record and replay input](Manual/InputRecording.md#record-a-touchscreen-or-pen) to check contact phases and pen pressure.

For an inventory, [combine tap and hold](Manual/Interactions.md) on one button. Compare Unity and Lens Studio callbacks frame by frame. For simultaneous input, [steer with one finger and boost with another](Manual/Input.md#steer-and-press-at-the-same-time).

For a settings menu, [follow Unity’s Rebinding UI sample](Manual/InputMenus.md). Navigate with a controller, adjust sensitivity and test the new controls in play.

For player names and chat, [try the keyboard guide](Manual/Composition.md). Follow a word from draft to commit, check a TMP validator and test editing through Play to Lens.

For a music game, [play Echo Keys](Manual/Audio.md#play-echo-keys). Repeat three phrases with a ray or a fingertip. The game creates its four sounds in C# and draws a live spectrum above the keyboard.

For a character game, [mix idle, walk and run animations](Manual/Animation.md) or [try Stride Sync](Manual/Humanoid.md#race-the-walkers). It uses a single walk cycle on two Humanoid Avatars and shows how to handle root motion in C#. To experiment with cloth, [play Wind Chimes](Manual/Cloth.md#play-wind-chimes) and change the wind to ring three bells.

For a 2D game, [pack and animate sprites](Manual/Sprites.md), [reuse a collision query buffer](Manual/Physics.md#reuse-a-2d-query-buffer) and [update a TextMeshPro score](Manual/Text.md#update-a-textmeshpro-score). [Measure frame intervals](Manual/Performance.md#inspect-a-flight) during play and check for spikes when the score changes.

[Install the Unity packages](Manual/Install.md) in this order. The samples are optional.

| Package | What it adds |
| --- | --- |
| [Bridge](Playground/Packages/com.polyspecs.bridge) | Scene export, C# translation, native modules, build checks and [Play to Lens](Manual/Player.md) |
| [XR](Playground/Packages/com.polyspecs.xr) | [Hands and gestures](Manual/Hands.md), XRI ray and direct interaction, UI poke and an Editor simulator |
| [Samples](Playground/Packages/com.polyspecs.samples) | Editable scenes under **Tools / PolySpecs / Samples** |

Start with a small URP scene. For a spatial game, [add a volume and hand rig](Manual/Author.md). For a [2D game](Manual/Panels.md), map a screen to a panel and use pointer or touch input. For UI Toolkit, [try a working form and list](Manual/Forms.md).

**Compatibility.** PolySpecs is an independent developer preview. Standalone builds include a subset of Unity APIs and omit the Unity player and CLR. Check [your project's API usage](Manual/Usage.md), look up the [supported features](Manual/Compatibility.md) and compare a full interaction in Unity and the simulator. [Validation results](Validation/README.md) distinguish automated checks from [device tests](Validation/device.md).

To spawn a prefab or read bundled files, [load local assets](Manual/LocalAssets.md). For a game with an online service, [configure UnityWebRequest](Manual/Requests.md) for the servers it contacts. You can [test clip timing](Manual/Audio.md) with audio disabled and [schedule transform updates](Manual/Compute.md#move-a-group-of-transforms) in C#.

## Check compatibility

[Look up an engine method](https://polyspecs.dev/engine/). Search by module, type or overload. Follow the link to the Unity 6.7 documentation or open a signed replay that reached the method. See [how to interpret coverage](Manual/Benchmark.md#api-coverage) before relying on a particular call.

[Compare a vector calculation](Manual/Numerics.md#read-a-result) from Unity and a signed Lens, then [replay a flock](https://polyspecs.dev/numerics/#follow-the-flock) to see where the paths diverge. For networked games, [configure HttpClient](Manual/Requests.md#use-httpclient) and declare the origins your library can reach.

[Compare Unity’s tilemap games and design patterns](Manual/Projects.md#compare-a-game-input). Follow a moving ball through a changing map and try undo, redo and reset. The [recordings](https://polyspecs.dev/projects/#compare-a-game-input) pair the same inputs in Unity and Lens Studio.

For a short check with an existing game, [try Gem Hunter Match](Manual/Projects.md#gem-hunter-match). Compare the board, remaining moves and goal counters before and after a swipe. The [Arcade projects](Manual/Arcade.md) include their own assets and are ready to open in Unity.

[Analyze a complete 3D project](Manual/Projects.md#test-a-large-3d-project) to check scripts and assets across scene transitions. [Choose extra source packages](Manual/Packages.md#choose-additional-source-packages) when you need the player code from packages such as Cinemachine and Splines.

[Load an AssetBundle](Manual/AssetBundles.md) built in Unity 6.7. For prefabs that appear only in bundles, select the top-level text manifest in **Scenes and code**. Check component references, events and physics on two separate clones in the Simulator.

[Test third-party packages](Manual/Packages.md) with your game’s player code. Compare [84 original scenes](Manual/Packages.md#compare-the-scenes) against Unity 6.7 Play Mode and the macOS player. The [C# tests](Manual/Packages.md#what-ran-in-the-simulator) call the installed versions of UniTask, DOTween, Final IK, Damage Numbers Pro and TextMesh Pro. For a game with several levels, [prepare them together](Manual/Build.md#reuse-a-desktop-player-across-exports) to include shared build data.

[Check the frame budget](Manual/Performance.md#compare-simulator-runs) with a short interaction. Aim for at least **30 fps** in the Simulator and watch the slowest frames. Compare Dusk Rally with script and native Box2D, then run the same route on SPECS.

The [fixed benchmark](Manual/Benchmark.md) measures 40 scenarios across releases. Use the [current release notes](Manual/Releases.md) for the percentages, test scope and remaining work.

## Develop PolySpecs

[Build and test the bridge](CONTRIBUTING.md) · [Reproduce the checks](Validation/README.md) · [Development security](SECURITY.md) · [Release archive](https://github.com/sherbondy/unity-polyspecs/releases)

[MIT](LICENSE) covers PolySpecs and its original samples. Unity, Snap and third-party dependencies retain their own terms. See [third-party notices](THIRD_PARTY_NOTICES.md).
