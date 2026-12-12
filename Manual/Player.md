# Play to Lens

Run gameplay in the Unity Editor and render it on a paired development Lens. The Lens sends touch, hand input and optional surface hits back to the Editor. A dedicated development host accepts scene data and incremental frame updates. The player contains its own runtime. C# assemblies stay on the Mac.

Use this workflow to test native XRI, third-party C# or rapid edits. A scene that works with the Editor connected may still use APIs unavailable in a standalone build. Run **Analyze** and test a separate **Standalone** export before release.

![Live connection in the Unity Editor](../docs/public/images/polyspecs-live.png)

## Start locally

1. Open **Orbit Foundry** in Unity. Save it and exit Play Mode. Install Node.js 22.12+ and Lens Studio 5.25.2. Set `POLYSPECS_NODE` to the absolute Node executable path if your Unity Hub environment omits it.
2. Open **Tools / PolySpecs / Build and Preview / Play to Lens**. Choose **Simulator**, then **Start session**. The relay listens on `127.0.0.1:7568`.
3. Click **Build host SPK** for a checked development package or **Export host project** for a faster project-only iteration. Use a private, empty output directory. Keep the whole output out of source control.
4. Choose **Open Lens Studio**. If needed, open `Project/PolySpecs.esproj` from the build. Run the SPECS preview with experimental networking available. Wait for the Unity panel to read **Live**.
5. Enter Play Mode. Drag a planet onto a matching socket in preview. Check that the Unity scene responds and that **Input events** increases. Watch **Frame updates** as planets move. Pause Unity to inspect the scene.
6. Change an object’s transform or a label in Unity. Use **Resync** for a complete scene snapshot. A script recompile can interrupt Play Mode and reset game state. If pairing is interrupted, wait for the player to reconnect or restart the Lens.

## Move to glasses

1. Connect the glasses to Lens Studio with Snap’s [pairing guide](https://docs.lensstudio.com/get-started/connect-and-test/connect-lens-studio-to-specs). Both devices must be able to reach each other on a trusted private network. Guest isolation or a VPN may prevent this.
2. Stop the simulator session. Choose **Wi-Fi device**. Select the Mac's private IPv4 address on that network. Use **Refresh networks** if it changed. **Start session** starts the editor endpoint on loopback and the encrypted device endpoint on TCP 7569 at that address.
3. Build a **new** host and open that Lens Studio project. This connection uses a development WebSocket with application-level authenticated encryption. It requires experimental local networking support. A build targeting loopback points back at the glasses.
4. Use Snap’s [Send to SPECS](https://docs.lensstudio.com/get-started/connect-and-test/send-a-lens-to-specs) workflow. Keep Unity running. Enter Play Mode and check **Live**, then point, pinch and release. Turn your head and check the fingertip markers. Try both hands, **Show paths**, and right-hand V.
5. End with **Forget keys**. This stops the local session and invalidates its stored keys. Remove old private host outputs and the test Lens. Rebuild the host if the endpoint or pairing data changes. Ordinary gameplay changes can reuse the same host within that session.

A Wi-Fi host is for development. Do not publish it. A successful loopback session tests protocol compatibility. Actual network policy, reachability and frame rate need a device run.

## Optional TLS relay

Use **WSS relay** with a trusted server and a valid TLS certificate. The bundled Node entry point is `Playground/Packages/com.polyspecs.bridge/Tools~/relay.cjs`. Provide different random 24–128 character base64url keys for the Lens and Editor via `POLYSPECS_KEY` and `POLYSPECS_EDITOR_KEY`. Use `--host`, `--port`, `--cert` and `--key` for the listening address, port, certificate chain and private key path. In Unity enter the wss URL and the matching keys, then build a fresh host. Use short-lived credentials. The TLS relay reads session data. Rotate both credentials on the server when done.

## Diagnose a connection

| Symptom | Check |
| --- | --- |
| Waiting for Unity | Start the same session, check the address and credentials and allow the selected development port. A stale host needs a rebuild. |
| Live but no input | Enter Play Mode, resume if paused and close the Hands Simulator if it drives the same hand. Confirm the rig and input module. |
| Old geometry or materials | Try Resync. A fresh snapshot recompiles scene data. A new Lens runtime or extension requires a new host. |
| Repeated resync | Reduce scene complexity and textures. A live snapshot has a 32 MiB receiver guard. Network transfer, rendering and Editor simulation share the frame budget. |
| Faster in standalone | Editor simulation adds network round trips. Keep latency-sensitive trials separate. Audio in live mode plays in Unity. |

See [security](../SECURITY.md), [interaction setup](Hands.md), [feature coverage](Compatibility.md), [Snap networking](https://docs.lensstudio.com/develop/capabilities/cloud-networking-and-storage/networking/web-socket) and [Unity Play to Device](https://docs.unity3d.com/Packages/com.unity.polyspatial.visionos@4.0/manual/PlayToDevice.html).
