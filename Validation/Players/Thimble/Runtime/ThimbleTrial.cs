using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Filtering;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class ThimbleTrial : MonoBehaviour
{
    public XRInteractionManager room;
    public XRPokeInteractor tip;
    public XRSimpleInteractable pad, unfiltered;
    public XRPokeFilter filter;
    public BoxCollider surface;
    readonly List<IXRInteractable> hits=new List<IXRInteractable>();
    int enters,exits,downs,ups,canceled;
    public int count, stage, checks;
    public int[] sections = new int[30];
    public float[] samples = new float[2400];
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


    // The tracker measures metres per *unscaled* second, independent of
    // the capture rate. Derive a reference from the actual pose/time pairs
    // using centered double-precision covariance. Compare displacement error
    // per sample so both clocks must account for the same fingertip path.
    readonly double[] times=new double[30];
    readonly Vector3[] poses=new Vector3[30];
    int poseCount;

    void CheckVelocity(Vector3 p)
    {
        if(tip.enabled){
            times[poseCount]=Time.unscaledTime;
            poses[poseCount++]=p;
        }
        var actual=tip.GetAttachPointVelocity();
        Vector3 error=actual;
        if(poseCount>1){
            int first=Math.Max(0,poseCount-20);
            double span=times[poseCount-1]-times[first],w=0,t=0;
            for(int i=first;i<poseCount;i++){
                double u=(times[i]-times[first])/span;
                w+=1+u;
                t+=u*(1+u);
            }
            double mean=t/w,denominator=0,x=0,y=0,z=0;
            for(int i=first;i<poseCount;i++){
                double u=(times[i]-times[first])/span;
                double coefficient=(1+u)*(u-mean);
                denominator+=coefficient*(u-mean);
                x+=coefficient*poses[i].x;
                y+=coefficient*poses[i].y;
                z+=coefficient*poses[i].z;
            }
            double d=denominator*span;
            var expected=new Vector3((float)(x/d),(float)(y/d),(float)(z/d));
            error=(actual-expected)*(float)(span/(poseCount-first-1));
        }
        Check(error.magnitude<.00002f,"tip velocity from elapsed time");
        Note(error);
    }

    void Start()
    {
        tip.hoverEntered.AddListener(e=>enters++);
        tip.hoverExited.AddListener(e=>exits++);
        tip.selectEntered.AddListener(e=>downs++);
        tip.selectExited.AddListener(e=>{ups++;if(e.isCanceled)canceled++;});
    }

    void Record(PokeStateData data)
    {
        Note(data.target==pad.transform);Note(data.target!=null);
        Note(data.meetsRequirements);Note(data.interactionStrength);
        Note(data.pokeInteractionPoint);Note(data.axisAlignedPokeInteractionPoint);Note(data.axisNormal);
        Check(data.interactionStrength>=0&&data.interactionStrength<=1,"bounded travel");
    }

    void Set(float depth,float side=0) => tip.transform.position=new Vector3(side,0,depth);

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        tip.GetValidTargets(hits);
        Check(hits.Count<=1,"one active pad");
        Check(enters-exits==tip.interactablesHovered.Count,"hover edges");
        Check(downs-ups==tip.interactablesSelected.Count,"selection edges");
        Check(tip.IsSelecting(pad)==pad.IsSelected(tip),"selection reciprocity");
        Check(tip.IsHovering(pad)==pad.IsHovered(tip),"hover reciprocity");
        Check(filter.pokeInteractable==pad&&filter.pokeCollider==surface,"stored references");
        Check(pad.selectFilters.count==1&&pad.interactionStrengthFilters.count==1,"one filter per list");
        Note(tip.transform.position);CheckVelocity(tip.transform.position);Note(tip.GetAttachPointAngularVelocity());
        Note(enters);Note(exits);Note(downs);Note(ups);Note(canceled);
        Note(tip.hasHover);Note(tip.hasSelection);Note(tip.IsHovering(pad));Note(tip.IsSelecting(pad));
        Note(tip.IsHovering(unfiltered));Note(tip.IsSelecting(unfiltered));
        Note(hits.Count);Note(hits.Count>0&&hits[0]==pad);Note(tip.requirePokeFilter);
        Note(filter.canProcess);Note(tip.enabled);Note(surface.enabled);Note((int)tip.physicsLayerMask);
        Note(pad.GetInteractionStrength(tip));Note(tip.GetInteractionStrength(pad));
        Record(tip.pokeStateData.Value);
        Record(filter.pokeStateData.Value);
        switch(stage)
        {
            case 0:
                Check(room.IsRegistered((IXRInteractor)tip)&&!tip.hasHover,"registered at rest");
                Set(.91f);
                break;
            case 1:
                Check(tip.IsHovering(pad)&&!tip.hasSelection,"hover before contact");
                Set(.94f);
                break;
            case 2:Set(.96f);break;
            case 3:
                Check(filter.pokeStateData.Value.interactionStrength>0,"initial contact");
                Set(.98f);
                break;
            case 4:
                Check(filter.pokeStateData.Value.interactionStrength>.5f&&!tip.hasSelection,"partial travel");
                Set(.995f);
                break;
            case 5:
                Check(tip.IsSelecting(pad)&&downs==1,"press");
                Set(1.015f);
                break;
            case 6:
                Check(tip.IsSelecting(pad)&&downs==1,"held");
                Set(.96f);
                break;
            case 7:
                Check(ups==1&&!tip.hasSelection&&tip.hasHover,"withdrawal");
                Set(.77f);
                break;
            case 8:break;
            case 9:
                Check(!tip.hasHover,"clear");
                Set(.91f,.45f);
                break;
            case 10:
                Check(!tip.hasHover,"unfiltered pad excluded");
                tip.requirePokeFilter=false;
                break;
            case 11:
                Check(tip.IsHovering(unfiltered),"unfiltered pad allowed");
                tip.requirePokeFilter=true;
                Set(.78f);
                break;
            case 12:
                Check(tip.IsSelecting(unfiltered)&&!tip.hasHover,"preserve selection beyond hover");
                tip.keepSelectedTargetValid=false;
                filter.enabled=false;
                Set(.93f);
                break;
            case 13:
                Check(!tip.hasHover&&!filter.canProcess&&!tip.hasSelection,"inactive filter");
                filter.enabled=true;
                break;
            case 14:
                Check(tip.hasHover,"restored filter");
                tip.physicsLayerMask=0;
                break;
            case 15:
                Check(!tip.hasHover,"mask exclusion");
                tip.physicsLayerMask=1;
                // Start a new straight-in approach after the lateral
                // excursion. Re-enabling clears XRI's velocity history.
                tip.enabled=false;
                tip.enabled=true;
                poseCount=0;
                surface.isTrigger=true;
                break;
            case 16:
                Check(!tip.hasHover,"ignore trigger");
                tip.physicsTriggerInteraction=QueryTriggerInteraction.Collide;
                break;
            case 17:
                Check(tip.hasHover,"include trigger");
                Set(.969f);
                break;
            case 18:Set(1.01f);break;
            case 19:
                Check(tip.IsSelecting(pad),"trigger press");
                tip.enabled=false;
                break;
            case 20:
                Check(!tip.hasHover&&!tip.hasSelection&&canceled>=1,"canceled on disable");
                surface.isTrigger=false;
                Set(.78f);
                poseCount=0;
                tip.enabled=true;
                break;
            case 21:
                var profile=new PokeThresholdData{pokeDirection=PokeAxis.Z,interactionDepthOffset=.01f,
                    enablePokeAngleThreshold=true,pokeAngleThreshold=30};
                filter.pokeConfiguration=new PokeThresholdDatumProperty(profile);
                Check(filter.pokeConfiguration.Value==profile,"live threshold");
                Set(.93f);
                break;
            case 22:Set(.96f);break;
            case 23:Set(.981f);break;
            case 24:
                Set(.996f);
                break;
            case 25:
                Check(tip.IsSelecting(pad),"threshold press");
                Set(.925f);
                break;
            case 26:
                surface.enabled=false;
                break;
            case 27:
                Check(!tip.hasHover,"disabled surface");
                surface.enabled=true;
                Set(.78f);
                break;
            case 28:break;
            case 29:
                Check(enters==exits&&downs==ups&&downs>=3,"balanced lifecycle");
                complete=true;
                break;
        }
        End();
    }
}
