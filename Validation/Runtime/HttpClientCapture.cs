#if POLYSPECS_COURIER_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

// Desktop-only observer. No production game logic or host IO in the Lens.
public sealed class HttpClientCapture : MonoBehaviour
{
    HttpClientTrial client;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install()
    {
        if (!Application.isBatchMode || SceneManager.GetActiveScene().name != "CourierClient") return;
        Application.runInBackground = true;
        Application.targetFrameRate = 60;
        var obj = GameObject.Find("Client");
        obj.AddComponent<HttpClientCapture>().client = obj.GetComponent<HttpClientTrial>();
    }

    void LateUpdate()
    {
        if (!client.complete && string.IsNullOrEmpty(client.failed) && Time.realtimeSinceStartup < 90) return;
        var run = client.active;
        if (!client.complete || run == null)
        {
            Debug.LogError("Courier stopped in " + run?.stage + " after " + run?.checks + " checks " + client.failed);
            Application.Quit(2);
            return;
        }
        var root = new DirectoryInfo(Application.dataPath);
        while (root != null && root.Name != "Courier.app") root = root.Parent;
        var dest = root?.Parent?.FullName;
        if (dest == null || !dest.Contains("/Courier/Builds/Courier-")) { Application.Quit(3); return; }
        File.WriteAllText(Path.Combine(dest, "courier.values"), string.Join(" ", new[] {
            run.checks, run.messages, run.redirects, run.cancellations, run.bodies
        }));
        Debug.Log("Courier measurements " + run.checks);
        Application.Quit(0);
    }
}
#endif
