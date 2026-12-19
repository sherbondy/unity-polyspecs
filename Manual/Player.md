# Play to Lens

Use a private development Lens to try your game on SPECS while Unity runs your C# scripts. The Lens displays the scene, draws hand feedback locally and sends input back to Unity.

Start in the simulator, then pair the glasses. Run **Analyze** and test a **Standalone game** separately to check which scripts can run on the glasses without Unity.

![Start a Simulator session in the Play to Lens tab in Unity 6.7](../docs/public/images/polyspecs-live.png)

## Start locally

1. Open **Orbit Foundry** in Unity. Save it and exit Play Mode. Install Node.js 22.12+ and Lens Studio 5.25.2. Set `POLYSPECS_NODE` to the absolute Node executable path if your Unity Hub environment omits it.
2. Open **Tools / PolySpecs / Build and Preview / Play to Lens**. Choose **Simulator**, then **Start session**. The relay listens on `127.0.0.1:7568`.
3. Click **Build host SPK** for a checked development package or **Export host project** for a faster project-only iteration. Use a private, empty output directory. Keep the whole output out of source control.
4. Choose **Open Lens Studio**. If needed, open `Project/PolySpecs.esproj` from the build. Run the SPECS preview with experimental networking available. In the Unity panel check **Paired** and **Lens Studio previews**. A visible and an offscreen client can both be counted. In Edit Mode the host mirrors scene changes. Enter Play Mode to run scripts and apply input.
5. Enter Play Mode. Drag a planet onto a matching socket in preview. Check that the Unity scene responds and that **Input events** increases. Watch **Frame updates** as planets move. Pause Unity to inspect the scene.
6. Change an object’s transform or a label in Unity. Use **Resync** for a complete scene snapshot. A script recompile can interrupt Play Mode and reset game state. If pairing is interrupted, wait for the player to reconnect or restart the Lens.

## Move to glasses

