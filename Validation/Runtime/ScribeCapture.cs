#if POLYSPECS_SCRIBE_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System;
using System.IO;
using System.Reflection;
using UnityEngine;
using UnityEngine.SceneManagement;

// Compiled only in the uninstrumented-runtime reference build.
public sealed class ScribeCapture : MonoBehaviour
{
    BinaryWriter output;
    MonoBehaviour test;
    FieldInfo step, label, value;
    int next, count;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install()
    {
        if (!Application.isBatchMode || SceneManager.GetActiveScene().name != "ScribeClient") return;
        var obj = GameObject.Find("Client");
        var test = obj.GetComponent<MonoBehaviour>();
        var type = test.GetType();
        string client = type.Name.Substring(0, type.Name.Length - "Trial".Length);
        var root = new DirectoryInfo(Application.dataPath);
        while (root != null && root.Name != client + ".app") root = root.Parent;
        var dest = root?.Parent?.FullName;
        if (dest == null || !dest.Contains("/Scribe/Builds/" + client + "-")) { Application.Quit(3); return; }
        var capture = obj.AddComponent<ScribeCapture>();
        capture.test = test;
        capture.step = type.GetField("step");
        capture.label = type.GetField("label");
        capture.value = type.GetField("value");
        capture.count = (int)type.GetField("Count").GetRawConstantValue();
        capture.output = new BinaryWriter(File.Open(Path.Combine(dest, "scribe.values"), FileMode.CreateNew));
        capture.output.Write(capture.count);
    }

    void Write(string text)
    {
        output.Write(text.Length);
        foreach (char c in text) output.Write((ushort)c);
    }

    void LateUpdate()
    {
        if (output == null) return;
        if ((int)step.GetValue(test) != ++next) { Application.Quit(2); return; }
        Write((string)label.GetValue(test));
        Write((string)value.GetValue(test));
        if (next != count) return;
        output.Dispose();
        output = null;
        Debug.Log("Scribe recorded " + count + " values.");
        Application.Quit(0);
    }

    void OnDestroy() { output?.Dispose(); }
}
#endif
