using UnityEngine;
using Unity.Collections;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RaylightTrial : MonoBehaviour, IAdvancedLineRenderable, ICurveInteractionDataProvider
{
    public int count, stage, checks;
    public int[] sections = new int[9];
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

    public XRInteractorLineVisual pointer;
    public CurveVisualController curve;
    public LineRenderer direct, bent;
    public GameObject directMarker, bendMarker, special;
    NativeArray<Vector3> samples3D;
    int tick, observed, waiting, phase;
    Vector3 Tip => new Vector3(0.1f * phase, 0.02f * phase, 1.5f + 0.05f * phase);
    public Transform curveOrigin => transform;
    public Vector3 lastSamplePoint => transform.position + Vector3.forward * 3f;
    public NativeArray<Vector3> samplePoints => samples3D;
    public bool isActive => phase != 7;
    public bool hasValidSelect => phase == 3 || phase == 5;

    EndPointType Hit => phase switch {
        0 => EndPointType.None,
        1 => EndPointType.EmptyCastHit,
        3 => EndPointType.AttachPoint,
        4 or 5 => EndPointType.UI,
        _ => EndPointType.ValidCastHit
    };
    public EndPointType TryGetCurveEndPoint(out Vector3 point, bool attach, bool snap)
    {
        point = Tip;
        return Hit;
    }
    public EndPointType TryGetCurveEndNormal(out Vector3 normal, bool attach)
    {
        normal = Vector3.back;
        return Hit;
    }

    public void GetLineOriginAndDirection(out Vector3 origin, out Vector3 direction)
    {
        origin = transform.position;
        direction = Vector3.forward;
    }
    public bool TryGetHitInfo(out Vector3 position, out Vector3 normal, out int index, out bool valid)
    {
        position = new Vector3(0, 0, Tip.z);
        index = 2;
        normal = Vector3.back;
        valid = phase > 1;
        return phase != 0;
    }
    public bool GetLinePoints(ref Vector3[] points, out int count)
    {
        if (points == null || points.Length < 3) points = new Vector3[3];
        for (int i = 0; i < 3; i++) points[i] = samples3D[i];
        count = 3;
        return isActive;
    }
    public bool GetLinePoints(ref NativeArray<Vector3> points, out int count, Ray? ray = null)
    {
        count = 3;
        if (!points.IsCreated || points.Length < count)
        {
            if (points.IsCreated) points.Dispose();
            points = new NativeArray<Vector3>(count, Allocator.Persistent);
        }
        for (int i = 0; i < count; i++) points[i] = samples3D[i];
        if (ray.HasValue) points[0] = ray.Value.origin;
        return isActive;
    }

    void Awake()
    {
        samples3D = new NativeArray<Vector3>(3, Allocator.Persistent);
        samples3D[0] = transform.position;
        samples3D[1] = transform.position + Vector3.forward * 0.9f;
        samples3D[2] = lastSamplePoint;
    }
    void OnDestroy() { if (samples3D.IsCreated) samples3D.Dispose(); }

    // Register the observers in the opposite order to the line update.
    void OnEnable()
    {
        Application.onBeforeRender += After;
        Application.onBeforeRender += Before;
    }
    void OnDisable()
    {
        Application.onBeforeRender -= Before;
        Application.onBeforeRender -= After;
    }
    [BeforeRenderOrder(-20000)]
    void Before() { tick = 1; }
    [BeforeRenderOrder(20000)]
    void After()
    {
        if (tick != 1) failure = "Before-render ordering";
        tick = 2;
        observed++;
    }

    void RecordLine(LineRenderer line, GameObject marker)
    {
        Note(line.enabled); Note(line.useWorldSpace);
        Note(marker.activeSelf);
        if (marker.activeSelf) { Note(marker.transform.position); Note(marker.transform.localScale); }
        if (!line.enabled) return;
        int n = line.positionCount;
        Note(n); Note(line.startWidth); Note(line.endWidth);
        Note(line.startColor.r); Note(line.endColor.b);
        if (n > 1)
        {
            Note(line.GetPosition(0));
            Note(line.GetPosition(n / 2));
            Note(line.GetPosition(n - 1));
        }
    }

    void Update()
    {
        if (complete) return;
        if (observed == 0)
        {
            if (++waiting > 12) failure = "No before-render callbacks";
            return;
        }
        observed = 0;
        waiting = 0;
        Check(tick == 2, "Callbacks did not run");
        tick = 0;
        RecordLine(direct, directMarker);
        RecordLine(bent, bendMarker);
        Check(bent.enabled == isActive && direct.enabled == isActive, "Provider activation");
        Note(pointer.lineWidth);
        Note(pointer.lineLength);
        Note(pointer.stopLineAtFirstRaycastHit);
        Note(curve.visualPointCount);
        Note(curve.curveStartOffset);
        Note(curve.curveEndOffset);
        Note(curve.uiHitProperties.startWidth);
        Note(ReferenceEquals(curve.curveInteractionDataProvider, this));
        Note(special.activeSelf);
        End();
        phase++;
        switch (phase)
        {
            case 1:
                pointer.stopLineAtFirstRaycastHit = true;
                break;
            case 2:
                pointer.lineWidth = 0.017f;
                curve.visualPointCount = 13;
                break;
            case 3:
                curve.curveStartOffset = 0.08f;
                curve.curveEndOffset = 0.04f;
                curve.computeMidPointWithComplexCurves = true;
                break;
            case 4:
                curve.uiHitProperties.startWidth = 0.014f;
                pointer.overrideInteractorLineLength = true;
                pointer.lineLength = 1.2f;
                break;
            case 5:
                curve.visualPointCount = 9;
                pointer.widthCurve = AnimationCurve.Linear(0, 0.8f, 1, 0.4f);
                break;
            case 6:
                pointer.overrideInteractorLineLength = false;
                Check(curve.AttachCustomReticle(special), "Custom reticle");
                break;
            case 7:
                Check(curve.RemoveCustomReticle(), "Reticle cleared");
                break;
            case 8:
                curve.curveEndOffset = 0f;
                curve.curveStartOffset = 0f;
                curve.computeMidPointWithComplexCurves = false;
                break;
            case 9:
                complete = true;
                break;
        }
    }
}
