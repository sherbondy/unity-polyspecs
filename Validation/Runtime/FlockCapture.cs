#if POLYSPECS_FLOCK_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

public sealed class FlockCapture : MonoBehaviour
{
    BinaryWriter file;
    Boid[] agents;
    int frames;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
    static void SetClock()
    {
        if (Application.isBatchMode) Time.captureDeltaTime = 1f / 60;
    }

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install()
    {
        if (!Application.isBatchMode || SceneManager.GetActiveScene().name != "FlockTrial") return;
        var root = new DirectoryInfo(Application.dataPath);
        while (root != null && root.Name != "Flock.app") root = root.Parent;
        var dest = root?.Parent?.FullName;
        if (dest == null || !dest.Contains("/Flock/Builds/Flock-")) { Application.Quit(3); return; }
        var capture = new GameObject("Readback").AddComponent<FlockCapture>();
        capture.agents = Object.FindObjectsByType<Boid>(FindObjectsSortMode.InstanceID);
        capture.file = new BinaryWriter(File.Open(Path.Combine(dest, "flock.values"), FileMode.CreateNew));
        Debug.Log("Flock reference " + capture.agents.Length + " " + SystemInfo.graphicsDeviceType + " compute=" + SystemInfo.supportsComputeShaders);
    }

    void Write(Vector3 v)
    {
        file.Write(v.x);
        file.Write(v.y);
        file.Write(v.z);
    }

    void LateUpdate()
    {
        if (file == null) return;
        ++frames;
        file.Write(frames);
        file.Write(Time.deltaTime);
        file.Write(agents.Length);
        foreach (var a in agents)
        {
            Write(a.position);
            Write(a.forward);
            file.Write(a.numPerceivedFlockmates);
            Write(a.avgFlockHeading);
            Write(a.centreOfFlockmates);
            Write(a.avgAvoidanceHeading);
        }
        if (frames < 240) return;
        file.Dispose();
        file = null;
        Debug.Log("Flock reference frames " + frames);
        Application.Quit(0);
    }

    void OnDestroy() { file?.Dispose(); }
}
#endif
