# Tide Bell

Ring three bells in order with a little sailboat. One game runs on a practice board or on an AR Foundation plane. Both scenes use Unity’s Input System.

## First round

1. Install **AR Foundation 6.7.1** in Unity 6.7 LTS. The assembly for this optional Arcade sample activates with AR Foundation 6.7.x. The rest of the SDK works without AR Foundation.
2. In Package Manager choose **PolySpecs Arcade → Samples → Tide Bell → Import**. Save your open scene.
3. Choose **Tools → PolySpecs → Samples → Tide Bell → Practice board**. The builder creates a folder under Assets with a scene, coloured meshes and three notes. Each build uses a fresh folder.
4. Enter Play Mode. Click the gold ring or drag across the water. The boat coasts to the last target. Follow the next gold ring. After **Harbor lit**, click the water to play again.
5. Export the open scene as a standalone Lens. Try the same course with either hand. Aim at the water and pinch to steer. The first held hand keeps control until you release.

## Place it on a table

Choose **Tracked tabletop** from the same menu. Keep the XR Origin scale at one, the camera pose driver enabled and the Lens world locked. Use a tracking provider that reports horizontal planes. The practice scene works without room tracking.

Look at an uncluttered table. Aim at a spot at least 20 cm from every measured edge. Pinch inside the mint guide to place the harbor, then release before steering. **Saved** means the anchor identifier was saved. **This session** means you can play while the scene is open. Tracking must locate the anchor before the board appears.

For a restore check, close the Lens, open the same Lens again and look at the same table. The course should start from zero at the saved spot. If tracking is lost, scan the area again. To choose a new spot, hold a pinch outside the water for 1.6 seconds. Release early to cancel. Moving removes this game's saved anchor. The Simulator can exercise the course and storage, but physical placement accuracy and persistence across launches require glasses.

## Explore the scripts

- `Helm` reads the two hand rays and the pointer. `TideBell` separates steering, restart and relocation.
- `BellCourse` handles motion, hit testing, wake marks, score and chimes in board coordinates.
- `TableAnchor` checks the plane boundary, owns one saved anchor and suspends the board when tracking is uncertain. It keeps the anchor identifier in PlayerPrefs under `TideBell.WorldAnchor`.
- `TideBellBuilder` creates both scenes, combines static dial markings and generates the sounds in the Editor.