1. Connect the glasses to Lens Studio with Snap’s [pairing guide](https://docs.lensstudio.com/get-started/connect-and-test/connect-lens-studio-to-specs). Both devices must be able to reach each other on a trusted private network. Guest isolation or a VPN may prevent this.
2. Stop the simulator session. Choose **Wi-Fi device**. Select the Mac's private IPv4 address on that network. Use **Refresh networks** if it changed. **Start session** starts the editor endpoint on loopback and the encrypted device endpoint on TCP 7569 at that address.
3. Build a **new** host and open that Lens Studio project. This connection uses a development WebSocket with application-level authenticated encryption. It requires experimental local networking support. A build targeting loopback points back at the glasses.
4. Use Snap’s [Send to SPECS](https://docs.lensstudio.com/get-started/connect-and-test/send-a-lens-to-specs) workflow. Keep Unity running. Enter Play Mode and check **SPECS** for **1 connected** and **1 showing this scene**, then point, pinch and release. Turn your head and check the fingertip markers. Try both hands, **Show paths**, and right-hand V.
5. End with **Forget keys**. This stops the local session and invalidates its stored keys. Remove private host outputs and the test Lens. Rebuild the host if the endpoint or pairing data changes. Ordinary gameplay changes can reuse the same host within that session.

A Wi-Fi host is for development. Do not publish it. A successful loopback session tests protocol compatibility. Actual network policy, reachability and frame rate need a device run.

## When Wi-Fi fails

If the Lens reads **Check Wi-Fi link**, check the Mac’s IP address shown in the session, the listening port and whether the network allows connections between clients. Confirm the **SPECS** row in Unity. A connected Studio preview only checks the local connection. If the network blocks direct access, use an approved WSS endpoint. The [hardware test](../Validation/device.md) used a temporary tunnel.

A tunnel makes a service reachable over the public internet. Use it only for a short, authorized development session. The tunnel provider can observe connection metadata. The paired Lens and the local relay encrypt scene and input frames with a separate application key. The provider does not need that key. Keep the development Lens, logs and URL private.

1. Stop the current session. Check that TCP port 7569 is free. Never forward the Editor port 7568. If the port is occupied, resolve the conflict before opening a tunnel.
2. Use a trusted WebSocket-capable tunnel to `http://127.0.0.1:7569`. One temporary option is [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Install the provider's CLI, then run the following in a separate terminal. Keep it open only while testing.

```sh
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:7569
```

3. Take the generated HTTPS hostname and change the scheme to `wss://`. In **Play to Lens / WSS tunnel**, paste it into **Device gateway** with no credentials, query or fragment. **Start session** opens both listeners on the Mac's loopback interface.
4. Build a fresh host, open its project, send it to SPECS and enter Play Mode. Wait for **1 showing this scene**. Change the title in Unity. Confirm the new title on the glasses and a rising input count while moving a hand.
5. Stop the tunnel with Control-C. Choose **Forget keys**. Remove the host from the glasses and delete private build outputs when finished. A new hostname or key needs a new host.

![Orbit Foundry after a three-planet win in Lens Studio, running Unity gameplay over Play to Lens](../docs/public/images/play-to-lens-win.jpg)

## What updates locally

The glasses draw **SpecsPointerVisual** and **SpecsHandVisual** from each local tracking update. Tip markers, ray origin, ring, direct contact feedback, measured joints and estimated bones use that pose. Local hit tests use the latest replica of the scene. A tracking loss hides the affected hand. An aim ray without measured tips shows a ring without a beam. Changing the inspector visibility flags updates the live replica.

Unity evaluates gameplay, gesture events, XRI selection, the actual grab, UI actions, scoring and physics. A local indicator can briefly disagree with a moving target, custom filter, custom selection gesture or collider changed in the Editor. A distant relay can make a dragged planet trail the pointer. Play to Lens sends continuous pose updates at up to 30 Hz, with separate press, release and cancellation events. It draws local feedback independently of that send rate. Measure standalone performance separately.

## Preview a material edit

Use a development Lens from the same kit as the Unity packages. Select a mesh with a [Lit surface](Rendering.md#change-a-material-from-c) and adjust **Smoothness** in Play Mode. Change a directional light to a spot, then adjust its cone. The live replica updates mesh colors, UV transforms, supported material values and light parameters in scene updates. [Finger colors and wrist falloff](Rig.md#check-the-wrist-fade) use the same path. Scripts can change these through a renderer-wide or indexed property block.

Try a [radial Image](UI.md#animate-a-radial-control) on a world-space Canvas. Change **Fill Amount** down to zero and back. Swap to a cached sprite, adjust **Pixels Per Unit Multiplier**, then try a sliced border with **Fill Center** off. The player rebuilds the affected graphic in place. RawImage UV changes also travel with the frame.

A new sprite outside the current snapshot, replacing a material texture or changing the active map keywords requires a new asset snapshot. The preview may briefly show **Receiving scene**. A texture edited in place may keep the same Unity reference. Use **Resync** to capture it again. The live path limits textures to 256 pixels. Verify fine normal details, blend order and size in the final standalone build.

## Preview a mesh edit

Try the [wave example](Rendering.md#change-a-mesh-at-runtime). Give two renderers the same mesh, then change a vertex on the shared mesh in Play Mode. Both copies should move. Add [a separate color stream](Rendering.md#override-a-vertex-channel) to one renderer. Only that copy should change color.

The host checks runtime meshes at the live update rate and readable persistent assets during the half-second scene audit. It sends each shared mesh once per edit. Subsequent sparse changes can send just the changed byte ranges. Larger messages arrive in parts. The Lens keeps drawing the previous frame until it receives all the parts in order.

Replacing a filter mesh or assigning a different override triggers an asset snapshot. Edits on the same mesh, including topology changes, can arrive without a restart. The [loopback comparison](../Validation/live-geometry.json) reads both renderers in the Simulator after eight steps. Six delta frames and one reassignment snapshot were sufficient.

Keep frequently edited meshes small. A snapshot or a complete update can hold up to 32 Mi characters. GPU-only changes have no updated Unity CPU data to send. Test those effects in a standalone export.

## Preview motion and effects

Change the size and rotation of a [mesh particle](Effects.md) in Play Mode. Clear the system and verify that the last batch disappears. The live player accepts up to 256 particle rows per system and uses the host’s current pose, mesh selection, velocity and color. Rebuild a development Lens from this release before sending three-axis data.

On an [XRI vignette](Rig.md#control-a-vignette), hold the aperture constant and change the edge color. Then adjust the opening and end the effect. Unity runs the providers and sends the current appearance. The live player draws the annulus relative to the viewer.

In the [27-step loopback test](../Validation/live-material.json), Lens Studio Simulator acknowledged the initial state, 16 updates without restarting and three necessary asset snapshots. The checks read material and lighting values, sprites, particle vertices and the motion overlay. Only replies from the native Simulator advanced the test. It runs on one computer and does not measure Wi-Fi or device performance.

## Enable a virtual touchscreen

For a game that reads `Touchscreen.current`, Input Actions or Enhanced Touch, turn on **Virtual touchscreen** in Play to Lens. Use matching packages and a freshly built host. Load [Glasswing](Touch.md), set a 16:10 Game view and enter Play Mode. Press on each side, move just one contact and then release it. A tracked hand can also cancel without completing the drag.

The relay delivers normalized positions to a temporary Input System device named `PolySpecsTouchscreen`. Unity applies them on the next player input update. `PlayToLens.TouchCount` reports held contacts on the Editor side. The virtual device does not affect the operating system or enable legacy touch emulation in Unity. Avoid binding multiple UI input modules to the same press.

On a game screen, the Lens sends the game-camera ray and its orientation. It omits tracked joints in physical room coordinates from that projected pointer. Use a spatial scene for XR Hands poses.

In [Glasswing’s 28-step loopback run](../Validation/live-wing.json), the native Simulator checked the two returned light positions for each pair, including a pair reached by direct contact. Unity received a canceled drag, matched all five pairs and restarted with no extra snapshot during the round.

The [loopback test](../Validation/live-material.json) includes seven input steps. The Editor received four starts, one move, one release and three cancellations, including two lost hand rays. The test uses synthetic input in Lens Studio Simulator. Real-device latency for this path remains unmeasured.

## Enable XR text input

The development host leaves keyboard input off by default. Start the session, then enable **XR text input** under **Development Lens** and build a new host. In an editor script, set `PlayToLens.TextInput = true` before `BuildHost`. Use the relay from the same kit.

1. Open [Beacon Atlas](Text.md). Confirm the active EventSystem uses `XRUIInputModule`.
2. Enter Play Mode. Press the call sign field from the Lens. Selecting the field in the Unity Inspector cannot start a remote keyboard session.
3. Type the code and submit it. The active client gets the keyboard. Unity checks the focused field, applies the change and sends the updated scene to paired clients.
4. Uncheck **XR text input** or choose **Forget keys** when finished. The latter also stops the session and invalidates credentials.

Use only non-sensitive test text. Every paired preview can see visible labels. The keyboard sends the value and selection to Unity, which applies the field’s validation rules. [Compare multiline fields, TMP validators and Return behavior](Composition.md#edit-through-play-to-lens).

Live editing is limited to 1,024 UTF-16 units per field. Password and read-only fields cannot accept live edits. A reconnect or full scene refresh ends the keyboard request. Press the field again to resume.

![Three successful transmissions in a live Lens Studio preview with Unity running the game](../docs/public/images/beacon-live.jpg)

## Optional TLS relay

Use **WSS relay** with a trusted server and a valid TLS certificate. The bundled Node entry point is `Playground/Packages/com.polyspecs.bridge/Tools~/relay.cjs`. Provide different random 24–128 character base64url keys for the Lens and Editor via `POLYSPECS_KEY` and `POLYSPECS_EDITOR_KEY`. Use `--host`, `--port`, `--cert` and `--key` for the listening address, port, certificate chain and private key path. In Unity enter the wss URL and the matching keys, then build a fresh host. Use short-lived credentials. The TLS relay reads session data. Rotate both credentials on the server when done.

## Diagnose a connection

| Symptom | Check |
| --- | --- |
| Waiting for Unity | Start the same session, check the address and credentials and allow the selected development port. A stale host needs a rebuild. |
| Check Wi-Fi link | Verify the address and network. If only Studio connects, try the WSS tunnel workflow. |
| Check relay | Verify the current WSS hostname, running tunnel, internet access and the device port. |
| Pairing failed | Check that the host matches this session and build it again after changing keys. |
| Paired with zero glasses | Count Lens Studio previews separately. A Studio-only connection can start scene and frame counters. |
| Connected with zero scenes | Enter Play Mode. Inspect the Unity Console for export errors. Click Resync and check the Lens logs. |
| Paired but no input | Enter Play Mode, resume if paused and close the Hands Simulator if it drives the same hand. Confirm the rig and input module. |
| Geometry or material edits missing | Try Resync. A fresh snapshot recompiles scene data. A new Lens runtime or extension requires a new host. |
| No keyboard | Check XR text input, rebuild the host, and use the Lens to press a supported field. Check Input Framework (Text) in the project permissions. |
| Repeated resync | Reduce scene complexity and textures. A live snapshot has a 32 MiB receiver guard. Network transfer, rendering and Editor simulation share the frame budget. |
| Faster in standalone | Editor simulation adds network round trips. Keep latency-sensitive trials separate. Audio in live mode plays in Unity. |

See [security](../SECURITY.md), [interaction setup](Hands.md), [feature coverage](Compatibility.md), [Snap networking](https://docs.lensstudio.com/develop/capabilities/cloud-networking-and-storage/networking/web-socket) and [Unity Play to Device](https://docs.unity3d.com/Packages/com.unity.polyspatial.visionos@4.0/manual/PlayToDevice.html).
