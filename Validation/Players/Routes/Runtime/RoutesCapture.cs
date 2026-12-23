#if POLYSPECS_ROUTES_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

[DefaultExecutionOrder(30000)]
public sealed class RoutesCapture : MonoBehaviour
{
    RoutesTrial trial;
    int last;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
    static void Clock()
    {
        if (Application.isBatchMode) Time.captureDeltaTime = 1f / 30;
    }
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Capture()
    {
        if (Application.isBatchMode && SceneManager.GetActiveScene().name.StartsWith("RoutesClient",StringComparison.Ordinal))
            new GameObject("Recorder").AddComponent<RoutesCapture>();
    }
    void LateUpdate()
    {
        if (!trial) trial=GameObject.Find("Observer").GetComponent<RoutesTrial>();
        if (trial.frame!=++last) { Application.Quit(2);return; }
        if (last!=RoutesTrial.Frames) return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Routes.app") root=root.Parent;
        var dir=root?.Parent?.FullName;
        if(dir==null||!dir.Contains("/Routes/Builds/")||trial.values.Length!=trial.size){Application.Quit(3);return;}
        using (var writer=new BinaryWriter(new FileStream(Path.Combine(dir,"routes.values"),FileMode.CreateNew)))
            foreach (float f in trial.values) writer.Write(f);
        Debug.Log("Routes player "+trial.label+" "+last+" "+trial.agents.Length);
        Application.Quit(0);
    }
}
#endif
