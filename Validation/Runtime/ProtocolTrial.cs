#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

// Replay the same calls in the Editor and a signed Lens. The loopback
// lab uses raw trailing fields for Unity and the local endpoint for Lens.
public sealed class ProtocolTrial : MonoBehaviour
{
    public string origin;
    public int checks, count, completions;
    public bool complete;
    [System.NonSerialized] public string failure;
    public float[] samples = new float[2048];

    void Record(int value) => samples[count++] = value;

    // Preserve exact UTF-16 data, including null versus empty values.
    void Text(string value)
    {
        Record(value == null ? -1 : value.Length);
        for (int i = 0; i < 20; i++) Record(value != null && i < value.Length ? value[i] : 0);
        if (value != null && value.Length > 20) failure = "Field overflow";
    }

    void Check(bool condition, string topic)
    {
        checks++;
        if (!condition && failure == null) failure = topic;
    }

    void Finished(AsyncOperation operation)
    {
        completions++;
        var request = ((UnityWebRequestAsyncOperation)operation).webRequest;
        Text(request.GetResponseTrailer("X-Round"));
    }

    IEnumerator Start()
    {
        using (var settings = UnityWebRequest.Get(origin))
        {
            Check(settings.httpForcedVersion == HttpForcedVersion.NotForced, "negotiation");
            settings.httpForcedVersion = HttpForcedVersion.HTTP1_0;
            Check(settings.httpForcedVersion == HttpForcedVersion.HTTP1_0, "1.0");
            settings.httpForcedVersion = HttpForcedVersion.HTTP2;
            Check(settings.httpForcedVersion == HttpForcedVersion.HTTP2, "2.0");
            settings.httpForcedVersion = (HttpForcedVersion)99;
            Check((int)settings.httpForcedVersion == 99, "raw version");
            settings.httpForcedVersion = HttpForcedVersion.NotForced;
            Check(settings.httpForcedVersion == HttpForcedVersion.NotForced, "restore");
        }
        string[] paths = { "final", "empty", "redirect", "reject", "body" };
        for (int i = 0; i < paths.Length; i++)
        {
            string path = paths[i];
            string url = origin + "/trailers/" + path;
            var expected = i == 0 ? HttpForcedVersion.NotForced : HttpForcedVersion.HTTP1_1;
            using (var r = path == "body" ? UnityWebRequest.Put(url, new byte[]{0,1,255}) : UnityWebRequest.Get(url))
            {
                r.timeout = 8;
                r.httpForcedVersion = expected;
                Check(r.GetResponseTrailers() == null && r.GetResponseTrailer("X-Dup") == null, "before send");
                var pending = r.SendWebRequest();
                pending.completed += Finished;
                bool locked = false;
                try { r.httpForcedVersion = HttpForcedVersion.HTTP2; }
                catch (InvalidOperationException) { locked = true; }
                Check(locked, "version locked");
                yield return pending;
                yield return null;
                Check(completions == i + 1, "completion");
                Check(r.httpForcedVersion == expected, "version retained");
                Check(r.responseCode == (path == "reject" ? 422 : 200), "response status");
                Check(r.result == (path == "reject" ? UnityWebRequest.Result.ProtocolError : UnityWebRequest.Result.Success), "result");
                Check(r.GetResponseHeader("X-Line") == "before" && r.GetResponseHeader("X-Round") == null, "header isolation");
                Check(r.GetResponseTrailer("X-Stale") == null && r.GetResponseTrailer("X-Missing") == null, "latest response");
                var fields = r.GetResponseTrailers();
                if (path == "empty")
                    Check(fields == null, "empty dictionary");
                else
                {
                    Check(fields != null && fields.ContainsKey("X-rOuNd") && fields["x-round"] == "5", "dictionary");
                    Check(r.GetResponseTrailer("x-LINE") == "after", "trailer");
                    fields["X-Round"] = "changed";
                    Check(r.GetResponseTrailer("X-Round") == "5" && r.GetResponseTrailers()["X-ROUND"] == "5", "detached copy");
                }
                Record((int)r.httpForcedVersion);
                Record((int)r.result);
                Record((int)r.responseCode);
                Record((int)r.downloadedBytes);
                Record(fields == null ? -1 : fields.Count);
                Text(r.GetResponseHeader("X-Line"));
                Text(r.GetResponseTrailer("X-line"));
                Text(r.GetResponseTrailer("X-DUP"));
                Text(r.GetResponseTrailer("X-Size"));
                Text(r.GetResponseTrailer("X-Round"));
            }
        }
        complete = true;
    }
}
#endif
