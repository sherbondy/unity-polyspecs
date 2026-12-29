using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;
using UnityEngine.XR.Interaction.Toolkit.Attachment;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Casters;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Visuals;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class BasculeTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public NearFarInteractor pen;
    public CurveInteractionCaster ray;
    public SphereInteractionCaster near;
    public InteractionAttachController anchor;
    public XRSimpleInteractable pad,button;
    public Transform grip;
    readonly List<IXRInteractable> targets=new List<IXRInteractable>();
    int updates,entered,exited,hovered,left,changes;
    int region;
    public int count, stage, checks;
    public int[] sections = new int[34];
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
        pen.selectInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
        pen.hoverEntered.AddListener(e=>hovered++);
        pen.hoverExited.AddListener(e=>left++);
        pen.selectEntered.AddListener(e=>entered++);
        pen.selectExited.AddListener(e=>exited++);
        pen.selectionRegion.Subscribe(r=>{changes++;region=(int)r;});
        anchor.attachUpdated+=()=>updates++;
    }
    void Select(bool down)=>pen.selectInput.QueueManualState(down,down?1f:0f);

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        var link=pen.interactionAttachController;
        var view=(ICurveInteractionDataProvider)pen;
        var line=(IXRRayProvider)pen;
        var held=link.GetOrCreateAnchorTransform();
        room.GetValidTargets(pen,targets);
        Check(pen.farInteractionCaster==ray&&pen.nearInteractionCaster==near,"authored casts");
        Check(link==anchor&&held==pen.attachTransform,"shared anchor");
        Check(updates>0,"anchor callback");
        Check(left<=hovered&&exited<=entered,"balanced events");
        Note(pen.enableNearCasting);Note(pen.enableFarCasting);Note(pen.isSelectActive);
        Note(near.castRadius);Note(ray.castDistance);Note(pen.hasSelection);Note(pen.hasHover);
        Note((int)pen.selectionRegion.Value);Note(changes);Note(region);
        Note(pad.isHovered);Note(pad.isSelected);Note(button.isHovered);Note(button.isSelected);
        Note(held.position);Note(held.localPosition);Note(held.rotation);Note(link.hasOffset);Note(updates);
        Note(entered);Note(exited);Note(hovered);Note(left);Note(targets.Count);
        Note(targets.Count>0&&targets[0]==pad);Note(targets.Count>0&&targets[0]==button);
        Note(view.isActive);Note(view.hasValidSelect);Note(view.curveOrigin.position);Note(view.lastSamplePoint);
        Note((int)view.TryGetCurveEndPoint(out var to));Note(to);
        Note((int)view.TryGetCurveEndPoint(out var snapped,true,true));Note(snapped);
        Note((int)view.TryGetCurveEndNormal(out var normal));Note(normal);
        Note((int)view.TryGetCurveEndNormal(out var local,true));Note(local);
        Note(line.rayEndPoint);Note(line.rayEndTransform==pad.transform);Note(line.rayEndTransform==button.transform);
        Note((int)link.motionStabilizationMode);Note(anchor.useMomentum);Note(anchor.smoothOffset);
        Note(link.transformToFollow.position);
        switch(stage){
            case 0:break;
            case 1:Select(true);break;
            case 2:break;
            case 3:pen.transform.position=new Vector3(.1f,0,0);break;
            case 4:pen.transform.rotation=Quaternion.Euler(0,20,0);break;
            case 5:pen.interactionAttachController.ApplyLocalPositionOffset(new Vector3(0,.1f,.2f));break;
            case 6:pen.interactionAttachController.ApplyLocalRotationOffset(Quaternion.Euler(0,45,0));break;
            case 7:pen.enableFarCasting=false;break;
            case 8:Select(false);break;
            case 9:break;
            case 10:pen.transform.SetPositionAndRotation(new Vector3(0,0,.7f),Quaternion.identity);break;
            case 11:pen.enableFarCasting=true;break;
            case 12:Select(true);break;
            case 13:break;
            case 14:pen.transform.position=Vector3.zero;break;
            case 15:Select(false);break;
            case 16:break;
            case 17:pen.farAttachMode=InteractorFarAttachMode.Near;Select(true);break;
            case 18:break;
            case 19:Select(false);break;
            case 20:pen.transform.position=Vector3.forward*.65f;break;
            case 21:near.castRadius=.12f;break;
            case 22:pen.enableNearCasting=false;break;
            case 23:pen.enableFarCasting=false;break;
            case 24:pen.enableFarCasting=true;break;
            case 25:pad.gameObject.SetActive(false);break;
            case 26:ray.castDistance=1;break;
            case 27:ray.castDistance=4;pen.farAttachMode=InteractorFarAttachMode.Far;Select(true);break;
            case 28:break;
            case 29:Select(false);break;
            case 30:pen.enableNearCasting=true;pad.gameObject.SetActive(true);break;
            case 31:pen.transform.position=Vector3.zero;break;
            case 32:break;
            case 33:complete=true;break;
        }
        Physics.SyncTransforms();
        End();
    }
}
