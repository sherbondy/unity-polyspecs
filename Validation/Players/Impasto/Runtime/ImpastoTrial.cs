using UnityEngine;

// The same component watches the render callbacks on both players.
// Update collects the latest completed camera recording. Each render
// produces one sequence even if the simulator repeats a draw.
[DefaultExecutionOrder(28000)]
public sealed class ImpastoTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    public static ImpastoTrial active;
    public Camera output;
    int tick, observed, markers;
    readonly int[] collected = new int[96];

    void OnEnable() { active = this; }
    void OnDisable() { if (active == this) active = null; }
    public void Begin()
    {
        markers = 0;
        observed = -1;
    }
    public void Record(int serial, int id)
    {
        if (markers >= collected.Length || serial != stage) { failure = "Unexpected pass lifetime"; return; }
        collected[markers++] = id;
        if (id == 99) observed = serial;
    }
    void Update()
    {
        if (complete) return;
        if (++tick > 96) { failure = "Render callback timeout"; return; }
        if (observed != stage || markers == 0) return;
        if (collected[markers - 1] != 99) { failure = "Unordered final pass"; return; }
        checks++;
        samples[count++] = stage;
        samples[count++] = markers;
        for (int i = 0; i < markers; i++) samples[count++] = collected[i];
        sections[stage++] = count;
        observed = -1;
        complete = stage == sections.Length;
    }
}
