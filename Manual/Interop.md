# Lens SDK interop

Use named messages where a portable Unity script needs a platform-specific operation. Keep interaction and game state in C#. Isolate Lens APIs in a small, reviewed JavaScript extension. Both standalone and live hosts support the channel.

For plane detection, raycasts and world anchors, start with [AR Foundation](Tabletop.md). The standalone bridge calls the Lens providers for these operations. No message handler is needed.

## Round-trip a message

Create **EchoProbe.cs** and attach it to a visible GameObject in a portable scene. Assign a TextMesh to the label. The bundled extension already responds to the topic `echo`.

```csharp
using PolySpecs;
using UnityEngine;

public sealed class EchoProbe : MonoBehaviour
{
    public TextMesh label;

    void Start()
    {
        LensBridge.Send("echo", "Handshake received");
    }

    void Update()
    {
        label.text = LensBridge.Read("echo", "Waiting for Lens");
    }
}
```

In plain Unity Play Mode you can simulate the reply on the main thread with `LensBridge.Receive("echo", "Editor reply")`. A connected host forwards outbound messages to Lens Studio. In a standalone Lens, the runtime queues an inbound message for the next script update. For one-off events use `void OnLensMessage(string topic, string value)` in a standalone behavior.

## Supply a custom extension

Save a file beside the project’s own build scripts. Define exactly one function named `polyExtension`. It is included at build time. This extension replies with the Lens runtime clock when it receives a request.

```javascript
function polyExtension(topic, payload, post, objects) {
    if (topic === "clock.read") {
        post("clock.seconds", String(getTime()))
    }
    if (topic === "echo") {
        post("echo", payload)
    }
}
```

Set the **Extension** file in the build panel’s advanced settings, use `BuildOptions.extension` or pass `-polyExtension` to the batch entry point. Rebuild the standalone package or live host after changing extension code. In your C# behavior, send `clock.read` and read `clock.seconds`. A string reply can arrive later. Keep a meaningful default and avoid sending a request every frame.

The last argument exposes live host entries indexed by the exported node ID. It is a low-level implementation detail. Nodes can be replaced during resync. Avoid retaining object pointers across snapshots.

## Inject a camera touch

In an active host or player, `global.PolySpecs.touch(source, x, y, phase)` takes a nonnegative 32-bit signed integer ID, a normalized position with a lower-left origin and one of `down`, `move`, `up` or `cancel`. Use a distinct source per contact. The camera ray still has to land on the game. See [the touch walkthrough](Touch.md#feed-a-reproducible-test). For a private live session, turn on **Virtual touchscreen** to read the events as Unity Input System touches.

For a camera game on a panel, [project a game position](Touch.md#aim-at-a-point-on-the-game-screen) with `global.PolySpecs.gameToScreen(u, v)` before sending the touch. Recompute the position each frame as the panel or camera moves. Check for `null` before reading `x` and `y`.

## Keep the channel bounded

Topics are 1–64 characters. A payload is at most 4,096 characters. The C# inbox retains the latest value for up to 128 distinct topics. Reuse topic names, avoid secrets and validate replies before changing game state. Pack repeated events with an explicit sequence if you rely on polling.

## Use the world query bridge

Enable **World Queries** on PolyHands. On supported devices a recent hit supplies a position and normal in the same world coordinates as the rest of the Unity scene. A hit expires after 0.25 seconds. Use an explicit placement action, so loss of tracking does not jump content to the origin.

```csharp
using PolySpecs;
using UnityEngine;

public sealed class PlaceOnSurface : MonoBehaviour
{
    void Update()
    {
        if (!SpecsInput.Down || !SpecsSurface.Available)
            return;
        transform.position = SpecsSurface.Point;
        transform.up = SpecsSurface.Normal;
    }
}
```

Signal Garden demonstrates optional placement. A transient surface hit does not persist between launches. Check platform permissions, occlusion, lighting and tracking quality on the intended device.

## Platform references

[Gesture Module](https://docs.lensstudio.com/develop/capabilities/interaction/gesture-module) · [World Query](https://developers.snap.com/spectacles/about-spectacles-features/apis/world-query) · [Permission overview](https://docs.lensstudio.com/publish/permissions-and-privacy/permissions-overview) · [Specs NDK](https://docs.lensstudio.com/develop/specs-ndk/get-started/first-build)
