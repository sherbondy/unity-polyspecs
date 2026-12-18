using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Networking;

// The same client runs in Unity Play Mode and in an exported Lens. It only
// sends synthetic data to the private, ephemeral service in tools/http-lab.mjs.
public sealed class HttpTrial : MonoBehaviour
{
    public string origin;
    public bool extended;
    public int checks, transfers, received, callbacks;
    public bool complete;
    public string failure;
    public string stage;
    const string FormType = "application/x-www-form-urlencoded";

    sealed class BinaryPart : IMultipartFormSection
    {
        public string sectionName => "save";
        public string contentType => "application/test";
        public string fileName => "rune.bin";
        public byte[] sectionData => new byte[] { 65, 66, 67 };
    }

    sealed class Decoder : DownloadHandlerScript
    {
        public ulong length;
        public int total, sum;
        public bool finished;
        public Decoder() : base(new byte[5]) {}
        protected override void ReceiveContentLengthHeader(ulong size) { length = size; }
        protected override bool ReceiveData(byte[] data, int count)
        {
            if (finished || count > data.Length || count < 1) return false;
            for (int j = 0; j < count; j++) sum += data[j];
            total += count;
            return true;
        }
        protected override void CompleteContent() { finished = true; }
    }

    void Check(bool ok, string label)
    {
        ++checks;
        if (!ok && string.IsNullOrEmpty(failure)) failure = stage + " / " + label;
    }
    void OnDone(AsyncOperation op)
    {
        if (op.isDone && op.progress >= .99f) ++callbacks;
    }
    IEnumerator Send(UnityWebRequest r, string method, long status = 200)
    {
        ++transfers;
        if (r.timeout == 0) r.timeout = 8;
        r.SetRequestHeader("X-Lab", "first");
        r.SetRequestHeader("x-lab", "raven");
        r.SetRequestHeader("Authorization", "Bearer sample-only");
        Check(r.GetRequestHeader("X-Lab") == "raven" && r.isModifiable, "preflight");
        var op = r.SendWebRequest();
        op.completed += OnDone;
        yield return op;
        Check(r.responseCode == status && r.isDone && !r.isModifiable, "status " + r.responseCode);
        Check(r.result == (status >= 400 ? UnityWebRequest.Result.ProtocolError : UnityWebRequest.Result.Success),
            "result " + (r.error ?? "OK"));
        Check(r.GetResponseHeader("X-LAB-VERB") == method, "verb");
        Check(r.GetResponseHeader("X-Lab-Custom") == "yes" && r.GetResponseHeader("X-Lab-Auth") == "yes", "request headers");
        var headers = r.GetResponseHeaders();
        Check(headers != null && headers.Count >= 5 && headers.ContainsKey("x-lab-verb"), "response headers");
        Check(r.downloadProgress >= .99f && r.uploadProgress >= .99f && op.webRequest == r, "progress");
        ++received;
    }
    void Echo(UnityWebRequest r, string expected, string content)
    {
        var body = r.downloadHandler.text;
        Check(body == expected, "response body");
        Check(r.uploadedBytes == (ulong)Encoding.UTF8.GetByteCount(expected), "bytes sent");
        Check(r.GetResponseHeader("X-Lab-Type") == content, "upload type");
    }

