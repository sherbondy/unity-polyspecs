using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Unity.Mathematics;
using XriMath = UnityEngine.XR.Interaction.Toolkit.Utilities.BurstMathUtility;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ProtractorTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[11];
    public float[] samples = new float[2048];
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

    // Two grip points define the forward direction. A surface normal can
    // either stabilize roll or constrain the forward direction to a plane.
    void Aim(Vector3 grip, Vector3 surface)
    {
        float3 f = grip, up = surface;
        XriMath.OrthogonalUpVector(grip, surface, out Vector3 vertical);
        XriMath.OrthogonalUpVector(f, up, out float3 a);
        Note(vertical); Note((Vector3)a);
        XriMath.ProjectOnPlane(grip, surface, out Vector3 tangent);
        XriMath.ProjectOnPlane(f, up, out float3 b);
        Note(tangent); Note((Vector3)b);
        XriMath.OrthogonalLookRotation(grip, surface, out Quaternion free);
        XriMath.OrthogonalLookRotation(f, up, out quaternion c);
        XriMath.LookRotationWithForwardProjectedOnPlane(grip, surface, out Quaternion flat);
        XriMath.LookRotationWithForwardProjectedOnPlane(f, up, out quaternion d);
        Note(free); Note((Quaternion)c); Note(flat); Note((Quaternion)d);
        Note(free * Vector3.forward); Note(flat * Vector3.forward);
        XriMath.Angle(c, d, out var twist);
        XriMath.Angle(grip, surface, out var slope);
        Note(twist); Note(slope);
        Check((free * Vector3.forward - grip).sqrMagnitude < 0.00001f, "Free grip follows the two hands");
        Check(Mathf.Abs(Vector3.Dot(tangent, surface)) < 0.00001f && Mathf.Abs(Vector3.Dot(vertical, grip)) < 0.00001f, "Reference plane");
        Check(math.lengthsq(a - (float3)vertical) < 0.00001f && math.lengthsq(b - (float3)tangent) < 0.00001f, "Projection overloads");
        End();
    }

    void Ratio(Vector3 a, Vector3 b, float tolerance)
    {
        float3 A = a, B = b;
        Note(XriMath.FastVectorEquals(a, b, tolerance));
        Note(XriMath.FastVectorEquals(A, B, tolerance));
        XriMath.Scale(a, b, out Vector3 stretch);
        XriMath.Scale(A, B, out float3 scaled);
        Note(stretch); Note((Vector3)scaled);
        XriMath.FastSafeDivide(a, b, out Vector3 ratio, tolerance);
        XriMath.FastSafeDivide(A, B, out float3 divided, tolerance);
        for (int i = 0; i < 3; i++)
        {
            Note(float.IsNegativeInfinity(ratio[i])); Note(float.IsPositiveInfinity(ratio[i]));
            Note(float.IsNaN(ratio[i])); Note(float.IsFinite(ratio[i]) ? ratio[i] : 0f);
            Check(ratio[i].Equals(divided[i]), "Matching non-finite behavior");
        }
        var across = XriMath.Orthogonal(a);
        XriMath.Orthogonal(A, out float3 lateral);
        Note(across); Note((Vector3)lateral);
        Check(Vector3.Dot(a, across) == 0f, "Orthogonal grip offset");
        End();
    }

    void Start()
    {
        Aim(Vector3.forward, Vector3.up);
        Aim(new Vector3(0, 0.6f, 0.8f), Vector3.up);
        Aim(new Vector3(0.8f, -0.6f, 0), Vector3.up);
        Aim(Vector3.right, new Vector3(0.6f, 0, 0.8f));
        Aim(Vector3.back, new Vector3(0.8f, 0.6f, 0));
        Ratio(Vector3.zero, Vector3.zero, 0.0001f);
        Ratio(Vector3.one, new Vector3(1, 1.125f, 1), 0.125f);
        Ratio(new Vector3(-2, 3, 5), new Vector3(0, 0, -2), 0.0001f);
        Ratio(new Vector3(5, 2, 1), new Vector3(2, 1, 0.5f), 0.0001f);
        Ratio(new Vector3(4, 3, 5), new Vector3(4, 3, 5.00001f), 0.0001f);
        XriMath.Angle(Vector3.zero, Vector3.left, out float angle);
        Note(angle);
        XriMath.ProjectOnPlane(Vector3.one, new Vector3(1e-6f,0,0), out Vector3 projected);
        Note(projected);
        Check(projected == Vector3.one && angle == 0f, "Degenerate plane and angle");
        End();
        complete = true;
    }
}
