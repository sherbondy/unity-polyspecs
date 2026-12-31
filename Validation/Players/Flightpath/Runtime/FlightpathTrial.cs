using System;
using System.Collections.Generic;
using UnityEngine;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FlightpathTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[28];
    public float[] samples = new float[6000];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    // A sliding flight recorder. Keep the serialized state independent of
    // Scene view repaints and draw the path only in a diagnostic export.
    readonly LinkedList<Vector3> samplesInView = new LinkedList<Vector3>();
    readonly Vector3[] strip = new Vector3[8];
    Vector3 velocity;
    int length;

    void Update()
    {
        if (complete) return;
        int n = stage;
        var point = new Vector3((n - 14) * .25f, (64 - (n - 11) * (n - 11)) / 64f, n % 3 * .125f);
        velocity = length == 0 ? Vector3.zero : point - samplesInView.Last.Value;
        if (length == strip.Length)
        {
            var old = samplesInView.First;
            samplesInView.Remove(old);
            Check(old.List == null && old.Previous == null && old.Next == null, "Detached sample");
            old.Value = point;
            samplesInView.AddLast(old);
        }
        else samplesInView.AddLast(point);
        length = samplesInView.Count;
        if (n == 16)
        {
            var dropped = samplesInView.First.Next;
            var after = dropped.Next;
            samplesInView.Remove(dropped);
            Check(after.Previous == samplesInView.First, "Stitched history");
            length--;
        }
        samplesInView.CopyTo(strip, 0);
        Note(length); Note(velocity);
        int i = 0;
        foreach (var sample in samplesInView)
        {
            Note(sample);
            Check(strip[i++] == sample, "Recorded path");
        }
        Check(length == i && strip[length - 1] == point, "Newest sample");
        End();
        complete = stage == sections.Length;
    }

    void OnDrawGizmos()
    {
        if (length < 2) return;
        var saved = Gizmos.color;
        var frame = Gizmos.matrix;
        Gizmos.matrix = transform.localToWorldMatrix;
        Vector3 p = strip[length - 1];
        Gizmos.color = Color.cyan;
        Gizmos.DrawLineStrip(new ReadOnlySpan<Vector3>(strip, 0, length), false);
        Gizmos.DrawLine(p, new Vector3(p.x, -3, p.z));
        Gizmos.DrawSphere(p, .08f);
        Gizmos.DrawWireSphere(strip[0], .125f);
        Gizmos.color = Color.yellow;
        Gizmos.DrawRay(p, velocity * 2);
        Gizmos.DrawCube(p + velocity * 2, Vector3.one * .15f);
        Gizmos.DrawWireCube(Vector3.zero, new Vector3(7, 6, 1));
        Gizmos.DrawFrustum(strip[0], 24, .75f, .25f, 1.5f);
        Gizmos.matrix = frame;
        Gizmos.color = saved;
    }
}
