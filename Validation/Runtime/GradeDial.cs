using UnityEngine;

// Exercise the same game-side code for both Unity snapshots and Lens frames.
public sealed class GradeDial : MonoBehaviour
{
    public Material grade;
    static readonly int Weight = Shader.PropertyToID("_Strength");
    int frame;

    public void Apply(int position)
    {
        grade.SetFloat(Weight, position == 0 ? .21f : position == 1 ? .82f : 1f);
    }

    void Update()
    {
        ++frame;
        if (frame == 1) Apply(0);
        if (frame == 25) Apply(1);
        if (frame == 58) Apply(2);
    }
}
