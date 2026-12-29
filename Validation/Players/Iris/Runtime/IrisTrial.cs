using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class IrisTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public XRGazeInteractor gaze;
    public Transform aim;
    public XRSimpleInteractable pad;
    public XRInteractableSnapVolume secondary;
    public BoxCollider surface;
    public SphereCollider backup;
    readonly List<XRInteractableSnapVolume> registered=new List<XRInteractableSnapVolume>();
    int arrivals,departures,selections,releases,canceled;
    public int count, stage, checks;
    public int[] sections = new int[59];
    public float[] samples = new float[8192];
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
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Start()
    {
        pad.hoverEntered.AddListener(e=>arrivals++);
        pad.hoverExited.AddListener(e=>departures++);
        pad.selectEntered.AddListener(e=>selections++);
        pad.selectExited.AddListener(e=>{releases++;if(e.isCanceled)canceled++;});
    }

    void Sample(XRInteractableSnapVolume item)
    {
        var col=item.snapCollider;
        Check(col!=null&&col.isTrigger,"trigger");
        Check(item.interactable==null||item.interactable==pad,"bound target");
        Note(item.enabled);Note(item.interactable==pad);Note(item.snapToCollider==surface);
        Note(item.interactableObject==pad);Note(item.disableSnapColliderWhenSelected);
        Note(item.transform.position);Note(item.transform.lossyScale);
        Note(col.enabled);Note(col==backup);
        Note(col is SphereCollider sphere?sphere.radius:-1);
        Note(item.GetClosestPoint(new Vector3(1,.1f,1)));
        Note(item.GetClosestPointOfAttachTransform(gaze));
        Note(room.IsRegistered(item));
        Note(room.IsColliderRegisteredSnapVolume(col));
        Note(room.TryGetInteractableForCollider(col,out var target,out var volume));
        Note(target==pad);Note(volume==item);
    }
    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        var generated=gaze.gazeAssistanceSnapVolume;
        room.GetRegisteredSnapVolumes(registered);
        Check(generated!=null&&generated!=secondary,"distinct volumes");
        Check(departures<=arrivals&&releases<=selections,"balanced events");
        Note(registered.Count);Note(registered.Contains(secondary));Note(registered.Contains(generated));
        Note(gaze.hasHover);Note(gaze.hasSelection);Note(gaze.isSelectActive);
        Note(pad.isHovered);Note(pad.isSelected);Note(room.CanSelect(gaze,pad));Note(room.CanHover(gaze,pad));
        Note(arrivals);Note(departures);Note(selections);Note(releases);Note(canceled);
        Note(gaze.TryGetCurrent3DRaycastHit(out var hit));Note(hit.collider==surface);
        Note(gaze.rayEndPoint);Note(gaze.rayEndTransform==pad.transform);
        Sample(generated);
        Sample(secondary);
        switch(stage){
            case 0:break;
            case 1:break;
            case 2:break;
            case 3:break;
            case 4:break;
            case 5:break;
            case 6:break;
            case 7:break;
            case 8:break;
            case 9:break;
            case 10:break;
            case 11:aim.localPosition=Vector3.right;break;
            case 12:pad.overrideGazeTimeToSelect=true;pad.gazeTimeToSelect=.046f;pad.overrideTimeToAutoDeselectGaze=true;pad.timeToAutoDeselectGaze=.047f;aim.localPosition=Vector3.zero;break;
            case 13:break;
            case 14:break;
            case 15:break;
            case 16:break;
            case 17:break;
            case 18:break;
            case 19:aim.localPosition=Vector3.right;break;
            case 20:break;
            case 21:pad.allowGazeSelect=false;aim.localPosition=Vector3.zero;break;
            case 22:break;
            case 23:break;
            case 24:break;
            case 25:break;
            case 26:gaze.gazeAssistanceCalculation=XRGazeInteractor.GazeAssistanceCalculation.ColliderSize;gaze.gazeAssistanceColliderScale=.75f;break;
            case 27:gaze.gazeAssistanceDistanceScaling=true;break;
            case 28:gaze.clampGazeAssistanceDistanceScaling=true;gaze.gazeAssistanceDistanceScalingClampValue=.9f;break;
            case 29:pad.allowGazeAssistance=false;break;
            case 30:pad.allowGazeInteraction=false;break;
            case 31:break;
            case 32:pad.allowGazeInteraction=pad.allowGazeSelect=pad.allowGazeAssistance=true;gaze.autoDeselect=false;break;
            case 33:break;
            case 34:break;
            case 35:break;
            case 36:secondary.disableSnapColliderWhenSelected=false;break;
            case 37:secondary.disableSnapColliderWhenSelected=true;break;
            case 38:pad.enabled=false;break;
            case 39:break;
            case 40:secondary.snapCollider=backup;break;
            case 41:secondary.enabled=false;break;
            case 42:secondary.enabled=true;break;
            case 43:pad.enabled=true;break;
            case 44:break;
            case 45:break;
            case 46:break;
            case 47:aim.localRotation=Quaternion.Euler(0,40,0);break;
            case 48:break;
            case 49:break;
            case 50:aim.localRotation=Quaternion.identity;break;
            case 51:break;
            case 52:break;
            case 53:break;
            case 54:break;
            case 55:break;
            case 56:aim.localPosition=Vector3.right;break;
            case 57:break;
            case 58:complete=true;break;
        }
        Physics.SyncTransforms();
        End();
    }
}
