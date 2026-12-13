# Rendering and physics

Use a small representative scene to compare scale, silhouettes, interaction and timing between the Editor and the Lens. Device rendering and a desktop Game view can differ even when gameplay agrees.

## Materials and geometry

Choose a triangle mesh and one material per submesh. For a predictable color start with URP Unlit. Use a supported Lit material for selected metallic and smoothness values. Bake procedural shading and lighting details into textures if they matter to gameplay. Inspect transparency against a real background.

Geometry is stored with 16-bit position and UV components inside each mesh’s bounds. Normals use signed bytes. The decoder reflects the Z axis and converts winding for the Lens host. Splitting large geometry into local pieces can improve precision. Mesh deduplication helps repeated props.

## Stage and camera

Author in Unity’s left-handed world coordinates. Leave a single perspective camera tagged MainCamera. A PolyVolume determines the conversion to centimeters, initial placement and follow behavior. Check the near plane and comfort at two different head distances. An orthographic Unity camera maps to a perspective approximation. Stacked cameras, a second spectator view and platform system windows need separate designs.

## Animation

Use generic bone tracks for characters. Give every skin valid bind poses, a root bone and exported joints. The compiler retains and normalizes up to four influences per vertex. Compare the same pose in Unity and in the Lens. Inspect the tip of a long limb, where small errors are easiest to see.

![Skinned character in the Lens Studio preview](../docs/public/images/trail-hop.jpg)

Review transitions at slow speed. Humanoid retargeting, Animator IK, custom state behaviors and root-motion extraction have important gaps. Bake motion into regular transform animation or drive it explicitly. Use clip events with simple arguments. See Lantern Trail for a working skinned character.

### Blend shapes and constraints

The compiler keeps sparse position and normal changes for supported blend shapes. Compare zero, intermediate and full weights on an animated skinned mesh. The Lens [MeshBuilder](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.MeshBuilder.html) can expand a shared vertex into several triangle corners. The bridge writes all corresponding corners during updates. PS133 means the bone mapping needs repair. See the [morph test](/reports/morphs.json).

Position, rotation, scale, parent, aim and look-at constraints use their exported sources and weights. Move the source before testing locked axes, offsets and changing weights. A cycle, custom solver or a different update order can change the pose. See the [Unity position constraint](https://docs.unity3d.com/6000.0/Documentation/Manual/class-PositionConstraint.html) and [constraint trace](/reports/constraints.json). Legacy [AnimationState](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AnimationState.html) workflows also support selected time, speed, loop and playback calls.

## Physics and collisions

Use primitive shapes for intentional interaction. The portable runtime has fixed steps, collision queries, triggers and bodies in two and three dimensions. It implements a subset of Unity physics. Shape agreement alone does not imply identical trajectories for dense stacks, fast impacts or complex constraints.

Start at 50 simulation ticks per second. Check the fastest object against the thinnest trigger. Reduce speed, increase trigger width or test a higher tick rate if necessary. Separate visual geometry from its contact volume. Use a box or sphere trigger for an XRI socket. A mesh collider uses its bounds.

## Sprites

Tidepool combines an atlas, sprite changes, ordering, flip, tint and Rigidbody2D triggers. Compare an edge-on sprite and a moving one. Check the center, bounding box and trigger entry while paused. Keep subimages in the atlas and review any filtering at the image boundary.

![Tidepool in Unity](../docs/public/images/tidepool-unity.png)

For orthographic games, see [2D games](Panels.md) for editable maps, sprite masks and lighting. Check follow damping, dead zones, blends and confinement with a moving target if you use a [Cinemachine Position Composer](https://docs.unity3d.com/Packages/com.unity.cinemachine@3.1/manual/CinemachinePositionComposer.html). The portable solver approximates camera behavior.

## Effects and video

- Compare particle counts and trajectories with the same fixed step. The [particle test](/reports/drag.json) covers buffer changes, velocity limits and drag. Test random ranges and bursts separately. See [Unity Limit Velocity over Lifetime](https://docs.unity3d.com/6000.0/Documentation/Manual/PartSysLimitVelOverLifeModule.html). For VFX Graph, follow the [baking steps](Projects.md).
- Assign a local VideoClip to a VideoPlayer and choose Material Override or Render Texture. Install an FFmpeg executable with libx264 on the build machine. Set `POLYSPECS_FFMPEG` to its absolute path before opening Unity if needed. PolySpecs exports a silent H.264 image stream. It omits audio tracks and metadata. A custom URL or camera-plane player needs an adapter.
- Check the first visible frame, pause, seek, resume and final state in Preview. The Lens [video texture provider](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.VideoTextureProvider.html) can finish a seek asynchronously. See the [seek trace](/reports/video.json).

## When results differ

Start with Geometry only and a fixed camera. Compare the same frame at the same scale. Enable scripts, animation and interaction in separate passes. Compare a standalone Lens to Play to Lens to distinguish host-side simulation from portable code. Finally check the device’s frame time, thermal behavior and tracking in the room where the game will be used.
