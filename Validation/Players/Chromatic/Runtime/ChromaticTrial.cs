using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactables.Visuals;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ChromaticTrial : MonoBehaviour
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

    public XRRayInteractor beam;
    public XRSimpleInteractable pad;
    public XRInteractorReticleVisual cursor;
    public XRTintInteractableVisual tint;
    public Renderer surface, badge;
    MaterialPropertyBlock block;
    int tick, enters, exits, grabs, releases;

    void Start()
    {
        beam.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
        pad.firstHoverEntered.AddListener(e => enters++);
        pad.lastHoverExited.AddListener(e => exits++);
        pad.firstSelectEntered.AddListener(e => grabs++);
        pad.lastSelectExited.AddListener(e => releases++);
        block=new MaterialPropertyBlock();
    }
    Color Emission(Renderer r)
    {
        r.GetPropertyBlock(block);
        Color c=block.GetColor("_EmissionColor");
        Note(c.r); Note(c.g); Note(c.b); Note(c.a);
        Note(r.HasPropertyBlock());
        Note(r.sharedMaterial.IsKeywordEnabled("_EMISSION"));
        return c;
    }
    void Measure()
    {
        Note(beam.hasHover); Note(beam.hasSelection); Note(pad.isHovered); Note(pad.isSelected);
        Note(enters); Note(exits); Note(grabs); Note(releases);
        Note(cursor.reticleActive);
        var dot=GameObject.Find("AimJewel(Clone)");
        Note(dot!=null);
        Check((dot!=null)==cursor.reticleActive,"Marker visibility");
        if (dot!=null)
        {
            Note(dot.transform.position); Note(dot.transform.up);
            Note(dot.transform.forward); Note(dot.transform.localScale);
        }
        var a=Emission(surface);
        var b=Emission(badge);
        Check(a==b,"All assigned renderers agree");
        Check(beam.hasHover==pad.isHovered && beam.hasSelection==pad.isSelected,"Interactor state");
        End();
    }

    void Update()
    {
        if(complete || !string.IsNullOrEmpty(failure)) return;
        if(++tick<4) return;
        tick=0;
        Measure();
        switch(stage)
        {
            case 1:
                Check(pad.isHovered && cursor.reticleActive && enters==1,"Hover acquired");
                Check(block.GetColor("_EmissionColor").g>0.5f,"Hover tint applied");
                beam.selectInput.QueueManualState(true,1f);
                break;
            case 2:
                Check(pad.isSelected && !cursor.reticleActive && grabs==1,"Reticle hidden on select");
                cursor.drawWhileSelecting=true;
                break;
            case 3:
                Check(cursor.reticleActive,"Reticle shown while selecting");
                beam.selectInput.QueueManualState(false,0f);
                break;
            case 4:
                Check(!pad.isSelected && releases==1 && pad.isHovered,"Hover restored");
                beam.transform.position=Vector3.right;
                break;
            case 5:
                Check(!pad.isHovered && !cursor.reticleActive && exits==1,"Hover released");
                Check(block.GetColor("_EmissionColor").g==0,"Tint cleared");
                cursor.drawOnNoHit=true;
                break;
            case 6:
                Check(cursor.reticleActive,"Cursor at ray end");
                cursor.undoDistanceScaling=false;
                cursor.prefabScalingFactor=0.07f;
                cursor.alignPrefabWithSurfaceNormal=false;
                tint.tintOnHover=false;
                tint.tintColor=new Color(0.75f,0.125f,0.5f,1);
                beam.transform.position=Vector3.zero;
                break;
            case 7:
                Check(pad.isHovered && enters==2 && block.GetColor("_EmissionColor").r==0,"Hover without tint");
                beam.selectInput.QueueManualState(true,1f);
                break;
            case 8:
                Check(pad.isSelected && grabs==2 && block.GetColor("_EmissionColor").r>0.6f,"Selection tint");
                beam.selectInput.QueueManualState(false,0f);
                break;
            case 9:
                Check(!pad.isSelected && releases==2 && block.GetColor("_EmissionColor").r==0,"Tint cleared on deselect");
                cursor.enabled=false;
                break;
            case 10:
                Check(!cursor.reticleActive,"Disabled");
                pad.transform.rotation=Quaternion.Euler(0,20,0);
                cursor.drawOnNoHit=false;
                cursor.alignPrefabWithSurfaceNormal=true;
                cursor.enabled=true;
                break;
            case 11:
                Check(cursor.reticleActive,"Restored");
                cursor.reticlePrefab=cursor.reticlePrefab;
                break;
            case 12:
                Check(cursor.reticleActive,"Replaced prefab");
                complete=true;
                break;
        }
    }
}
