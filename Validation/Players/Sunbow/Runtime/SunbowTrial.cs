using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SunbowTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    public XRRayInteractor left;
    public NearFarInteractor right;
    public XRSimpleInteractable pad, key;
    public LineRenderer direct, bent;
    public XRInteractorLineVisual pointer;
    public CurveVisualController curve;
    public GameObject directMarker, bendMarker;
    public Transform offset;
    int nearHover, farHover, nearSelect, farSelect;
    int stageTicks;
    int draws;

    void OnEnable() { Application.onBeforeRender += Observe; }
    void OnDisable() { Application.onBeforeRender -= Observe; }
    [BeforeRenderOrder(24000)]
    void Observe() { draws++; }
    void Start()
    {
        right.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
        left.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
        left.hoverEntered.AddListener(e => farHover++);
        right.hoverEntered.AddListener(e => nearHover++);
        left.selectEntered.AddListener(e => farSelect++);
        right.selectEntered.AddListener(e => nearSelect++);
    }

    void RecordLine(LineRenderer line,GameObject dot)
    {
        Note(line.enabled); Note(line.useWorldSpace);
        Note(dot.activeSelf);
        if(dot.activeSelf) Note(dot.transform.position);
        if(!line.enabled) return;
        Note(line.positionCount); Note(line.startWidth); Note(line.endWidth);
        Note(line.startColor.r); Note(line.startColor.g); Note(line.endColor.b);
        if(line.positionCount>=2)
        {
            Note(line.GetPosition(0)); Note(line.GetPosition(line.positionCount/2));
            Note(line.GetPosition(line.positionCount-1));
        }
    }

    void Measure()
    {
        Note(farHover); Note(nearHover);
        Note(farSelect); Note(nearSelect);
        Note(left.hasHover); Note(right.hasHover);
        Note(left.hasSelection); Note(right.hasSelection);
        Note(left.TryGetCurrentRaycast(out var hit,out var hitIndex,out var ui,out int uiIndex,out var firstUI));
        Note(hitIndex); Note(hit.HasValue); Note(firstUI); Note(ui.HasValue); Note(uiIndex);
        if(hit.HasValue) Note(hit.Value.point);
        Note(left.TryGetHitInfo(out var spot,out var up,out var endpoint,out var valid));
        Note(spot); Note(up); Note(endpoint); Note(valid);
        var provider = (ICurveInteractionDataProvider)right;
        Note(provider.isActive); Note(provider.hasValidSelect);
        var type = provider.TryGetCurveEndPoint(out var mark,true,true);
        Note((int)type); Note(mark);
        RecordLine(direct,directMarker);
        RecordLine(bent,bendMarker);
        Check(draws>0,"Before-render callback");
        Check(pointer.bendingEnabledInteractionLayers.value == -1, "Serialized interaction layer mask");
        Check(ReferenceEquals(left.GetComponent<ILineRenderable>(),left),"Legacy line contract");
        Check(ReferenceEquals(curve.curveInteractionDataProvider,right),"Curve provider");
        Check(ReferenceEquals(pointer.GetComponent<IAdvancedLineRenderable>(),left),"Advanced line contract");
        Check(ReferenceEquals(pointer.GetComponent<IXRCustomReticleProvider>(),pointer),"Direct reticle provider");
        draws=0;
        End();
    }

    void Update()
    {
        if(complete || !string.IsNullOrEmpty(failure)) return;
        if(++stageTicks < 3) return;
        stageTicks=0;
        Measure();
        switch(stage)
        {
            case 1:
                Check(farHover>0 && nearHover>0,"Both pads entered");
                Check(direct.enabled && bent.enabled,"Line visuals enabled");
                left.selectInput.QueueManualState(true,1f);
                right.selectInput.QueueManualState(true,1f);
                break;
            case 2:
                Check(nearSelect>0 && farSelect>0,"Both grabs started");
                left.transform.position += new Vector3(-0.25f,0.12f,0);
                right.transform.position += new Vector3(0.25f,0.12f,0);
                break;
            case 3:
                left.selectInput.QueueManualState(false,0f);
                right.selectInput.QueueManualState(false,0f);
                break;
            case 4:
                left.transform.position = new Vector3(-0.7f,0,0);
                right.transform.position = new Vector3(0.7f,0,0);
                pointer.lineOriginTransform=offset;
                pointer.overrideInteractorLineOrigin=true;
                pointer.lineBendRatio=0.45f;
                curve.visualPointCount=16;
                break;
            case 5:
                pointer.lineWidth=0.012f;
                curve.curveStartOffset=0.03f;
                curve.curveEndOffset=0.02f;
                right.transform.position = new Vector3(0.7f,0,1.31f);
                break;
            case 6:
                pointer.overrideInteractorLineOrigin=false;
                left.lineType=XRRayInteractor.LineType.BezierCurve;
                left.controlPointHeight=0.25f;
                left.endPointHeight=0;
                left.endPointDistance=2;
                left.sampleFrequency=14;
                right.transform.position = new Vector3(0.7f,0,0);
                break;
            case 7:
                pointer.overrideInteractorLineLength=true;
                pointer.lineLength=0.95f;
                left.sampleFrequency=20;
                curve.lineRenderer.useWorldSpace=false;
                curve.renderLineInWorldSpace=false;
                break;
            case 8:
                pointer.enabled=false;
                curve.enabled=false;
                break;
            case 9:
                left.lineType=XRRayInteractor.LineType.StraightLine;
                pointer.enabled=true;
                pointer.overrideInteractorLineLength=false;
                curve.enabled=true;
                curve.lineRenderer.useWorldSpace=true;
                curve.renderLineInWorldSpace=true;
                break;
            case 10:
                pad.gameObject.SetActive(false);
                key.gameObject.SetActive(false);
                break;
            case 11:
                pad.gameObject.SetActive(true);
                key.gameObject.SetActive(true);
                break;
            case 12:
                Check(left.hasHover&&right.hasHover,"Hover restored");
                complete=true;
                break;
        }
    }
}
