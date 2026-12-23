#if POLYSPECS_STRANDS_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

// The controller runs in both players. Sampling occurs outside it in
// late update and never writes transforms.
[DefaultExecutionOrder(30000)]
public sealed class StrandsCapture : MonoBehaviour
{
    StrandsTrial trial;
    BinaryWriter writer;
    int last;
    Camera view;
    RenderTexture screen;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
    static void Clock()
    {
        if (Application.isBatchMode) Time.captureDeltaTime = 1f / 60;
    }
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Capture()
    {
        if (Application.isBatchMode && SceneManager.GetActiveScene().name == "StrandsClient")
        {
            var c = new GameObject("Recorder").AddComponent<StrandsCapture>();
            // A batch player does not normally render the camera. Keep
            // CullUpdateTransforms active and submit the original view.
            c.view = Object.FindFirstObjectByType<Camera>();
            if (!c.view) throw new System.InvalidOperationException("Missing scene camera");
            c.screen = new RenderTexture(320, 196, 24);
            c.view.targetTexture = c.screen;
        }
    }
    void LateUpdate()
    {
        view.Render();
        if (!trial)
        {
            trial = GameObject.Find("Observer").GetComponent<StrandsTrial>();
            var root = new DirectoryInfo(Application.dataPath);
            while (root != null && root.Name != "Strands.app") root = root.Parent;
            var dir = root?.Parent?.FullName;
            if (dir == null || !dir.Contains("/Strands/Builds/")) { Application.Quit(3); return; }
            writer = new BinaryWriter(new FileStream(Path.Combine(dir,"strands.poses"),FileMode.CreateNew));
            writer.Write(trial.joints.Length);
            Debug.Log($"Strands camera {view.name} animator {trial.rig.cullingMode} jobs {trial.rig.hasBoundPlayables}");
        }
        if (trial.frame != ++last || !string.IsNullOrEmpty(trial.failure))
        {
            Debug.LogError("Strands mismatch " + last + " " + trial.failure);
            Application.Quit(2);
            return;
        }
        if (last == 1 || last % 8 == 0)
        {
            writer.Write(last);
            foreach (var joint in trial.joints)
            {
                var p = joint.position;
                var q = joint.rotation;
                writer.Write(p.x);writer.Write(p.y);writer.Write(p.z);
                writer.Write(q.x);writer.Write(q.y);writer.Write(q.z);writer.Write(q.w);
            }
        }
        if (last != StrandsTrial.Frames) return;
        writer.Dispose();
        view.targetTexture = null;
        screen.Release();
        Debug.Log("Strands player " + trial.experiment + " " + last + " " + trial.joints.Length);
        Application.Quit(0);
    }
}
#endif
