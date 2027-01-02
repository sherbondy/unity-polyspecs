using UnityEngine;

// Observe the output of the unchanged URP feature from the installed package.
[DefaultExecutionOrder(28000)]
public sealed class TesseraTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    public Camera output;
    const string Marker = "Output Data: ";
    int tick;

    void OnEnable() { Application.logMessageReceived += Read; }
    void OnDisable() { Application.logMessageReceived -= Read; }
    void Read(string message, string stack, LogType type)
    {
        if (complete || !string.IsNullOrEmpty(failure) || type != LogType.Log || !message.StartsWith(Marker)) return;
        var fields = message.Substring(Marker.Length).Split(',');
        if (fields.Length != 20) { failure = "Unexpected readback size"; return; }
        foreach (var value in fields) samples[count++] = int.Parse(value);
        checks++;
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
    void Update()
    {
        if (!complete && ++tick > 120) failure = "No compute readback";
    }
}
