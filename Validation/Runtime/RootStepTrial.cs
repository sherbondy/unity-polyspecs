using UnityEngine;

// The scene pairs this receiver with an automatic Animator. The same
// imported motion applies to each, once per evaluation.
[ExecuteAlways]
public sealed class RootStepTrial : MonoBehaviour
{
    public Animator source;
    public int count;
    public Vector3 lastStep;
    public Quaternion lastTurn;
    public float distance;

    void OnAnimatorMove()
    {
        if (!source) return;
        lastStep = source.deltaPosition;
        lastTurn = source.deltaRotation;
        if (lastStep.sqrMagnitude < 1e-12f) return;
        count++;
        distance += lastStep.magnitude;
        if ((count & 1) == 0)
            source.ApplyBuiltinRootMotion();
        else
        {
            transform.position += lastStep;
            transform.rotation *= lastTurn;
        }
    }
}
