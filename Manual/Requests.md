# Read data over HTTPS

Use a UnityWebRequest coroutine to fetch a small public file in a standalone Lens. This example reads the PolySpecs icon as text and checks its format. The game can keep running if the request fails.

## Allow a destination

1. Open **Tools / PolySpecs / Build and Preview** and choose **Standalone game**.
2. Enter `https://polyspecs.dev` in **HTTPS origins**. Separate multiple entries with spaces. Each entry needs an exact DNS name on the default HTTPS port. Leave out paths and query strings.
3. Save the script below as **WebRead.cs** and attach it to a GameObject. Enter Play Mode. In the Unity Console, look for **Icon received**.
4. Exit Play Mode. Run **Analyze**, then **Build SPK**. Open the project in Lens Studio and use the **SPECS** simulator. Check the console for the same result.

```csharp
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;

public sealed class WebRead : MonoBehaviour
{
    public bool received;

    IEnumerator Start()
    {
        using (var request = UnityWebRequest.Get("https://polyspecs.dev/icon.svg"))
        {
            request.timeout = 10;
            yield return request.SendWebRequest();
            if (request.result != UnityWebRequest.Result.Success)
            {
                Debug.Log("Using the local fallback");
                yield break;
            }
            received = request.downloadHandler.text.StartsWith("<svg");
            Debug.Log(received ? "Icon received" : "Unexpected response");
        }
    }
}
```

To build from code, set [BuildOptions.webOrigins](https://polyspecs.dev/api/buildoptions/#webOrigins). In [batch mode](Build.md#automate-an-export), pass `-polyWebOrigins "https://polyspecs.dev"`. [PS197](https://polyspecs.dev/diagnostics/#PS197) means the export found a send operation without a valid list. Ordinary Unity Play Mode uses Unity’s networking and ignores the Lens list.

## Read the response

The bridge maps [UnityWebRequest](https://polyspecs.dev/bindings/unityengine-networking/) to Snap’s [InternetModule](https://developers.snap.com/spectacles/about-spectacles-features/apis/internet-access). Use [GET](https://docs.unity3d.com/6000.2/Documentation/ScriptReference/Networking.UnityWebRequest.Get.html) with a string URL and a DownloadHandlerBuffer. Inspect `result` and `responseCode` before reading `text` or `data`.

- **Completion.** Yield the operation or attach a `completed` callback. A waiting coroutine resumes first. A listener registered after completion runs immediately. The bridge reports start and completion progress.
- **Cancellation.** Set a timeout in unscaled seconds or call `Abort()`. Both end the Unity operation with a connection error. An outstanding platform request can finish in the background. Its result is discarded.
- **Errors.** Check `ProtocolError` for HTTP failures such as 404. An oversized body returns `DataProcessingError`. Missing connectivity, blocked origins and redirects return a connection error.
- **Memory.** Keep responses below 1,000,000 bytes and at most eight operations pending. The limit applies to the body delivered to gameplay. The underlying network stack can buffer more. Dispose requests and any separately retained handlers.

## Choose safe inputs

Use endpoints designed for public reads. The origin list applies to all translated code in this Lens. Keep credentials and tracking data out of URLs and headers. See [development security](https://polyspecs.dev/security/#standalone-web-requests) before sharing a project.

The current adapter supports UTF-8 text and byte arrays. It excludes redirects, custom ports, authentication headers, cookies, certificate overrides, uploads and streaming handlers. Use the final URL. Snap’s [Request API](https://developers.snap.com/lens-studio/api/lens-scripting/classes/Built-In.Request) does not offer HEAD.

## Check the example

The [combined guide test](https://polyspecs.dev/reports/guide-read.json) uses this script with [DockCue](Audio.md#attach-a-sound-to-a-target) and [GroupShift](Compute.md#move-a-group-of-transforms).

The [Simulator report](https://polyspecs.dev/reports/requests.json) covers a real HTTPS read, byte and text access, the order of callbacks, a missing file, cancellation and iterator cleanup. The same [test component](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/RequestTrial.cs) runs in Unity Play Mode. Repeat on the target network before depending on remote data in a game.
