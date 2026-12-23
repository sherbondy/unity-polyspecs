#if UNITY_6000_7_OR_NEWER && POLYSPECS_CUTSCENE_PLAYER && UNITY_STANDALONE_OSX && !UNITY_EDITOR
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

[DefaultExecutionOrder(32000)]
public sealed class CutsceneCapture : MonoBehaviour
{
    BinaryWriter stream;
    CutsceneTrial observer;
    int frame, errors;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
    static void Configure()
    {
        if (Application.isBatchMode) Time.captureDeltaTime = 1f / 30f;
    }

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Prepare()
    {
        if (!Application.isBatchMode || SceneManager.GetActiveScene().name != "CutsceneTrial") return;
        var app = new DirectoryInfo(Application.dataPath);
        while (app != null && app.Name != "Cutscene.app") app = app.Parent;
        var dest = app?.Parent?.FullName;
        if (dest == null || !dest.Contains("/Cutscene/Builds/Cutscene-")) { Application.Quit(3); return; }
        var c = new GameObject("Readback").AddComponent<CutsceneCapture>();
        c.observer = Object.FindFirstObjectByType<CutsceneTrial>();
        c.stream = new BinaryWriter(File.Open(Path.Combine(dest, "cutscene.values"), FileMode.CreateNew));
        Application.logMessageReceived += c.Log;
    }

    void Log(string text, string trace, LogType type)
    {
        if (type == LogType.Error || type == LogType.Exception || type == LogType.Assert) ++errors;
    }

    void LateUpdate()
    {
        if (stream == null) return;
        var o = observer;
        if (o.frame != ++frame) { Application.Quit(2); return; }
        stream.Write(frame);
        stream.Write(o.active);
        stream.Write(o.movieState);
        stream.Write(o.canState);
        stream.Write(o.movieTime);
        stream.Write(o.canTime);
        stream.Write(o.volume);
        for (int i = 0; i < CutsceneTrial.Targets; ++i)
        {
            var p = o.positions[i];
            var q = o.rotations[i];
            stream.Write(p.x); stream.Write(p.y); stream.Write(p.z);
            stream.Write(q.x); stream.Write(q.y); stream.Write(q.z); stream.Write(q.w);
        }
        if (frame < CutsceneTrial.Length) return;
        stream.Dispose();
        stream = null;
        Debug.Log($"Cutscene recorded {frame} frames with {errors} errors, time {o.movieTime}, volume {o.volume}.");
        Application.Quit(errors == 0 ? 0 : 1);
    }

    void OnDestroy()
    {
        Application.logMessageReceived -= Log;
        stream?.Dispose();
    }
}
#endif