    IEnumerator Start()
    {
        stage = "URI";
        var host = new Uri(origin + "/levels/start");
        var route = new Uri(host, "../echo?slot=4#fragment");
        Check(route.AbsolutePath == "/echo" && route.Query == "?slot=4" && route.Port == host.Port, "relative URI");
        Check(Uri.TryCreate(route.AbsoluteUri, UriKind.Absolute, out var parsed) && parsed == route, "parse");
        string api = origin + "/echo";
        using (var r = UnityWebRequest.Get(route))
        {
            r.redirectLimit = 5;
            Check(r.method == "GET" && r.uri.Host == "127.0.0.1" && r.redirectLimit == 5, "request URI");
            yield return Send(r, "GET");
            Check(r.GetResponseHeader("X-Lab-Route") == "/echo?slot=4", "path");
            Check(DownloadHandlerBuffer.GetContent(r) == "café / 雪", "UTF8");
            Check(r.downloadHandler.isDone && string.IsNullOrEmpty(r.downloadHandler.error), "handler completion");
            Check(r.downloadHandler.nativeData.Length == 11 && r.downloadHandler.nativeData[0] == 99, "native receive view");
        }
        stage = "JSON";
        string json = "{\"level\":3,\"title\":\"星\"}";
        using (var r = UnityWebRequest.Post(api, json, "application/json"))
        {
            yield return Send(r, "POST");
            Echo(r, json, "application/json");
            Check(r.uploadHandler.progress >= .99f, "upload handler completion " + r.uploadHandler.progress);
        }
        stage = "PUT";
        using (var r = UnityWebRequest.Put(new Uri(api), "🌱 / é"))
        {
            r.uploadHandler.contentType = "text/plain";
            r.SetRequestHeader("Content-Type", "text/test");
            yield return Send(r, "PUT");
            Echo(r, "🌱 / é", "text/test");
        }
        stage = "binary";
        var bytes = new byte[] { 0, 120, 255, 153 };
        using (var r = UnityWebRequest.Put(api, bytes))
        {
            yield return Send(r, "PUT");
            var copy = r.downloadHandler.data;
            Check(copy.Length == 4 && copy[0] == 0 && copy[2] == 255 && r.uploadedBytes == 4, "binary roundtrip");
            Check(Convert.ToBase64String(copy) == "AHj/mQ==" && Convert.FromBase64String("AHj/mQ==")[3] == 153, "Base64");
        }
        stage = "PATCH";
        var native = new NativeArray<byte>(bytes, Allocator.Persistent);
        var keep = new UploadHandlerRaw(native, true);
        using (var r = new UnityWebRequest(api, "patch", new DownloadHandlerBuffer(), keep))
        {
            r.disposeUploadHandlerOnDispose = false;
            yield return Send(r, "PATCH");
            Check(r.downloadHandler.data[3] == 153 && r.downloadedBytes == 4, "patch bytes");
        }
        Check(keep.data[1] == 120, "retained upload");
        keep.Dispose();
        stage = "DELETE";
        using (var r = UnityWebRequest.Delete(new Uri(api)))
        {
            Check(r.downloadHandler == null, "default handler");
            r.downloadHandler = new DownloadHandlerBuffer();
            yield return Send(r, "DELETE");
            Check(r.downloadHandler.text == "café / 雪", "delete response");
        }
        stage = "field map";
        var map = new Dictionary<string, string> { { "foo bar", "a+b /雪" }, { "red", "&" } };
        string encoded = "foo%20bar=a%2bb%20%2f%e9%9b%aa&red=%26";
        Check(Encoding.UTF8.GetString(UnityWebRequest.SerializeSimpleForm(map)) == encoded, "serialize");
        using (var r = UnityWebRequest.Post(route, map))
        {
            yield return Send(r, "POST");
            Echo(r, encoded, FormType);
        }
        stage = "escaped post";
        using (var r = UnityWebRequest.PostWwwForm(api, "a=b&c=3 x"))
        {
            yield return Send(r, "POST");
#if UNITY_6000_7_OR_NEWER
            Echo(r, "a=b&c=3%20x", FormType);
#else
            Echo(r, "a%3db%26c%3d3%20x", FormType);
#endif
        }
        stage = "WWWForm";
        var form = new WWWForm();
        form.AddField("text", "café", Encoding.UTF8);
        form.AddField("value", 5);
        Check(Encoding.UTF8.GetString(form.data) == "text=caf%c3%a9&value=5", "form fields");
        form.AddBinaryData("ink", new byte[] { 1, 2, 3 });
        string raw = Encoding.UTF8.GetString(form.data);
        Check(raw.Contains("filename=\"ink.dat\"") && raw.Contains("café"), "legacy form");
        using (var r = UnityWebRequest.Post(api, form))
        {
            yield return Send(r, "POST");
            Echo(r, raw, form.headers["Content-Type"]);
        }
        stage = "section post";
        var sections = new List<IMultipartFormSection> {
            new MultipartFormDataSection("name", "a b"),
            new MultipartFormFileSection("thumbnail", new byte[] { 9, 8 }, "x.bin", "application/custom"),
            new BinaryPart()
        };
        var bound = Encoding.ASCII.GetBytes("localBoundary");
        var wire = Encoding.UTF8.GetString(UnityWebRequest.SerializeFormSections(sections, bound));
        Check(wire.Contains("name=\"save\"; filename=\"rune.bin\"") && wire.EndsWith("--localBoundary--" + "\r\n"), "wire format");
        Check(UnityWebRequest.GenerateBoundary().Length == 40, "generated boundary");
        using (var r = UnityWebRequest.Post(api, sections, bound))
        {
            yield return Send(r, "POST");
            Echo(r, wire, "multipart/form-data; boundary=localBoundary");
        }
        stage = "protocol error";
        using (var r = UnityWebRequest.Get(origin + "/bad"))
        {
            yield return Send(r, "GET", 422);
            Check(!string.IsNullOrEmpty(r.error) && r.downloadHandler.text == "invalid", "error body");
        }
        stage = "empty";
        using (var r = UnityWebRequest.Get(origin + "/empty"))
        {
            yield return Send(r, "GET", 204);
            Check(r.downloadedBytes == 0 && r.downloadHandler.text == "", "no content");
        }
        stage = "charset";
        using (var r = UnityWebRequest.Get(origin + "/latin"))
        {
            yield return Send(r, "GET");
            Check(r.downloadHandler.text == "café", "ISO 8859-1");
        }
        stage = "file transfer";
        var path = Path.Combine(Application.temporaryCachePath, "polyspecs-http-check.bin");
        try
        {
            File.WriteAllBytes(path, bytes);
            using (var r = new UnityWebRequest(api, "PUT", new DownloadHandlerBuffer(), new UploadHandlerFile(path)))
            {
                yield return Send(r, "PUT");
                Check(r.uploadedBytes == 4 && r.downloadHandler.data[2] == 255, "upload file");
            }
            using (var r = new UnityWebRequest(origin + "/bytes", "GET", new DownloadHandlerFile(path, true), null))
            {
                yield return Send(r, "GET");
                var data = File.ReadAllBytes(path);
                Check(data.Length == 17 && data[4] == 0 && data[16] == 77, "download append");
            }
        }
        finally { if (File.Exists(path)) File.Delete(path); }
        stage = "script callbacks";
        var decoder = new Decoder();
        using (var r = new UnityWebRequest(origin + "/bytes", "GET", decoder, null))
        {
            yield return Send(r, "GET");
            Check(decoder.total == 13 && decoder.length == 13 && decoder.finished && decoder.sum == 791, "chunk delivery");
        }
        stage = "texture";
        using (var r = UnityWebRequestTexture.GetTexture(origin + "/tile.png", false))
        {
            yield return Send(r, "GET");
            var t = DownloadHandlerTexture.GetContent(r);
            Check(((DownloadHandlerTexture)r.downloadHandler).texture == t, "texture ownership");
            Check(t.width == 2 && t.height == 2 && t.isReadable, "image dimensions");
            var bottom = t.GetPixel(0, 0);
            var top = t.GetPixel(0, 1);
            Check(bottom.b > .95f && bottom.r < .05f && top.r > .95f && top.b < .05f, "image orientation");
            Destroy(t);
        }
        stage = "downloaded WAV";
        using (var r = UnityWebRequestMultimedia.GetAudioClip(origin + "/blank.wav", AudioType.WAV))
        {
            yield return Send(r, "GET");
            var clip = DownloadHandlerAudioClip.GetContent(r);
            Check(((DownloadHandlerAudioClip)r.downloadHandler).audioClip == clip, "clip ownership");
            Check(clip != null && clip.channels == 1 && clip.samples > 0 && clip.frequency > 0 &&
                Mathf.Abs(clip.length - .125f) < .001f && clip.loadState == AudioDataLoadState.Loaded, "decoded clip");
            if (clip != null) Destroy(clip);
        }
        stage = "conditional";
        using (var r = UnityWebRequest.Get(origin + "/cached"))
        {
            r.SetRequestHeader("If-None-Match", "\"slot-11\"");
            r.SetRequestHeader("Accept-Language", "fr-CA");
            yield return Send(r, "GET", 304);
            Check(r.GetResponseHeader("ETag") == "\"slot-11\"" && r.downloadedBytes == 0, "not modified");
        }
        stage = "range";
        using (var r = UnityWebRequest.Get(origin + "/partial"))
        {
            r.SetRequestHeader("Range", "bytes=1-4");
            yield return Send(r, "GET", 206);
            Check(r.GetResponseHeader("Content-Range") == "bytes 1-4/6" && r.downloadHandler.text == "bcde", "partial");
        }
        stage = "GET redirect";
        using (var r = UnityWebRequest.Get(origin + "/redirect/302"))
        {
            yield return Send(r, "GET");
            Check(r.downloadHandler.text == "café / 雪", "default follow");
        }
        if (extended) yield return Extended(api);
        stage = "timeout";
        using (var r = UnityWebRequest.Get(origin + "/slow"))
        {
            r.timeout = 1;
#pragma warning disable CS0618
            var pending = r.Send();
#pragma warning restore CS0618
            yield return pending;
            Check(pending.isDone && pending is UnityWebRequestAsyncOperation, "legacy operation");
            Check(r.result == UnityWebRequest.Result.ConnectionError && !string.IsNullOrEmpty(r.error), "deadline");
        }
        stage = "cancel";
        using (var r = UnityWebRequest.Get(origin + "/slow"))
        {
            var op = r.SendWebRequest();
            r.Abort();
            yield return op;
            Check(r.result == UnityWebRequest.Result.ConnectionError && op.isDone, "cancel");
        }
        yield return null;
        Check(callbacks == transfers && received == transfers, "completion count");
        complete = true;
    }

