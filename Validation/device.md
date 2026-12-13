# SPECS observations

## December 2026 · hand placement

A tester ran Orbit Foundry and Lantern Trail on physical glasses. Early builds lacked adequate far feedback. Once the rays were visible, a two-hand test exposed a displacement that changed with head motion. Both fingertip dots on a single hand were affected. An earlier test began with world positions and missed how the landmarks acquired those positions.

In development kit 04 each hand tracker inherits the live world camera transform before creating its 21 attachments. The volume converts world poses to game coordinates. The native gesture ray is already in world space. There is no added registration offset.

The tester confirmed improved reliability and expected operation after the change. This confirms the observed interaction in that session. It does not establish a submillimeter tracking tolerance on glasses, a gesture recognition rate, or per-game hardware coverage. The reproduction recording remains private.

The [Simulator trace](simulator/world-hands.json) injects camera-local poses into both attachment hierarchies and verifies the rendered tip and beam bases while moving the camera. The [runtime tests](../tests/hand-visuals.test.mjs) exercise independently moving stages, camera transforms, native world rays, tracking loss and hands without joint data. See [the manual test](../Manual/Hands.md#acceptance-test-in-hand-lab).

## December 2026 · XR Hands sample meshes

The stock XR Hands 1.10 Gestures scene tracked both hands on SPECS but felt very slow to the wearer. HandVisualizer rendered at a more usable rate. Its first version showed a separate rendering defect. With open hands, the thumbs pulled away from the joint lines. During a fist the palm folded in and visible gaps opened.

The corrected HandVisualizer **MeshOnly 03** build used the same two skinned meshes with the sample's debug joint display turned off. It reconstructed joint rotations from the 21 measured points, kept the palm frame independent of finger flexion and corrected alpha handling for opaque debug materials. The wearer reported that both hands looked right while spreading fingers, making fists, pinching and rolling wrists. The scene was sent with Preview Lens. The [simulator record](simulator/xr-hand-mesh-only.json) identifies the companion local build. No device frame times or physical distance errors were measured. The captures remain private.

Later changes refine palm width, the roll of the little finger and thumb opposition. The [mesh comparison](hand-skin.json) measures synthetic Unity poses, including the effects of estimating five positions. The [simulator comparison](hand-simulation.json) checks whether Play Mode and Lens use consistent axes. Neither is a measurement of sensor accuracy.

## December 2026 · Play to Lens

The [physical preview run](play-to-device.json) used a private host, Unity Play Mode and a temporary WSS tunnel with application encryption. Orbit Foundry mounted on the glasses, accepted hand input, showed the paths, reached 3/3 and reset. The tester reported pointer lag. On that network, the direct Wi-Fi path failed before the Mac received a TCP connection. The two local Studio clients had made the earlier "Paired" label misleading.

The revised host draws pointer and skeleton visuals on the device and reports Studio, SPECS and mounted-scene counts separately. The [display check](live-hands.json) used injected hand frames in Lens Studio. It verifies the rendered positions independently of the Unity response. Gameplay, including the position of a grabbed object, still requires the round trip. In a [follow-up on physical SPECS](play-to-device-local.json), the new client acknowledged mounting scene 2. Unity counted two Studio previews and one device. The wearer completed all three docks in three grabs and reported that both the pointers and planet felt responsive. This is subjective feedback from one setup, with no instrumented latency or frame-rate result.

See [Play to Lens](../Manual/Player.md) for setup and the difference between direct Wi-Fi, an encrypted WSS tunnel and a remote relay.
