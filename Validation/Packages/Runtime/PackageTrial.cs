using System;
using UnityEngine;

// Test harness only. Each component uses the public package directly. The
// standalone build has the same C# entry point as the Play Mode reference.
public abstract class PackageTrial : MonoBehaviour
{
    [NonSerialized] public float[] observations = new float[4096];
    [NonSerialized] public string failure;
    [NonSerialized] public int count, checks;
    [NonSerialized] public bool complete;

    protected void Record(float value)
    {
        if (float.IsNaN(value) || float.IsInfinity(value)) failure = "non-finite observation";
        observations[count++] = value;
    }
    protected void Position(Vector3 p) { Record(p.x); Record(p.y); Record(p.z); }
    protected void Check(bool passed, string reason)
    {
        ++checks;
        if (!passed && string.IsNullOrEmpty(failure)) failure = reason;
    }
    protected void Finish()
    {
        Check(count > 0 && checks > 0, "missing measurements");
        complete = true;
    }
}
