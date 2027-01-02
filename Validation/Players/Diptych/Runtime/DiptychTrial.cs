using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.AffordanceSystem.State;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Locomotion;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Teleportation;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DiptychTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[32];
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

    public XRInteractionManager room;
    public XRInteractionGroup lg,rg;
    public XRRayInteractor left,right;
    public XRSimpleInteractable a,b;
    public TeleportationMultiAnchorVolume volume;
    public TeleportVolumeAnchorAffordanceStateLink link;
    public XRInteractableAffordanceStateProvider feedback;
    public FocusInteractableUpdater chooser;
    int anchors, gains, losses;
    bool changed, borrowed, focused;

    void Start()
    {
        volume.destinationAnchorChanged += _ => anchors++;
        foreach (var target in new[]{a,b})
        {
            target.focusEntered.AddListener(e => gains++);
            target.focusExited.AddListener(e => losses++);
        }
    }

    void Record(XRSimpleInteractable item)
    {
        var mesh=item.GetComponent<MeshFilter>().sharedMesh;
        Note(mesh==item.GetComponent<MeshCollider>().sharedMesh);
        Note(item.isFocused);
        Note(item.isHovered);
        int index=chooser.focusMeshes.IndexOf(mesh);
        Note(index);
        changed |= index==0 || index==1;
        Check(index>=0, "Original mesh missing from list");
    }

    void Update()
    {
        if (complete) return;
        switch(stage)
        {
            case 1:
                room.FocusEnter(left,a);
                room.FocusEnter(right,b);
                UnityEngine.Random.InitState(712);
                chooser.RandomizeFocusedInteractablesMesh();
                break;
            case 4:left.transform.position=Vector3.zero;break;
            case 7:link.enabled=false;break;
            case 8:left.transform.position=Vector3.left*3;break;
            case 10:link.enabled=true;break;
            case 11:left.transform.position=Vector3.zero;break;
            case 15:left.transform.position=Vector3.left*3;break;
            case 18:feedback.ignoreFocusEvents=true;break;
            case 19:feedback.ignoreFocusEvents=false;break;
            case 21:
                room.FocusExit(lg,a);
                room.FocusExit(rg,b);
                break;
            case 23:
                feedback.SetBoundInteractionReceiver(a);
                room.FocusEnter(right,a);
                break;
            case 25:
                feedback.SetBoundInteractionReceiver(b);
                room.FocusExit(rg,a);
                break;
            case 27:feedback.interactableSource=a;break;
            case 28:room.FocusEnter(left,a);break;
            case 30:room.FocusExit(lg,a);feedback.interactableSource=b;break;
        }
        feedback.RefreshState();
    }
    void LateUpdate()
    {
        if (complete) return;
        var state=feedback.currentAffordanceStateData.Value;
        Note(state.stateIndex); Note(state.stateTransitionIncrement);
        Note(link.enabled); Note(feedback.interactableSource==b);
        Note(lg.focusInteractable==a); Note(rg.focusInteractable==b);
        Note(gains); Note(losses); Note(anchors); Note(volume.isHovered);
        Note(volume.destinationAnchor==a.transform); Note(volume.destinationAnchor==b.transform);
        Record(a); Record(b);
        borrowed |= volume.destinationAnchor==b.transform && link.enabled;
        focused |= state.stateIndex==AffordanceStateShortcuts.focused;
        Check(feedback.interactableSource==(stage>=27 && stage<30 ? a : b), "Temporary binding overwrote the source");
        if(stage==31)
        {
            Check(gains>=4 && gains==losses,"Focus events");
            Check(changed,"Original focus script did not exchange meshes");
            Check(borrowed && focused,"Missing destination or focus state");
        }
        End();
        complete=stage==sections.Length;
    }
}
