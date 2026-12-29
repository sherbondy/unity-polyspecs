using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Attachment;
using UnityEngine.XR.Interaction.Toolkit.Interactors.Casters;
using UnityEngine.XR.Interaction.Toolkit.UI;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SearchlightTrial : MonoBehaviour
{
    public SphereInteractionCaster near;
    public CurveInteractionCaster far;
    public XRInteractionManager manager;
    public BoxCollider target, sensor;
    public Transform mount, hand;
    readonly List<Collider> items=new List<Collider>();
    readonly List<RaycastHit> hits=new List<RaycastHit>();
    readonly AttachPointVelocityTracker tracker=new AttachPointVelocityTracker();
    TrackedDeviceModel pointer=new TrackedDeviceModel(31);
    public int count, stage, checks;
    public int[] sections = new int[28];
    public float[] samples = new float[2850];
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

    // XRI uses the unscaled clock. Estimate samples per second with a
    // centered fit over the actual timestamps of the last twenty poses.
    // Spin uses displacement pairs and therefore starts at index one.
    readonly double[] times=new double[28];
    int first;
    float SamplesPerSecond(int skip)
    {
        int begin=Math.Max(first,stage-19);
        if(stage<=begin+skip)return 0;
        double span=times[stage]-times[begin];
        double w=0,t=0;
        for(int i=begin+skip;i<=stage;i++){
            double u=(times[i]-times[begin])/span;
            w+=1+u;
            t+=u*(1+u);
        }
        double mean=t/w,cov=0,variance=0;
        for(int i=begin+skip;i<=stage;i++){
            double u=(times[i]-times[begin])/span;
            double offset=u-mean;
            cov+=(1+u)*offset*(i-begin);
            variance+=(1+u)*offset*offset;
        }
        return (float)(cov/(variance*span));
    }

    void Start()
    {
        near.enableStabilization=far.enableStabilization=false;
        near.castRadius=.09f;
        near.physicsLayerMask=far.raycastMask=1<<8;
        near.physicsTriggerInteraction=far.raycastTriggerInteraction=QueryTriggerInteraction.Ignore;
        far.hitDetectionType=CurveInteractionCaster.HitDetectionType.Raycast;
        far.castDistance=4;
        far.targetNumCurveSegments=1;
        Check(near.isInitialized&&!far.isInitialized,"deferred rebuild");
        Check(near.castOrigin==near.transform&&far.castOrigin==far.transform,"authored origin");
    }

    int Identity(Collider c)=>c==target?1:c==sensor?2:0;

    void Move()
    {
        switch(stage)
        {
            case 1: near.transform.position=Vector3.forward; break;
            case 2: near.transform.position=new Vector3(1,0,1); break;
            case 3: far.transform.position=Vector3.right;break;
            case 4: near.transform.position=sensor.transform.position;break;
            case 5: near.physicsTriggerInteraction=far.raycastTriggerInteraction=QueryTriggerInteraction.Collide;break;
            case 6: far.transform.position=Vector3.right*.29f;break;
            case 7:
                far.hitDetectionType=CurveInteractionCaster.HitDetectionType.SphereCast;
                far.sphereCastRadius=.125f;
                break;
            case 8:
                far.hitDetectionType=CurveInteractionCaster.HitDetectionType.ConeCast;
                far.coneCastAngle=12;
                break;
            case 9: near.physicsLayerMask=far.raycastMask=0;break;
            case 10:
                near.physicsLayerMask=far.raycastMask=1<<8;
                far.hitDetectionType=CurveInteractionCaster.HitDetectionType.Raycast;
                far.castOrigin=mount;
                break;
            case 11: far.castDistance=.6f;break;
            case 12: far.castDistance=3.4f;far.targetNumCurveSegments=5;break;
            case 13: far.targetNumCurveSegments=19;break;
            case 14: mount.rotation=Quaternion.Euler(0,35,0);break;
            case 15:
                far.enabled=near.enabled=false;
                near.transform.position=Vector3.up*2;
                far.enabled=near.enabled=true;
                break;
            case 16: mount.rotation=Quaternion.identity;break;
            case 17:
                target.gameObject.layer=9;
                near.transform.position=target.transform.position;
                break;
            case 18: near.physicsLayerMask=far.raycastMask=1<<9;break;
            case 19: near.transform.position=new Vector3(.26f,0,1); break;
            case 20:
                mount.position=new Vector3(-1,0,0);
                mount.rotation=Quaternion.Euler(0,45,0);
                far.targetNumCurveSegments=3;
                break;
            case 21: far.castDistance=8;break;
            case 22:
                mount.SetPositionAndRotation(Vector3.right,Quaternion.identity);
                near.physicsLayerMask=far.raycastMask=(1<<9)|(1<<8);
                break;
            case 23:
                mount.position=Vector3.left;
                far.hitDetectionType=CurveInteractionCaster.HitDetectionType.SphereCast;
                break;
            case 24:
                far.hitDetectionType=CurveInteractionCaster.HitDetectionType.Raycast;
                far.castOrigin=far.transform;
                break;
            case 25:
                far.transform.position=Vector3.zero;
                far.targetNumCurveSegments=1;
                break;
            case 26: near.castRadius=.02f;break;
            case 27: near.castRadius=.1f;break;
        }
        Physics.SyncTransforms();
    }
    void Update()
    {
        if(complete)return;
        Move();
        items.Clear();
        bool close=((IInteractionCaster)near).TryGetColliderTargets(manager,items);
        Note(close); Note(items.Count); Note(items.Contains(target)); Note(items.Contains(sensor));
        Check(items.Count>0==close,"sphere result");
        if(stage==1||stage==18||stage==27)Check(items.Contains(target),"stationary overlap");
        if(stage==4||stage==26)Check(!close,"excluded overlap");
        if(stage==5)Check(items.Contains(sensor),"trigger overlap");

        items.Clear(); hits.Clear();
        bool found=far.TryGetColliderTargets(manager,items,hits);
        Check((items.Count>0)==found&&items.Count==hits.Count,"paired ray hit");
        if(stage==0||stage==7||stage==10||stage==12||stage==13||stage==16||
            stage==18||stage==20||stage==25)Check(found&&items.Contains(target),"ray target");
        if(stage==3||stage==6||stage==9||stage==11||stage==17)Check(!found,"ray miss");
        if(stage==5||stage==22)Check(found&&items.Contains(sensor),"sensor ray");
        Note(found); Note(hits.Count);
        if(found){
            var hit=hits[0];
            Check(hit.collider==items[0],"collider identity");
            Note(Identity(hit.collider)); Note(hit.point); Note(hit.normal); Note(hit.distance);
        }

        bool held=stage%4==1||stage%4==2;
        var scroll=new Vector2(stage%3-1,stage%5-2);
        Check(far.UpdateUIModel(ref pointer,held,in scroll),"UI path");
        Check(pointer.select==held&&pointer.scrollDelta==scroll,"buttons");
        Check((int)pointer.raycastLayerMask==(int)far.raycastMask,"mask");
        Check(pointer.pointerId==31&&pointer.interactionType==UIInteractionType.Ray,"pointer identity");
        Check(pointer.raycastPoints.Count==far.targetNumCurveSegments+1,"sample count");
        Note(pointer.position); Note(pointer.orientation);
        Note(pointer.raycastPoints.Count); Note((int)pointer.selectDelta);
        Note(pointer.scrollDelta.x); Note(pointer.scrollDelta.y);
        for(int i=0;i<pointer.raycastPoints.Count;i++){
            var point=pointer.raycastPoints[i];
            Check(Vector3.Distance(far.samplePoints[i],point)<.00001f,"same samples");
            Note(point);
        }
        Check(Vector3.Distance(pointer.raycastPoints[far.targetNumCurveSegments],far.lastSamplePoint)<.00001f,"end");
        pointer.OnFrameFinished();
        Check(pointer.scrollDelta==Vector2.zero&&!pointer.changedThisFrame,"consume");
        if(stage==0||stage==24){tracker.ResetVelocityTracking();first=stage;}
        times[stage]=Time.unscaledTime;
        hand.SetPositionAndRotation(new Vector3(0,stage/100f,0),Quaternion.Euler(0,stage*6,0));
        tracker.UpdateAttachPointVelocityData(hand);
        var velocity=tracker.GetAttachPointVelocity();
        var spin=tracker.GetAttachPointAngularVelocity();
        if(stage==0||stage==24)Check(velocity==Vector3.zero&&spin==Vector3.zero,"reset");
        if(stage==6||stage==27)Check(velocity.y>.25f&&spin.y>.4f,"moving attachment");
        // Compare metres and radians travelled per pose. A wrong speed
        // or a missing sample must fail on the original device clock too.
        float linear=SamplesPerSecond(0),angular=SamplesPerSecond(1);
        Vector3 stride=linear>0?velocity/linear:velocity;
        Vector3 turn=angular>0?spin/angular:spin;
        Check(Vector3.Distance(stride,stage==first?Vector3.zero:Vector3.up*.01f)<.00001f,"linear rate");
        Check(Vector3.Distance(turn,stage<=first+1?Vector3.zero:Vector3.up*(6*Mathf.Deg2Rad))<.0001f,"angular rate");
        Note(stride);
        Note(turn);
        End();
        complete=stage==28;
    }
}
