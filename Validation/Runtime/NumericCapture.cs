#if (POLYSPECS_LATTICE_PLAYER || POLYSPECS_COMPASS_PLAYER) && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;
#if POLYSPECS_LATTICE_PLAYER
using ObservedClient = LatticeTrial;
using ObservedCases = LinearCases;
#else
using ObservedClient = CompassTrial;
using ObservedCases = SpatialValues;
#endif

public sealed class NumericCapture : MonoBehaviour
{
#if POLYSPECS_LATTICE_PLAYER
    const string Label = "Lattice";
#else
    const string Label = "Compass";
#endif

#if POLYSPECS_COMPASS_PLAYER
    // Compare the same inputs with the current macOS player. This is
    // a host regression check separate from the signed Compass pages.
    static void RecordAngles(string dest)
    {
        var path = Path.Combine(Directory.GetParent(dest).Parent.FullName, "Inputs", "rotations.input");
        using var reader = new BinaryReader(File.OpenRead(path));
        using var output = new BinaryWriter(File.Open(Path.Combine(dest, "rotations.values"), FileMode.CreateNew));
        Vector3 V() => new Vector3(reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle());
        Quaternion Q() => new Quaternion(reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle());
        for (int i = 0; i < 3648; ++i)
        {
            var a = V();
            var b = V();
            var s = Q();
            var t = Q();
            output.Write(Vector3.Angle(a, b));
            output.Write(Vector3.Dot(a.normalized, b.normalized));
            output.Write(Quaternion.Dot(s, t));
            output.Write(Quaternion.Angle(s, t));
            output.Write(s == t);
        }
        if (reader.BaseStream.Position != reader.BaseStream.Length)
            throw new InvalidDataException("Unexpected rotation input size");
        Debug.Log("Compared 3648 rotation inputs in " + Application.unityVersion);
    }
#endif

    BinaryWriter file;
    ObservedClient trial;
    int pages, measured;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install()
    {
        if (!Application.isBatchMode || SceneManager.GetActiveScene().name != Label + "Client") return;
        var root = new DirectoryInfo(Application.dataPath);
        while (root != null && root.Name != Label + ".app") root = root.Parent;
        var dest = root?.Parent?.FullName;
        if (dest == null || !dest.Contains("/Courier/Builds/" + Label + "-")) { Application.Quit(3); return; }
#if POLYSPECS_COMPASS_PLAYER
        RecordAngles(dest);
#endif
        var obj = GameObject.Find("Client");
        var capture = obj.AddComponent<NumericCapture>();
        capture.trial = obj.GetComponent<ObservedClient>();
        capture.file = new BinaryWriter(File.Open(Path.Combine(dest, Label.ToLowerInvariant() + ".values"), FileMode.CreateNew));
        capture.file.Write(ObservedCases.Pages);
    }

    void LateUpdate()
    {
        if (file == null) return;
        if (trial.page != ++pages) { Application.Quit(2); return; }
        var v = trial.suite;
        file.Write(v.steps);
        for (int i = 0; i < v.steps; ++i) file.Write(v.boundaries[i]);
        for (int i = 0; i < v.used; ++i) file.Write(v.data[i]);
        measured += v.used;
        if (!trial.complete) return;
        file.Dispose();
        file = null;
        Debug.Log(Label + " measurements " + pages + " " + measured);
        Application.Quit(0);
    }

    void OnDestroy() { file?.Dispose(); }
}
#endif
