# Send web requests

Keep the Unity code that talks to your API. A standalone Lens routes [UnityWebRequest](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Networking.UnityWebRequest.html) through Snap’s [InternetModule](https://docs.lensstudio.com/develop/capabilities/cloud-networking-and-storage/networking/internet-access). Choose the transport per origin. Unity Play Mode continues to use Unity networking.

| Your service needs | Setup |
| --- | --- |
| GET, POST, PUT, PATCH or DELETE at a known final URL | Add the destination to **Web origins**. |
| HEAD, OPTIONS, other application methods or control of each redirect | [Install the endpoint](#handle-additional-methods) on that origin. List the origin in both fields. |
| Bundled files or local saves | Use a local `file:` URI with GET. Leave network access off. |

## Allow a destination

1. Open **Tools / PolySpecs / Build and Preview**. Choose **Standalone game**.
2. Open **Content and networking** and enter `https://polyspecs.dev` in **Web origins**. Separate multiple origins with spaces. Include the scheme, host and optional port, as in `https://api.example.com:8443`. Omit paths, trailing slashes, credentials, queries and wildcards.
3. Save this example as **WebRead.cs**, attach it to a GameObject and enter Play Mode. Look for **Icon received** in the Console.
4. Exit Play Mode. Run **Analyze**, then **Build SPK**. Open the generated project in Lens Studio and look for the same result in the SPECS Simulator.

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

## Send JSON and inspect headers

Replace the example origin with your own service and enable it in the build. This coroutine uses a PUT upload, a conditional header and an ETag from the response. The same request constructor accepts a method string such as `PATCH` or `OPTIONS`. A GET or HEAD must have no upload body.

```csharp
using System.Collections;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

public sealed class SaveGame : MonoBehaviour
{
    public IEnumerator Upload(string json, string etag)
    {
        using (var r = new UnityWebRequest("https://api.example.com/save", "PUT"))
        {
            r.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(json));
            r.downloadHandler = new DownloadHandlerBuffer();
            r.SetRequestHeader("Content-Type", "application/json");
            if (!string.IsNullOrEmpty(etag))
                r.SetRequestHeader("If-Match", etag);
            r.timeout = 15;
            yield return r.SendWebRequest();
            if (r.responseCode == 412)
                Debug.Log("Reload the cloud save before retrying.");
            else if (r.result == UnityWebRequest.Result.Success)
                Debug.Log("Saved version " + r.GetResponseHeader("ETag"));
            else
                Debug.LogWarning("Save failed with status " + r.responseCode);
        }
    }
}
```

Keep header names to HTTP tokens and values to printable ASCII. A missing name or null value raises `ArgumentException`. A malformed name, invalid character or attempt to change a sent request raises `InvalidOperationException`. Set the method, handlers, timeout and headers before calling `SendWebRequest()`. Start a new request for each retry.

Call [SetRequestHeader](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Networking.UnityWebRequest.SetRequestHeader.html) before sending. Names are case insensitive. An explicit `Content-Type` takes precedence over the upload handler. Use `GetResponseHeaders()` for the headers available to the Lens. The transport owns `Host`, `Content-Length`, connection and transfer headers, `Expect`, `Proxy-*` and `Sec-*`. The endpoint also reserves forwarding and origin metadata.

## Handle additional methods

Snap’s [Request specification](https://docs.lensstudio.com/api/lens-scripting/Request) lists GET, POST, PUT, DELETE and PATCH. The tested SPECS 27 Simulator rejects HEAD and OPTIONS on the direct transport. Direct Fetch can follow a redirect before reporting the response, even with a manual redirect policy. **Use direct requests only when you trust the entire redirect chain.** Final URL checks cannot prevent a request already sent by the platform.

For a service you operate, copy [http-adapter.mjs](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Packages/com.polyspecs.bridge/Tools~/http-adapter.mjs) from the SDK’s `Tools~` directory into your server. It accepts a binary POST at a fixed path on the same origin. It calls your normal route handler with the original method, path, headers and bytes. It never fetches a supplied URL. The same setup works for every library that calls UnityWebRequest.

```javascript
import { createPolySpecsEndpoint, endpointPath } from './http-adapter.mjs';
import { handleGameRequest } from './game-routes.mjs';

const lens = createPolySpecsEndpoint({
    origin: 'https://api.example.com',
    dispatch: handleGameRequest,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxRequestBytes: 2_000_000,
    maxResponseBytes: 4_000_000
});

export function handle(request) {
    if (new URL(request.url).pathname === endpointPath)
        return lens(request);
    return handleGameRequest(request);
}
```

1. Supply a Fetch-compatible `handleGameRequest(Request)` that authorizes **each decoded request** and returns a `Response`. Limit routes and body sizes. The envelope is untrusted input. Never grant access based on forwarding headers.
2. Serve `POST /.well-known/polyspecs/http` without redirects, including at the CDN. Use HTTPS. The server can enable more method tokens allowed by its Fetch implementation. CONNECT, TRACE and TRACK are excluded.
3. Add `https://api.example.com` to both **Web origins** and **HTTP adapter origins**. Every request to that origin takes this route. Add all origins in a controlled redirect chain to both lists.
4. Build again. Test a HEAD, an OPTIONS and a redirect with `redirectLimit = 0`. Check your server logs for the inner method, status and byte count. A third-party service without this endpoint remains subject to the direct host’s limits.

## Send a form

In a coroutine, use a `Dictionary<string, string>` from `System.Collections.Generic` for values typed by players. Unity escapes the separators inside each key or value. For example, this sends `player=A%26B&team=red%3d1` in the Unity 6.7 comparison.

```csharp
var fields = new Dictionary<string, string>
{
    { "player", "A&B" },
    { "team", "red=1" }
};
using var request = UnityWebRequest.Post(url, fields);
yield return request.SendWebRequest();
```

If you already have a string of fields, Unity 6.7’s [`PostWwwForm(url, "a=b&c=3 x")`](https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/networking/unitywebrequest/postwwwform) keeps `=` and `&` as delimiters and sends `a=b&c=3%20x`. A literal plus sign becomes `%2b`. For an already encoded body, pass the string and its content type to the [three-argument `Post` overload](https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/networking/unitywebrequest/post). The Lens uses the form encoder compiled from your Unity installation. [Inspect the transfer checks](../Validation/simulator/transport-transfer.json).

## Redirects and cookies

For responses visible to the bridge, [redirectLimit](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Networking.UnityWebRequest-redirectLimit.html) defaults to 32. Zero rejects the first redirect. Unity accepts positive limits up to 128. A higher value raises `ArgumentException`. Negative values become `-1`, which permits unlimited hops. Set a timeout for this case. Relative locations resolve against the previous request. A new destination must be enabled. HTTPS cannot downgrade to HTTP. Only a small set of representation and range headers crosses origins. Authorization, custom headers and explicit cookies are removed on an origin change. A 307 can still resend the body.

| Status | Next method and body in the Unity 6.7 comparison |
| --- | --- |
| 301, 308 | Keep the method and discard the upload. |
| 302, 303 | Switch POST and PUT to GET. Keep other methods. Discard the upload. |
| 307 | Keep the method and resend the upload. |

Cookies visible to PolySpecs are scoped to the exact origin in the current player. Path, Secure, expiry and Max-Age affect reuse. An explicit `Cookie` header takes precedence. Use `ClearCookieCache()` to clear this cache. Direct hosts can hide or manage cookies separately. See [development security](https://polyspecs.dev/security/#standalone-web-requests).

## Choose a handler

| Data | Unity API and behavior |
| --- | --- |
| Text, JSON and binary | `DownloadHandlerBuffer` exposes `text`, `data` and a read-only `nativeData` view. Copy data you need after disposal. |
| Uploads | `UploadHandlerRaw` accepts bytes and NativeArray data. Use `UploadHandlerFile` for a local path. Form posts, multipart sections and form encoding use the [networking bindings](https://polyspecs.dev/bindings/unityengine-networking/). |
| Files | `DownloadHandlerFile` writes to game storage. Use `Application.persistentDataPath` for saves. Bundled `StreamingAssets` are read-only. |
| Custom readers | `DownloadHandlerScript` receives buffered data in callbacks on the game thread. A false return from `ReceiveData` fails processing. |
| Images | `UnityWebRequestTexture` uses the Lens decoder. Keep decoded images within 4,096 pixels per axis and 4,194,304 pixels total. |
| [AssetBundles](AssetBundles.md) | Use `UnityWebRequestAssetBundle.GetAssetBundle` for UnityFS data. Specify a hash or version to use the cache and supply a CRC to validate downloaded data. |
| Audio | `UnityWebRequestMultimedia` preserves interleaved PCM WAV (8, 16, 24 or 32 bit) and float WAV (32 or 64 bit), including supported extensible headers. Other codecs depend on the Lens decoder. Even with `streamAudio`, the response buffers first. Check [sample access and playback](Audio.md#generate-and-edit-clips). |

Dispose requests with `using`. A request disposes its handlers unless you change the corresponding disposal flags. Yield the operation, attach `completed` or use a compatible async library. Check `result` before reading a response. HTTP 4xx and 5xx responses report `ProtocolError`. Decode failures and configured size overruns report `DataProcessingError`. Denied destinations, timeouts and `Abort()` report `ConnectionError`. Cancellation detaches the operation. The underlying platform transfer may finish in the background.

## Set build options

Set [BuildOptions.webOrigins](https://polyspecs.dev/api/buildoptions/#webOrigins) from code or use the [batch exporter](Build.md#automate-an-export). [PS197](https://polyspecs.dev/diagnostics/#PS197) identifies missing or invalid destinations.

| Inspector | Batch flag | Default |
| --- | --- | --- |
| Web origins | `-polyWebOrigins "https://api.example.com"` | No network origins |
| HTTP adapter origins | `-polyWebAdapterOrigins "https://api.example.com"` | Direct |
| Response limit (bytes) | `-polyWebResponseBytes 4000000` | 0 removes the extra bridge limit |
| Experimental HTTP | `-polyAllowInsecureWeb` | Off |

The byte limit applies to the downloaded payload. The host can buffer more before the bridge sees it. Budget for decoded textures and audio separately. Use plain HTTP only for private development with Snap Experimental APIs enabled. The platform controls TLS trust, wire framing, compression, 100-continue negotiation and transfer progress. Custom certificate validation and true incremental network streaming remain unavailable.

## Check the example

The [combined guide test](../Validation/simulator/guide-read.json) runs WebRead with [DockCue](Audio.md#attach-a-sound-to-a-target) and [GroupShift](Compute.md#move-a-group-of-transforms). The [comparison report](../Validation/http-evidence.json) covers 1,148 checks in Unity 6.7 Play Mode and Lens Studio Simulator. They include public HTTPS, local files, request construction, direct requests and the same-origin endpoint. The [HTTP test component](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/HttpTrial.cs) exercises 35 method and redirect combinations. Repeat the flow on your target network and physical glasses.

The [argument and lifetime check](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/headers.json) compares 78 checks and 309 values, including exceptions before and after a send. The [disposal test](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/simulator/ownership.json) counts managed overrides reached through base handler references. The [AssetBundle tests](AssetBundles.md#check-the-evidence) cover file and HTTP transfers.

### Read the coverage report

The [Unity 6.7 LTS test set](../Validation/bindings67.json) reached **85 of 89** public `UnityWebRequest` methods. The four remaining methods read or set `httpForcedVersion` and read response trailers with `GetResponseTrailer` or `GetResponseTrailers`. These operations are unavailable in this build. The platform selects the wire protocol. Use ordinary response headers for metadata you need before reading the body.

The [Unity 6.2 network suite](../Validation/api-surface.json) also measures handlers, form data and bundle downloads. A declaration counts once if a call or field access reached it or the Simulator entered its managed body.

| Unity 6.2 declarations | Observed | How to read the result |
| --- | --- | --- |
| UnityWebRequest | 85 of 85 | Includes the constructor overloads and error cases. |
| Handlers, form data and related types | 93 of 93 | 89 appeared at executed call sites. Four additional disposal overrides ran through base references. |
| AssetBundle requests and download handler | 20 of 20 | All ten factories and ten handler members ran. |

These counts cover the named APIs, with each overload counted separately. They exclude unrelated networking classes such as the TLS certificate handler. [Record the calls in your own Lens](Usage.md#record-calls-in-a-running-lens) and compare responses with your service. These measurements leave platform TLS, streaming and automatic redirects subject to the limits above.
