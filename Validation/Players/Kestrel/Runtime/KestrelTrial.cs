using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class KestrelTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public XRDirectInteractor sweep,trigger;
    public XRSimpleInteractable a,b,c,pad;
    public SphereCollider sensor;
    public BoxCollider foreign,box;
    readonly List<IXRInteractable> hits=new List<IXRInteractable>();
    readonly List<IXRInteractable> sorted=new List<IXRInteractable>();
    int inSweep,outSweep,inTrigger,outTrigger;
    public int count, stage, checks;
    public int[] sections = new int[24];
    public float[] samples = new float[1750];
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
        sweep.hoverEntered.AddListener(e=>inSweep++);
        sweep.hoverExited.AddListener(e=>outSweep++);
        trigger.hoverEntered.AddListener(e=>inTrigger++);
        trigger.hoverExited.AddListener(e=>outTrigger++);
    }

    int Code(IXRInteractable t) => t==a?1:t==b?2:t==c?3:t==pad?4:0;

    void Measure(XRDirectInteractor hand)
    {
        hits.Clear();sorted.Clear();
        hand.GetValidTargets(hits);
        room.GetValidTargets(hand,sorted);
        Check(hits.Count==sorted.Count,"target count");
        Check(hits.Count<=3,"per-hand contact set");
        Note(hits.Count);Note(sorted.Count);
        for(int i=0;i<3;i++){
            int direct=i<hits.Count?Code(hits[i]):0;
            int throughManager=i<sorted.Count?Code(sorted[i]):0;
            Note(direct);Note(throughManager);
            Check(direct==throughManager,"manager order");
        }
        Note(hand.hasHover);Note(hand.hasSelection);
        Note(hand.interactablesHovered.Count);
        Note(hand.IsHovering(a));Note(hand.IsHovering(b));Note(hand.IsHovering(c));Note(hand.IsHovering(pad));
        Note((int)hand.physicsLayerMask);Note((int)hand.physicsTriggerInteraction);
        Note(hand.usingSphereColliderAccuracyImprovement);
        Check(hand.hasHover==(hand.interactablesHovered.Count>0),"hover list");
        Check(hand.hasSelection==hand.isPerformingManualInteraction,"manual ownership");
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        Measure(sweep);Measure(trigger);
        Note(inSweep);Note(outSweep);Note(inTrigger);Note(outTrigger);
        Note(sensor.enabled);Note(box.enabled);Note(room.IsColliderRegisteredToInteractable(foreign));
        Note(sweep.CanHover((IXRHoverInteractable)a));Note(sweep.CanSelect((IXRSelectInteractable)b));Note(sweep.transform.position);Note(trigger.transform.position);
        Check(sweep.usingSphereColliderAccuracyImprovement&&!trigger.usingSphereColliderAccuracyImprovement,"active modes");
        Check(sweep.improveAccuracyWithSphereCollider&&!sweep.GetComponent<SphereCollider>().enabled,"sweep disables shape");
        Check(inSweep-outSweep==sweep.interactablesHovered.Count,"sweep transitions");
        Check(inTrigger-outTrigger==trigger.interactablesHovered.Count,"trigger transitions");
        switch(stage)
        {
            case 0:
                Check(!sweep.hasHover&&!trigger.hasHover,"empty");
                sweep.transform.position=Vector3.right*.8f;
                trigger.transform.position=new Vector3(.5f,1,0);
                Physics.SyncTransforms();
                break;
            case 1:
                Check(sweep.IsHovering(a)&&sweep.IsHovering(b),"crossed both pads");
                break;
            case 2:
                Check(!sweep.hasHover&&trigger.IsHovering(pad),"settle after crossing");
                sweep.transform.position=Vector3.right*.515f;
                Physics.SyncTransforms();
                break;
            case 3:break;
            case 4:
                sweep.GetValidTargets(hits);
                Check(hits.Count==2&&hits[0]==a&&hits[1]==b,"nearest pad");
                sweep.physicsLayerMask=1<<9;
                break;
            case 5:
                Check(!sweep.hasHover,"ignore trigger");
                sweep.physicsTriggerInteraction=QueryTriggerInteraction.Collide;
                break;
            case 6:
                Check(sweep.IsHovering(c)&&sweep.interactablesHovered.Count==1,"include trigger");
                sweep.physicsLayerMask=1|(1<<9);
                break;
            case 7:
                Check(sweep.interactablesHovered.Count==3,"mixed layers");
                sweep.StartManualInteraction((IXRSelectInteractable)c);
                Check(!sweep.CanHover((IXRHoverInteractable)a)&&!sweep.CanSelect((IXRSelectInteractable)b),"hide competitors");
                break;
            case 8:
                Check(c.IsSelected(sweep)&&sweep.IsHovering(c),"held trigger");
                sweep.EndManualInteraction();
                sensor.enabled=false;
                break;
            case 9:break;
            case 10:
                Check(!trigger.hasHover,"disabled trigger");
                sensor.enabled=true;
                box.enabled=false;
                c.enabled=false;
                break;
            case 11:
                Check(!sweep.IsHovering(c)&&!room.IsColliderRegisteredToInteractable(foreign),"unregister");
                box.enabled=true;
                break;
            case 12:break;
            case 13:
                Check(trigger.IsHovering(pad),"trigger re-entry");
                sweep.enabled=false;
                c.enabled=true;
                break;
            case 14:
                Check(!sweep.hasHover&&!room.IsRegistered((IXRInteractor)sweep),"paused");
                sweep.enabled=true;
                trigger.enabled=false;
                break;
            case 15:break;
            case 16:
                Check(sweep.IsHovering(c)&&!trigger.hasHover,"reacquire");
                trigger.enabled=true;
                break;
            case 17:break;
            case 18:
                Check(trigger.IsHovering(pad),"resume");
                sweep.physicsLayerMask=0;
                trigger.transform.position=Vector3.up;
                Physics.SyncTransforms();
                break;
            case 19:break;
            case 20:
                Check(!sweep.hasHover&&!trigger.hasHover,"clear");
                sweep.physicsLayerMask=1;
                sweep.transform.position=Vector3.right*.55f;
                break;
            case 21:break;
            case 22:
                sweep.GetValidTargets(hits);
                Check(hits.Count==2&&hits[0]==b&&hits[1]==a,"order changed");
                sweep.physicsLayerMask=0;
                break;
            case 23:
                Check(inSweep==outSweep&&inTrigger==outTrigger&&inTrigger>=2,"balanced events");
                complete=true;
                break;
        }
        End();
    }
}
