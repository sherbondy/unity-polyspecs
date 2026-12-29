using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Readers;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class PrismTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public XRRayInteractor pen;
    public XRSimpleInteractable nearPad,farPad;
    public BoxCollider blocker;
    public SphereCollider zero;
    readonly List<IXRInteractable> targets=new List<IXRInteractable>();
    Vector3[] points;
    int enters,exits,accepted,released,activated,deactivated,callbacks;
    public int count, stage, checks;
    public int[] sections = new int[46];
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
        pen.activateInput.inputSourceMode=XRInputButtonReader.InputSourceMode.ManualValue;
        pen.hoverEntered.AddListener(e=>enters++);
        pen.hoverExited.AddListener(e=>exits++);
        pen.selectEntered.AddListener(e=>accepted++);
        pen.selectExited.AddListener(e=>released++);
        Listen(nearPad);
        Listen(farPad);
    }
    void Listen(XRSimpleInteractable pad)
    {
        pad.activated.AddListener(e=>{
            activated++;
            if(e.interactableObject==pad&&e.interactorObject==pen)callbacks++;
        });
        pad.deactivated.AddListener(e=>{
            deactivated++;
            if(e.interactableObject==pad&&e.interactorObject==pen)callbacks++;
        });
    }
    void Select(bool down)=>pen.selectInput.QueueManualState(down,down?1f:0f);
    void Activate(bool down)=>pen.activateInput.QueueManualState(down,down?1f:0f);
    int Item(Transform node)=>node==null?0:node==nearPad.transform?1:node==farPad.transform?2:node==blocker.transform?3:4;

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        room.GetValidTargets(pen,targets);
        bool hasLine=pen.GetLinePoints(ref points,out var countOnLine);
        bool info=pen.TryGetHitInfo(out var position,out var normal,out var index,out bool valid);
        bool hasHit=pen.TryGetCurrent3DRaycastHit(out var hit,out var endpoint);
        bool hasResult=pen.TryGetCurrentRaycast(out var hit3,out var end3,out var ui,out var endUI,out bool closestUI);
        bool dot=Physics.Raycast(new Vector3(2,0,0),Vector3.forward,out var dotHit,2,4,QueryTriggerInteraction.Collide);

        Check(hasLine&&countOnLine>=2,"sample points");
        Check(!hasHit||hit.collider!=null,"live collider");
        Check(hasHit==(hit3.HasValue&&hit3.Value.collider!=null)&&(!hasHit||hit3.Value.collider==hit.collider),"matching current hit");
        Check((!ui.HasValue||!ui.Value.isValid)&&!closestUI,"UI disabled");
        Check(released<=accepted&&exits<=enters,"balanced lifecycle");
        Check(callbacks==activated+deactivated,"activation payload");
        Note((int)pen.lineType);Note((int)pen.hitDetectionType);
        Note(hasLine);Note(countOnLine);
        Note(points[0]);Note(points[countOnLine/2]);Note(points[countOnLine-1]);
        Note(info);Note(valid);Note(index);Note(position);Note(normal);
        Note(hasResult);Note(hasHit);Note(end3);Note(endpoint);Note(endUI);Note(closestUI);Note(ui.HasValue);Note(hit3.HasValue);
        Note(Item(hit.transform));Note(hit.distance);Note(hit.point);Note(hit.normal);
        Note(pen.rayEndPoint);Note(Item(pen.rayEndTransform));
        Note(targets.Count);
        for(int i=0;i<2;i++)Note(i>=targets.Count?0:Item(targets[i].transform));
        Note(pen.hasHover);Note(pen.hasSelection);Note(pen.isHoverActive);Note(pen.isSelectActive);
        Note(nearPad.isHovered);Note(nearPad.isSelected);Note(farPad.isHovered);Note(farPad.isSelected);
        Note(pen.GetAttachTransform(nearPad).position);
        Note(pen.GetAttachTransform(farPad).position);
        Note(pen.selectInput.ReadIsPerformed());Note(pen.selectInput.ReadWasPerformedThisFrame());Note(pen.selectInput.ReadWasCompletedThisFrame());
        Note(enters);Note(exits);Note(accepted);Note(released);Note(activated);Note(deactivated);Note(callbacks);
        Note(dot);Note(dotHit.distance);Note(zero.bounds.size);
        switch(stage){
            case 0:break;
            case 1:Select(true);break;
            case 2:Activate(true);break;
            case 3:break;
            case 4:Activate(false);break;
            case 5:pen.transform.position=new Vector3(.65f,0,0);break;
            case 6:break;
            case 7:Select(false);break;
            case 8:pen.transform.position=Vector3.zero;break;
            case 9:blocker.enabled=true;break;
            case 10:blocker.isTrigger=true;break;
            case 11:pen.raycastTriggerInteraction=QueryTriggerInteraction.Collide;break;
            case 12:blocker.enabled=false;pen.hitClosestOnly=false;break;
            case 13:pen.allowHoveredActivate=true;Activate(true);break;
            case 14:Activate(false);break;
            case 15:pen.maxRaycastDistance=.65f;break;
            case 16:pen.maxRaycastDistance=5;nearPad.gameObject.SetActive(false);break;
            case 17:Select(true);break;
            case 18:Select(false);break;
            case 19:nearPad.gameObject.SetActive(true);pen.hitClosestOnly=true;break;
            case 20:pen.transform.position=new Vector3(.28f,0,0);break;
            case 21:pen.hitDetectionType=XRRayInteractor.HitDetectionType.SphereCast;pen.sphereCastRadius=.06f;break;
            case 22:pen.sphereCastRadius=.13f;break;
            case 23:pen.hitDetectionType=XRRayInteractor.HitDetectionType.ConeCast;pen.coneCastAngle=12;break;
            case 24:pen.transform.position=Vector3.zero;break;
            case 25:pen.hitDetectionType=XRRayInteractor.HitDetectionType.Raycast;pen.lineType=XRRayInteractor.LineType.BezierCurve;pen.controlPointDistance=1;pen.controlPointHeight=.3f;pen.endPointDistance=4;pen.endPointHeight=-.4f;break;
            case 26:pen.controlPointHeight=1.5f;break;
            case 27:pen.sampleFrequency=34;break;
            case 28:pen.controlPointHeight=.2f;pen.hitDetectionType=XRRayInteractor.HitDetectionType.SphereCast;break;
            case 29:pen.hitDetectionType=XRRayInteractor.HitDetectionType.Raycast;pen.lineType=XRRayInteractor.LineType.ProjectileCurve;pen.velocity=6;pen.acceleration=9;pen.additionalGroundHeight=1;pen.additionalFlightTime=.2f;break;
            case 30:pen.transform.rotation=Quaternion.Euler(-22,0,0);break;
            case 31:pen.velocity=4;pen.sampleFrequency=8;break;
            case 32:pen.transform.rotation=Quaternion.identity;pen.lineType=XRRayInteractor.LineType.StraightLine;pen.selectActionTrigger=XRBaseInputInteractor.InputTriggerType.Toggle;break;
            case 33:Select(true);break;
            case 34:Select(false);break;
            case 35:break;
            case 36:Select(true);break;
            case 37:Select(false);break;
            case 38:pen.selectActionTrigger=XRBaseInputInteractor.InputTriggerType.Sticky;Select(true);break;
            case 39:Select(false);break;
            case 40:Select(true);break;
            case 41:Select(false);break;
            case 42:pen.raycastMask=0;break;
            case 43:pen.raycastMask=1;break;
            case 44:break;
            case 45:complete=true;break;
        }
        Physics.SyncTransforms();
        End();
    }
}
