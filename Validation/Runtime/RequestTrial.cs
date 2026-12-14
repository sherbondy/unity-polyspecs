using System;
using System.Collections;
using UnityEngine;
using UnityEngine.Networking;

public sealed class RequestTrial : MonoBehaviour
{
    const string Origin = "https://polyspecs.dev";
    const string Icon = Origin + "/icon.svg";
    [NonSerialized] public int checks, callbacks, bytes;
    [NonSerialized] public string failure;
    [NonSerialized] public bool complete;

    void Check(bool ok, string reason)
    {
        if (!ok && string.IsNullOrEmpty(failure)) failure = reason;
        ++checks;
    }

    int callbackFrame;
    void Received(AsyncOperation op)
    {
        callbacks++;
        callbackFrame = Time.frameCount;
        Check(op.isDone && op.progress >= .99f, "completion");
    }

    int unwound;
    IEnumerator Protected(bool fail)
    {
        try
        {
            yield return 19;
            if (fail) throw new Exception("test");
        }
        finally { ++unwound; }
    }

    IEnumerator Start()
    {
        var normal = Protected(false);
        Check(normal.MoveNext() && (int)normal.Current == 19 && unwound == 0, "protected yield");
        Check(!normal.MoveNext() && unwound == 1, "normal finally");
        var exceptional = Protected(true);
        bool caught = false;
        Check(exceptional.MoveNext() && unwound == 1, "fault setup");
        try { exceptional.MoveNext(); }
        catch (Exception) { caught = true; }
        Check(caught && unwound == 2, "fault finally");
        var escaped = UnityWebRequest.EscapeURL("A+B Café");
        Check(escaped == "A%2bB+Caf%c3%a9" && UnityWebRequest.UnEscapeURL(escaped) == "A+B Café", "encoding");
        DownloadHandler keep;
        using (var read = UnityWebRequest.Get(Icon))
        {
            read.timeout = 15;
            read.SetRequestHeader("Accept", "image/svg+xml");
            read.disposeDownloadHandlerOnDispose = false;
            keep = read.downloadHandler;
            Check(read.GetRequestHeader("accept") == "image/svg+xml", "header");
            Check(read.isModifiable && read.method == "GET" && read.timeout == 15 && !read.isDone, "before");
            var op = read.SendWebRequest();
            Check(op.webRequest == read && !read.isModifiable, "request identity");
            op.completed += Received;
            yield return op;
            Check(read.result == UnityWebRequest.Result.Success && read.error == null && read.responseCode == 200, "GET");
            Check(read.isDone && keep.isDone && read.downloadProgress >= .99f, "complete");
            var resumeFrame = Time.frameCount;
            int onResume = callbacks;
            yield return null;
            Check(onResume == 0 && callbacks == 1 && callbackFrame == resumeFrame, "callback order");
            Check(read.GetResponseHeader("CONTENT-TYPE").Contains("image/svg+xml"), "type");
            Check(read.GetResponseHeaders().Count > 0, "headers");
            var data = keep.data;
            bytes = data.Length;
            Check(read.downloadedBytes == (ulong)bytes && bytes > 100 && data[0] == 60, "bytes");
            data[0] = 0;
            Check(keep.data[0] == 60 && keep.text.StartsWith("<svg"), "copy");
            Check(keep.text == DownloadHandlerBuffer.GetContent(read), "text");
        }
        Check(keep.text.Contains("brand-mark"), "retained");
        keep.Dispose();
        using (var error = new UnityWebRequest(Origin + "/validation/absent-resource.json", "GET"))
        {
            error.downloadHandler = new DownloadHandlerBuffer();
            error.timeout = 15;
            yield return error.SendWebRequest();
            Check(error.result == UnityWebRequest.Result.ProtocolError && error.responseCode == 404, "HTTP status");
            Check(!string.IsNullOrEmpty(error.error), "HTTP error");
        }
        using (var cancel = UnityWebRequest.Get(Icon))
        {
            var op = cancel.SendWebRequest();
            cancel.Abort();
            yield return op;
            Check(cancel.result == UnityWebRequest.Result.ConnectionError && cancel.isDone, "abort");
        }
        Check(callbacks == 1 && bytes > 0, "completion retained across requests");
        complete = true;
    }
}
