using UnityEngine;

public sealed class ChorusCue : MonoBehaviour
{
    public ChorusTrial trial;
    public int graph;
    public void Hear(AnimationEventInfo e)
    {
        if (graph > 0) trial.clipEvents[graph - 1]++;
        else trial.Heard(e);
    }
}
