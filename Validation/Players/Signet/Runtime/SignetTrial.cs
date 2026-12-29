using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Gestures;
using PolySpecs;
using User=UnityEngine.XR.Hands.Gestures.XRHandRelativeOrientation.UserCondition;
using Target=UnityEngine.XR.Hands.Gestures.XRHandRelativeOrientation.TargetCondition;
using Match=UnityEngine.XR.Hands.Gestures.XRFingerShapeCondition.Target;
using MathXR=UnityEngine.XR.Hands.Gestures.XRFingerShapeMath;
using Finger=UnityEngine.XR.Hands.XRHandFingerID;
using Values=UnityEngine.XR.Hands.Gestures.XRFingerShapeTypes;
using Phase=UnityEngine.XR.Hands.XRHandSubsystem.UpdateType;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class SignetTrial : MonoBehaviour
{
    public XRHandShape shape;
    public XRHandPose pose;
    XRHandSubsystem system;
    XRHandShape duplicate;
    XRFingerShapeConfiguration config;
    readonly Pose[] poses=new Pose[26];
    const Finger finger=Finger.Index;

    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[2000];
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
        var list=new List<XRHandSubsystemDescriptor>();
        SubsystemManager.GetSubsystemDescriptors(list);
        foreach (var descriptor in list)
            if (descriptor.id=="PolySpecs-Hands") system=descriptor.Create();
        Check(system!=null,"SPECS hand source");
        if(system==null)return;
        if(!system.running)system.Start();
        Check(pose.handShape==shape&&pose.relativeOrientation.targetTransform==null,"shared assets");
        // XRHandRelativeOrientation keeps the target as live scene state.
        pose.relativeOrientation.targetTransform=transform;
        Check(pose.relativeOrientation.targetTransform==transform,"scene target");
        var condition=shape.fingerShapeConditions[0];
        Check(condition.fingerID==finger&&condition.targets.Length==1,"serialized condition");
        var target=condition.targets[0];
        Check(target.shapeType==XRFingerShapeType.Pinch&&target.upperTolerance==.2f&&target.lowerTolerance==.5f,"tolerance");
        Check(pose.relativeOrientation.userConditions[0].angleTolerance==25f&&
            pose.relativeOrientation.targetConditions[0].angleTolerance==20f,"serialized directions");
        Note(target.desired);Note(target.upperTolerance);Note(target.lowerTolerance);

        var state=new XRFingerShapeConfigurationState{
            minimumPinchDistance=.02f,maximumPinchDistance=.12f, minimumSpreadDegrees=2,maximumSpreadDegrees=40,
            minimumBaseCurlDegrees=5,maximumBaseCurlDegrees=80, minimumFullCurlDegrees1=45,maximumFullCurlDegrees1=170,
            minimumFullCurlDegrees2=60,maximumFullCurlDegrees2=170, minimumFullCurlDegrees3=80,maximumFullCurlDegrees3=170,
            minimumTipCurlDegrees1=25,maximumTipCurlDegrees1=160, minimumTipCurlDegrees2=50,maximumTipCurlDegrees2=155
        };
        var other=state;
        Check(other==state&&other.Equals(state)&&other.GetHashCode()==state.GetHashCode(),"configuration identity");
        other.minimumPinchDistance=.03f;
        Check(state!=other&&state.minimumPinchDistance==.02f,"configuration value copy");
        config=new XRFingerShapeConfiguration(state);
        config.maximumPinchDistance=.13f;
        Check(config.maximumPinchDistance==.13f&&state.maximumPinchDistance==.12f,"independent calibration");
        config.maximumPinchDistance=.12f;
        Note(config.minimumPinchDistance);Note(config.maximumPinchDistance);
        Note(config.minimumFullCurlDegrees1);Note(config.maximumBaseCurlDegrees);Note(config.maximumTipCurlDegrees2);
        duplicate=Instantiate(shape);
        var copy=duplicate.fingerShapeConditions[0];
        Check(copy!=condition&&copy.targets!=condition.targets,"copied target array");
        copy.targets[0].desired=-1f;
        copy.targets[0].lowerTolerance=-.2f;
        copy.targets[0].upperTolerance=.4f;
        Check(copy.targets[0].desired==0&&copy.targets[0].lowerTolerance==0&&target.desired==.8f,
            "clamped independent target");
        Note(copy.targets[0].desired);Note(copy.targets[0].upperTolerance);
        End();
    }

    void Feed(SpatialSource side,float distance,float yaw,float bend,bool missing)
    {
        float sign=side==SpatialSource.Left?-1:1;
        Quaternion turn=Quaternion.Euler(0,yaw,0);
        Vector3 home=new Vector3(sign*.19f,.17f,.52f);
        poses[0]=new Pose(home,turn);
        poses[1]=new Pose(home+turn*Vector3.forward*.048f,turn);
        for(int i=2;i<26;i++)
        {
            int digit=(i-1)/5,segment=(i-1)%5;
            float spread=sign*(digit-2)*.012f;
            float length=.06f+segment*.018f;
            Vector3 local=new Vector3(spread*(1+segment*.23f),-.0007f*segment*segment*segment-bend*.004f*segment*segment,length);
            poses[i]=new Pose(home+turn*local,turn*Quaternion.Euler(segment*bend*14,spread*200,0));
        }
        int index=XRHandJointID.IndexTip.ToIndex(),thumb=XRHandJointID.ThumbTip.ToIndex();
        poses[thumb].position=poses[index].position-turn*Vector3.right*(sign*distance);
        uint mask=SpecsHands.AllJoints;
        if(missing)mask&=~(1u<<index);
        SpecsHands.Submit(side,poses,mask,0);
    }
    void Sample(XRFingerShape value)
    {
        Note((int)value.types);
        bool has=value.TryGetFullCurl(out float full);
        Note(has);Note(full);
        has=value.TryGetBaseCurl(out float curl);
        Note(has);Note(curl);
        has=value.TryGetTipCurl(out float tip);
        Note(has);Note(tip);
        has=value.TryGetPinch(out float pinch);
        Note(has);Note(pinch);
        has=value.TryGetSpread(out float spread);
        Note(has);Note(spread);
    }
    void Measure(Handedness side,float distance,bool missing,bool aligned)
    {
        var hand=system.GetHand(side);
        var ev=new XRHandJointsUpdatedEventArgs{hand=hand};
        Check(hand.isTracked&&hand.handedness==side,"source");
        var first=hand.CalculateFingerShape(finger,Values.Pinch);
        bool measured=first.TryGetPinch(out float pinch);
        float expected=1-Mathf.Clamp01((distance-.02f)/.10f);
        Check(measured!=missing&&(missing||Mathf.Abs(pinch-expected)<.00001f),"configured pinch");
        Note(measured);Note(pinch);

        bool positive=shape.CheckConditions(ev),negative=duplicate.CheckConditions(ev);
        bool result=pose.CheckConditions(ev);
        bool direction=pose.relativeOrientation.CheckConditions(hand.rootPose,side);
        Check(positive==(!missing&&expected>=.3f)&&negative==(!missing&&expected<=.4f),"authored and cloned shape");
        Check(direction==aligned&&result==(aligned&&positive),"orientation and shape");
        Note(positive);Note(negative);Note(result);Note(direction);

        for (int digit=0;digit<5;digit++)
        {
            var id=(Finger)digit;
            var cached=hand.CalculateFingerShape(id,Values.All);
            var fresh=hand.CalculateFingerShapeUncached(id,Values.All);
            Check(cached.types==fresh.types,"computed shape flags");
            Sample(cached);Sample(fresh);
        }
        // An existing cached value stays stable in the same update. Only
        // the uncached path uses the changed calibration immediately.
        config.maximumPinchDistance=.22f;
        var changed=hand.CalculateFingerShapeUncached(finger,Values.Pinch);
        var retained=hand.CalculateFingerShape(finger,Values.Pinch,config);
        bool changedOk=changed.TryGetPinch(out float v);
        bool retainedOk=retained.TryGetPinch(out float keep);
        Check(changedOk==measured&&retainedOk==measured&&(!measured||
              Mathf.Abs(v-(1-Mathf.Clamp01((distance-.02f)/.20f)))<.00001f&&keep==pinch),"frame cache");
        Note(changedOk);Note(v);Note(keep);
        config.maximumPinchDistance=.12f;
    }

    void Update()
    {
        if(complete||system==null)return;
        if(stage<=6)
        {
            float left=stage==2?.108f:stage==4?.005f:.045f;
            float right=stage==2?.042f:stage==4?.14f:.112f;
            float yaw=stage==3?65:0;
            bool missing=stage==5;
            if(stage==1)MathXR.SetFingerShapeConfiguration(finger,config);
            transform.rotation=Quaternion.Euler(0,stage==6?90:0,0);
            Feed(SpatialSource.Left,left,yaw,stage*.12f,missing);
            Feed(SpatialSource.Right,right,0,.8f-stage*.1f,false);
            var flags=system.TryUpdateHands(stage==4?Phase.BeforeRender:Phase.Dynamic);
            Note((int)flags);
            Measure(Handedness.Left,left,missing,yaw==0&&stage!=6);
            Measure(Handedness.Right,right,false,stage!=6);
        }
        else
        {
            MathXR.ResetFingerShapeConfiguration(finger);
            var hand=system.leftHand;
            var cached=hand.CalculateFingerShape(finger,Values.Pinch);
            var fresh=hand.CalculateFingerShapeUncached(finger,Values.Pinch);
            Check(cached.TryGetPinch(out var a)&&fresh.TryGetPinch(out var b)&&a==b,"reset cache");
            Sample(cached);Sample(fresh);
            var created=ScriptableObject.CreateInstance<XRHandShape>();
            created.fingerShapeConditions=new List<XRFingerShapeCondition>{new XRFingerShapeCondition{
                fingerID=Finger.Middle,targets=new[]{new Match{shapeType=XRFingerShapeType.BaseCurl,desired=.5f,lowerTolerance=1,upperTolerance=1}}}};
            var live=ScriptableObject.CreateInstance<XRHandPose>();
            live.handShape=created;
            live.relativeOrientation=new XRHandRelativeOrientation{
                userConditions=new[]{new User{
                    handAxis=XRHandAxis.PalmDirection,
                    referenceDirection=XRHandUserRelativeDirection.OriginUp,
                    alignmentCondition=XRHandAlignmentCondition.OppositeTo,
                    angleTolerance=15f
                }},targetConditions=Array.Empty<Target>()
            };
            var ev=new XRHandJointsUpdatedEventArgs{hand=hand};
            bool valid=live.CheckConditions(ev);
            live.relativeOrientation.userConditions[0].alignmentCondition=XRHandAlignmentCondition.PerpendicularTo;
            bool changed=live.CheckConditions(ev);
            Check(valid&&!changed,"runtime direction change");
            bool rejected=false;
            try { MathXR.SetFingerShapeConfiguration(finger,null); }
            catch(ArgumentNullException) { rejected=true; }
            Check(rejected,"null calibration");
            Note(valid);Note(changed);Note(rejected);
            Destroy(live);Destroy(created);Destroy(duplicate);
            SpatialInput.Cancel(SpatialSource.Left);SpatialInput.Cancel(SpatialSource.Right);
            complete=true;
        }
        End();
    }
}
