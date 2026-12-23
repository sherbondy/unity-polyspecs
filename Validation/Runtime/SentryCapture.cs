#if POLYSPECS_SENTRY_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

[DefaultExecutionOrder(30000)]
public sealed class SentryCapture : MonoBehaviour
{
    BinaryWriter output;
    SentryTrial client;
    int seen, errors;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
    static void SetClock()
    {
        if (Application.isBatchMode) Time.captureDeltaTime = 1f / 60;
    }

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install()
    {
        if (!Application.isBatchMode || SceneManager.GetActiveScene().name != "SentryTrial") return;
        var root = new DirectoryInfo(Application.dataPath);
        while (root != null && root.Name != "Sentry.app") root = root.Parent;
        var dest = root?.Parent?.FullName;
        if (dest == null || !dest.Contains("/Sentry/Builds/Sentry-")) { Application.Quit(3); return; }
        var capture = new GameObject("Readback").AddComponent<SentryCapture>();
        capture.client = Object.FindFirstObjectByType<SentryTrial>();
        capture.output = new BinaryWriter(File.Open(Path.Combine(dest, "sentry.values"), FileMode.CreateNew));
        Application.logMessageReceived += capture.Log;
    }

    void Log(string _, string trace, LogType type)
    {
        if (type == LogType.Error || type == LogType.Exception || type == LogType.Assert) ++errors;
    }

    void LateUpdate()
    {
        if (output == null) return;
        var t = client;
        if (++seen != t.observed) { Application.Quit(2); return; }
        output.Write(t.observed);
        output.Write(t.state);
        output.Write(t.navigations);
        output.Write(t.presses);
        output.Write(t.releases);
        output.Write(t.enemies);
        output.Write(t.shots);
        output.Write(t.onMesh ? 1 : 0);
        output.Write(t.menu ? 1 : 0);
        output.Write(int.TryParse(t.wave, out var n) ? n : -1);
        output.Write(t.health);
        output.Write(t.position.x);
        output.Write(t.position.y);
        output.Write(t.position.z);
        output.Write(t.stick.x);
        output.Write(t.stick.y);
        output.Write(t.muzzle.x);
        output.Write(t.muzzle.y);
        output.Write(t.muzzle.z);
        if (seen != SentryTrial.Frames) return;
        output.Dispose();
        output = null;
        Debug.Log($"Sentry recorded {seen} frames with {errors} errors, {t.navigations} moves, {t.presses} presses, {t.shots} shots, wave {t.wave}.");
        Application.Quit(errors == 0 ? 0 : 1);
    }

    void OnDestroy()
    {
        Application.logMessageReceived -= Log;
        output?.Dispose();
    }
}
#endif
