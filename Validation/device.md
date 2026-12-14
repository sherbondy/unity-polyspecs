# Tested on SPECS

These checks describe hands-on use of development builds. The observations are qualitative. Device frame time, tracking error, latency and sustained performance have no instrumented results here.

## Hand interaction

Orbit Foundry and Lantern Trail ran as standalone Lenses on glasses. The wearer confirmed that fingertip markers and targeting followed the hands during interaction. To check your scene, [hold a hand still and turn your head](../Manual/Hands.md#where-the-ray-starts), then repeat the grab with the other hand.

The [Simulator trace](simulator/world-hands.json) exercises the camera and both attachment hierarchies with injected poses. See the [hand tests](../tests/hand-visuals.test.mjs) for the ray, tips, tracking loss and missing joints.

## XR Hands meshes

In Unity’s HandVisualizer sample, both hand meshes followed open palms, fists, pinches and wrist rolls with the debug skeleton hidden. The [mesh-only build](simulator/xr-hand-mesh-only.json) uses 21 measured landmarks and five estimated joint positions per hand. The full Gestures scene also tracked both hands, but the wearer found its frame rate too low for comfortable interaction.

Use [Hand Lab](../Manual/Hands.md#acceptance-test-in-hand-lab) to check alignment with a small scene. The [skin comparison](hand-skin.json) and [pose comparison](hand-simulation.json) use synthetic poses to check mesh geometry and axes.

## Play to Lens

Orbit Foundry ran with Unity Play Mode on a Mac and a private development Lens on SPECS. Over an encrypted WSS tunnel, the wearer [docked three planets and reset](play-to-device.json). With [local pointer rendering](play-to-device-local.json), the wearer completed three docks in three grabs and found the pointers and planets responsive. The [local display test](live-hands.json) checks the hand visuals separately from the Unity response.

For [Play to Lens](../Manual/Player.md), confirm a connected SPECS client and a mounted scene in Unity. A direct Wi-Fi connection depends on local network policy and remains unverified on glasses in these results.
