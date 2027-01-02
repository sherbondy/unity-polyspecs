using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Samples.StarterAssets;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SpinetTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[36];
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

    public XRPokeInteractor tip;
    public XRSimpleInteractable pad;
    public XRPokeFilter filter;
    public TrackedDeviceGraphicRaycaster caster;
    public XRPokeFollowAffordance lever, face, adjacent;
    public Button key;
    int enters, clicks, exits, downs, ups;
    int contacts, retreats;
    float deepest, furthest;

    void Start()
    {
        key.onClick.AddListener(() => clicks++);
        tip.uiHoverEntered.AddListener(e => contacts++);
        tip.uiHoverExited.AddListener(e => retreats++);
        pad.hoverEntered.AddListener(e => enters++);
        pad.hoverExited.AddListener(e => exits++);
        pad.selectEntered.AddListener(e => downs++);
        pad.selectExited.AddListener(e => ups++);
    }

    void Record(XRPokeFollowAffordance item)
    {
        Note(item.enabled); Note(item.pokeFollowTransform.localPosition);
        Note(item.initialPosition);
    }

    void Set(float x, float depth) => tip.transform.position = new Vector3(x, 0, depth);

    void LateUpdate()
    {
        if (complete) return;
        Note(tip.transform.position); Note(enters); Note(exits); Note(downs); Note(ups);
        Note(contacts); Note(retreats); Note(clicks);
        Note(tip.IsSelecting(pad)); Note(tip.IsHovering(pad));
        Note(TrackedDeviceGraphicRaycaster.IsPokeInteractingWithUI(tip));
        Note(TrackedDeviceGraphicRaycaster.IsPokeSelectingWithUI(tip));
        Note(filter.pokeStateData.Value.interactionStrength);
        Record(lever); Record(face); Record(adjacent);
        Note(tip.GetAttachPointVelocity());
        Note(filter.pokeStateData.Value.axisAlignedPokeInteractionPoint);
        var hit = TrackedDeviceGraphicRaycaster.TryGetPokeStateDataForInteractor(tip, out var contact);
        Note(hit); Note(contact.axisAlignedPokeInteractionPoint); Note(contact.interactionStrength);
        Note(contact.meetsRequirements);
        Check(hit == TrackedDeviceGraphicRaycaster.IsPokeInteractingWithUI(tip), "UI poke state and contact agree");
        Check(face.enabled && adjacent.enabled && lever.enabled, "Follow components found their target providers");
        var motion = lever.pokeFollowTransform.localPosition;
        deepest = Mathf.Max(deepest, Mathf.Abs(motion.z));
        furthest = Mathf.Max(furthest, Mathf.Abs(face.pokeFollowTransform.localPosition.z));
        Check(motion.magnitude <= lever.maxDistance + .00001f, "Clamped button depth");
        Check(adjacent.pokeFollowTransform.localPosition == Vector3.zero, "Adjacent UI button moved");
        switch(stage)
        {
            case 0:Set(.7f,.78f);break;
            case 1:Set(.7f,.91f);break;
            case 2:Set(.7f,.96f);break;
            case 3:Set(.7f,.98f);break;
            case 4:Set(.7f,.995f);break;
            case 6:Set(.7f,1.015f);break;
            case 8:Set(.7f,.96f);break;
            case 9:Set(.7f,.78f);break;
            case 11:lever.ResetFollowTransform();break;
            case 12:Set(-.6f,.86f);break;
            case 13:Set(-.6f,.94f);break;
            case 16:Set(-.6f,.999f);break;
            case 19:Set(-.6f,.96f);break;
            case 22:Set(-.6f,.76f);break;
            case 24:tip.clickUIOnDown=true;Set(-.6f,.94f);break;
            case 27:Set(-.6f,.9995f);break;
            case 30:Set(-.6f,.95f);break;
            case 32:Set(-.6f,.76f);break;
            case 35:
                Note(deepest); Note(furthest);
                Check(deepest > .001f && downs == 1 && ups == 1, "Filtered press, displacement and release");
                Check(furthest > .001f && clicks == 2, "Two canvas presses and animated depth");
                break;
        }
        End();
        complete = stage == sections.Length;
    }
}