    IEnumerator Extended(string api)
    {
        stage = "HEAD";
        using (var r = UnityWebRequest.Head(new Uri(api)))
        {
            yield return Send(r, "HEAD");
            Check(r.downloadedBytes == 0 && r.GetResponseHeader("Content-Length") == "11", "body omitted");
        }
        stage = "OPTIONS";
        using (var r = new UnityWebRequest(api, "OPTIONS", new DownloadHandlerBuffer(), null))
        {
            yield return Send(r, "OPTIONS");
            Check(r.downloadHandler.text == "café / 雪", "options response");
        }
        foreach (var method in new[] { "MERGE", "PROPFIND" })
        {
            stage = method;
            using (var r = new UnityWebRequest(api, method, new DownloadHandlerBuffer(), new UploadHandlerRaw(Encoding.UTF8.GetBytes("gem"))))
            {
                yield return Send(r, method);
                Check(r.downloadHandler.text == "gem" && r.uploadedBytes == 3, "custom method payload");
            }
        }
        foreach (var code in new[] { 301, 302, 303, 307, 308 })
        foreach (var method in new[] { "GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS" })
        {
            stage = "redirect " + code + " " + method;
            bool body = method == "POST" || method == "PUT" || method == "DELETE" || method == "PATCH";
            var upload = body ? new UploadHandlerRaw(Encoding.UTF8.GetBytes("gold")) : null;
            var url = origin + "/redirect/" + code;
            using (var r = new UnityWebRequest(url, method, new DownloadHandlerBuffer(), upload))
            {
                bool convert = (code == 302 || code == 303) && (method == "POST" || method == "PUT");
                bool resend = code == 307 && body;
                yield return Send(r, convert ? "GET" : method);
                Check(method == "HEAD" ? r.downloadedBytes == 0 :
                    r.downloadHandler.text == (resend ? "gold" : "café / 雪"), "redirect body");
                Check(r.url == api + "?arrived=" + code, "redirect URL");
                Check(r.uploadedBytes == (resend ? 4UL : 0UL), "upload count");
                Check(r.GetResponseHeader("X-Lab-Bytes") == (resend ? "4" : "0"), "server byte count");
            }
        }
        for (int limit = 0; limit <= 2; ++limit)
        {
            stage = "limit " + limit;
            using (var r = UnityWebRequest.Get(origin + "/hop"))
            {
                r.redirectLimit = limit;
                yield return r.SendWebRequest();
                Check(limit < 2 ? r.result == UnityWebRequest.Result.ConnectionError &&
                    r.responseCode == (limit == 0 ? 307 : 308) : r.result == UnityWebRequest.Result.Success, "hop limit");
            }
        }
        stage = "cookie";
        using (var r = UnityWebRequest.Get(origin + "/session"))
        {
            yield return Send(r, "GET");
            Check(r.GetResponseHeader("Set-Cookie").Contains("sample=green"), "session response");
        }
        using (var r = UnityWebRequest.Get(api))
        {
            yield return Send(r, "GET");
            Check(r.GetResponseHeader("X-Lab-Cookie") == "yes", "send cookie");
        }
        UnityWebRequest.ClearCookieCache(new Uri(origin));
        using (var r = UnityWebRequest.Get(api))
        {
            yield return Send(r, "GET");
            Check(r.GetResponseHeader("X-Lab-Cookie") == "no", "clear cookie");
        }
        using (var r = UnityWebRequest.Get(origin + "/session"))
        {
            yield return Send(r, "GET");
            Check(r.GetResponseHeader("Set-Cookie").Contains("sample=green"), "second cookie");
        }
        UnityWebRequest.ClearCookieCache();
        using (var r = UnityWebRequest.Get(api))
        {
            yield return Send(r, "GET");
            Check(r.GetResponseHeader("X-Lab-Cookie") == "no", "clear all cookies");
        }
    }
}
