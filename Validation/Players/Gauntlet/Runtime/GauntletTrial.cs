using System;
using UnityEngine;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Hands.Processing;
using UnityEngine.XR.Hands.ProviderImplementation;
using PolySpecs;
using Phase=UnityEngine.XR.Hands.XRHandSubsystem.UpdateType;
using Flags=UnityEngine.XR.Hands.XRHandSubsystem.UpdateSuccessFlags;

using UnityEngine.XR.Hands.Meshing;
using UnityEngine.XR.Hands.Meshing.ProviderImplementation;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class GauntletTrial : MonoBehaviour
{
    XRHandSubsystem system;
    XRCommonHandGestures cues;
    XRHand earlier;
    XRHandJoint oldWrist;
    Pose oldPose;
    Edit first, last;
    int order, acquire, lost, pinch, invalidate, activate, aim, poke, grip, grasp;
    bool sampling;
    readonly Pose[] poses = new Pose[26];
    readonly Vector3 offset = new Vector3(.012f,.02f,-.015f);

    sealed class Edit : IXRHandProcessor
    {
        public GauntletTrial owner;
        public int position;
        public int callbackOrder => position;

        public void ProcessJoints(XRHandSubsystem subsystem, Flags flags, Phase phase)
        {
            if (!owner.sampling) return;
            owner.order=owner.order*10+position;
            var hand=subsystem.leftHand;
            if (!hand.isTracked) return;
            if (position==2)
            {
                var old=hand.rootPose;
                var root=new Pose(old.position+owner.offset, Quaternion.Euler(0,15,0)*old.rotation);
                hand.SetRootPose(root);
                owner.Check(subsystem.leftHand.rootPose==old,"root writes need SetCorrespondingHand");
                subsystem.SetCorrespondingHand(hand);
                return;
            }
            var raw=hand.GetRawJointArray();
            int index=XRHandJointID.IndexTip.ToIndex();
            var joint=raw[index];
            if (!joint.TryGetPose(out var pose)) return;
            pose.position+=Vector3.up*.005f;
            joint.SetPose(pose);
            joint.SetLinearVelocity(new Vector3(.2f,.3f,-.1f));
            joint.SetAngularVelocity(new Vector3(-.25f,0,.25f));
            raw[index]=joint;
        }
    }

    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[5400];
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
        var descriptors=new List<XRHandSubsystemDescriptor>();
        SubsystemManager.GetSubsystemDescriptors(descriptors);
        foreach (var item in descriptors)
            if (item.id=="PolySpecs-Hands") system=item.Create();
        Check(system!=null,"SPECS hand descriptor");
        if(system==null)return;
        if(!system.running)system.Start();
        var systems=new List<XRHandSubsystem>();
        SubsystemManager.GetSubsystems(systems);
        var descriptor=system.subsystemDescriptor;
        Check(systems.Contains(system)&&system.running&&descriptor.Create()==system,"active subsystem");
        Check(descriptor.supportsGraspValue&&descriptor.supportsPinchPose&&descriptor.supportsPinchValue&&
            descriptor.supportsGripPose&&descriptor.supportsPokePose&&descriptor.supportsAimPose&&
            descriptor.supportsAimActivateValue,"common capabilities");
        var layout=system.jointsInLayout;
        Check(layout.Length==26,"layout");
        foreach(bool available in layout) Check(available,"supported joint");
        Check(!system.TryGetHand(Handedness.Invalid,out var invalid)&&invalid.handedness==Handedness.Invalid,"invalid side");
        Check(!system.TryGetHand(Handedness.Left,XRHandExtrapolation.Unextrapolated,out _),"raw capture capability");
        bool unavailable=false;
        try { system.GetHand(Handedness.Right,XRHandExtrapolation.Unextrapolated); }
        catch(InvalidOperationException) { unavailable=true; }
        Check(unavailable,"unavailable capture exception");
        cues=system.leftHandCommonGestures;
        Check(system.TryGetCommonGestures(Handedness.Left,out var value)&&value==cues&&
            value.handedness==Handedness.Left&&system.rightHandCommonGestures!=value,"gesture sources");
        first=new Edit{owner=this,position=2};
        last=new Edit{owner=this,position=3};
        system.RegisterProcessor(last);
        system.RegisterProcessor(first);
        system.trackingAcquired+=Acquired;
        system.trackingLost+=Lost;
        system.preprocessJoints+=Before;
        system.updatedHands+=After;
        cues.pinchValueUpdated+=p=>{if(sampling){if(p.TryGetPinchValue(out _))pinch++;else invalidate++;}};
        cues.aimActivatedStateUpdated+=p=>{if(sampling&&p.TryGetAimActivatedState(out var held)&&held)activate++;};
        cues.aimPoseUpdated+=p=>{if(sampling&&p.commonGestures==cues&&p.GetAimPoseIsTracked())aim++;};
        cues.pokePoseUpdated+=p=>{if(sampling&&p.TryGetPokePose(out _))poke++;};
        cues.gripPoseUpdated+=p=>{if(sampling&&p.TryGetGripPose(out _))grip++;};
        cues.graspValueUpdated+=p=>{if(sampling&&p.TryGetGraspValue(out _))grasp++;};
        Note(layout.Length);
        Note(system.running);
        Note(unavailable);
        End();
    }

    void Acquired(XRHand h){if(sampling){Check(h.isTracked,"acquire state");acquire++;}}
    void Lost(XRHand h){if(sampling){Check(!h.isTracked,"loss state");lost++;}}
    void Before(XRHandSubsystem s, Flags flags, Phase phase){if(sampling)order=order*10+1;}
    void After(XRHandSubsystem s, Flags flags, Phase phase){if(sampling)order=order*10+4;}

    // Submit complete source frames without substituting a prerecorded
    // device result for any of the XR Hands calls being measured.
    void Feed(SpatialSource side, float drift, bool held, float strength, bool gap)
    {
        float sign=side==SpatialSource.Left?-1:1;
        var wrist=new Vector3(.21f*sign+drift,1.08f,.52f);
        var rotation=Quaternion.Euler(-14,sign*7,4);
        for(int i=0;i<poses.Length;i++)
        {
            int finger=Math.Max(0,(i-1)/5);
            int k=(i-1)%5;
            var p=i==0?Vector3.zero:i==1?new Vector3(0,0,.044f):
                new Vector3((finger-2)*.018f*sign,(held?-.004f:-.001f)*k*k,.054f+.021f*k);
            poses[i]=new Pose(wrist+rotation*p,rotation);
        }
        // A bad orientation and an absent joint are separate failure cases.
        if (gap) poses[25]=new Pose(wrist,default);
        uint mask=SpecsHands.AllJoints;
        if(gap)mask&=~(1u<<10);
        SpecsHands.Submit(side,poses,mask,(1u<<1)|(1u<<10));
        poses[0].position=Vector3.one*90;
        SpatialInput.Submit(side,SpatialMode.Ray,new Vector2(.48f,.65f),
            new Ray(wrist,Vector3.forward),wrist+Vector3.forward,rotation,gameObject,held,strength);
        Check(SpecsHands.TryGetPose(side,HandJoint.Wrist,out var raw)&&raw.position==wrist,"input copies the wrist");
        Check(SpecsHands.IsEstimated(side,HandJoint.Palm)&&SpecsHands.IsEstimated(side,HandJoint.IndexTip)==!gap,"estimates track valid joints");
        var pointer=SpatialInput.Get(side);
        Check(pointer.Tracked&&pointer.Held==held&&pointer.Target==gameObject,"pointer alongside joint stream");
    }

    void Record(Handedness side,bool tracked,bool gap)
    {
        var hand=system.GetHand(side);
        Check(system.TryGetHand(side,out var same)&&hand==same&&same.GetHashCode()==hand.GetHashCode(),"hand equality");
        Check(hand.isTracked==tracked&&hand.handedness==side,"side and tracking");
        Check(!hand.TryGetTimestamp(out long time)&&time==0,"no raw capture time");
        Note(hand.isTracked);
        Note(hand.rootPose.position);
        Note(hand.rootPose.rotation);
        var raw=hand.GetRawJointArray();
        int present=0;
        for(int i=0;i<raw.Length;i++)
        {
            var id=XRHandJointIDUtility.FromIndex(i);
            var j=hand.GetJoint(id);
            Check(j.id==id&&j.handedness==side&&j==raw[i],"joint index and value");
            bool ok=j.TryGetPose(out var p);
            if(ok)present++;
            Check(ok==(tracked&&(!gap||i!=10&&i!=25)),"joint validity");
            // Velocities estimated by the input hardware are time-dependent.
            // Compare only channels explicitly written by a processor.
            Note(ok);
            Note(p.position);Note(p.rotation);
        }
        Note(present);
        var index=hand.GetJoint(XRHandJointID.IndexTip);
        Check(!index.TryGetRadius(out float radius)&&radius==0,"provider radius");
        if(side==Handedness.Left&&tracked&&!gap)
        {
            Check(index.TryGetLinearVelocity(out var v)&&index.TryGetAngularVelocity(out _),"processor velocity");
            index.TryGetAngularVelocity(out var omega);
            Note(v);Note(omega);
            Check(v==new Vector3(.2f,.3f,-.1f)&&omega==new Vector3(-.25f,0,.25f),"processor storage");
        }
    }

    void State(bool left,bool right,bool gap,Phase phase)
    {
        sampling=true;
        order=0;
        var flags=system.TryUpdateHands(phase);
        sampling=false;
        Check((int)flags==((left?3:0)|(right?12:0))&&flags==system.updateSuccessFlags,"success flags");
        Check(order==1234,"preprocess and processor order");
        Note((int)flags);Note(order);Note(acquire);Note(lost);
        Record(Handedness.Left,left,gap);
        Record(Handedness.Right,right,false);
        Note((int)cues.flags);
        Note(cues.TryGetAimPose(out var aimPose));Note(aimPose.position);Note(aimPose.rotation);
        Note(cues.TryGetPinchPose(out var pinchPose));Note(pinchPose.position);
        Note(cues.TryGetPinchValue(out float pressure));Note(pressure);
        Note(cues.TryGetPinchTouchedState(out bool touched));Note(touched);
        Note(cues.TryGetGripPose(out var gripPose));Note(gripPose.position);
        Note(cues.TryGetPokePose(out var pokePose));Note(pokePose.position);
        Note(cues.TryGetGraspValue(out float g));Note(g);
        Note(cues.TryGetGraspFirmState(out bool firm));Note(firm);
        Note(pinch);Note(invalidate);Note(activate);Note(aim);Note(poke);Note(grip);Note(grasp);
        Check(!system.TryGetAimState(Handedness.Left,out var aimState)&&!aimState.TryGetAimPose(out _),"native aim-state capability");
    }
    sealed class Settings : IXRHandConfigurationHandler<float>, IXRHandExtendedDataReadHandler<int>
    {
        public float scale;
        public bool TryGetConfiguration(out float v) { v=scale; return true; }
        public bool TryUpdateConfiguration(float v) { scale=v; return true; }
        bool IXRHandExtendedDataReadHandler<int>.TryGetData(Handedness side,out int value)
        { value=side==Handedness.Left?37:11; return true; }
    }

    void Handlers()
    {
        var source=new Settings{scale=1.5f};
        Check(!system.TryGetConfiguration<float>(out var prior)&&prior==0,"empty settings");
        system.RegisterConfigurationHandler(source);
        system.RegisterHandExtendedDataHandler(source);
        Check(system.TryGetConfiguration<float>(out var scale)&&scale==1.5f,"read settings");
        Check(!system.TryGetConfiguration<double>(out var other)&&other==0,"unrelated settings");
        Check(system.TryUpdateConfiguration(3.25f)&&source.scale==3.25f,"write settings");
        Check(system.TryGetExtendedData<int>(Handedness.Left,out var left)&&left==37,"left extended");
        Check(system.TryGetExtendedData<int>(Handedness.Right,out var right)&&right==11,"right extended");
        system.UnregisterHandExtendedDataHandler<int>();
        Check(!system.TryGetExtendedData<int>(Handedness.Right,out int reset)&&reset==0,"removed reader");
        system.UnregisterConfigurationHandler<float>();
        Check(!system.TryUpdateConfiguration(1f),"removed settings");
        Note(prior);Note(scale);Note(source.scale);Note(left);Note(right);Note(reset);
        system.RegisterConfigurationHandler(source);
    }

    void Mesh()
    {
        var query=new XRHandMeshDataQueryParams{allocator=Allocator.Temp};
        bool valid=system.TryGetMeshData(out var result,ref query);
        Note(valid);
        Check(!valid,"native hand mesh capability");
        try
        {
            var data=result.leftHand;
            Check(data.handedness==Handedness.Left&&result.rightHand.handedness==Handedness.Right,"mesh result sides");
            Check(!data.TryGetRootPose(out _)&&!result.rightHand.TryGetJointRadius(out _,XRHandJointID.Wrist),"mesh validity");
            var indices=new NativeArray<int>(3,Allocator.Temp);
            indices[1]=7;
            data.SetIndices(indices);
            result.FlushChanges(data);
            Check(result.leftHand.indices[1]==7,"mesh ownership");
            Note((int)data.handedness);Note((int)result.rightHand.handedness);Note(result.leftHand.indices[1]);
        }
        finally { result.Dispose(); }
    }
    void Reallocate()
    {
        var entry=system.subsystemDescriptor;
        var all=new List<ISubsystemDescriptor>();
        SubsystemManager.GetAllSubsystemDescriptors(all);
        Check(all.Contains(entry),"descriptor inventory");
        var list=new List<ISubsystem>();
        SubsystemManager.GetSubsystems(list);
        Check(list.Contains(system),"untyped subsystem inventory");
        var own=new List<XRHandSubsystem>();
        var generic=(ISubsystemDescriptor)entry;
        Check(generic.Create()==system,"interface creation");
        ISubsystem original=system;
        original.Stop();
        Check(!original.running,"interface stop");
        original.Start();
        Check(original.running,"interface start");
        original.Destroy();
        SubsystemManager.GetSubsystems(list);
        Check(!list.Contains(original),"old interface retired");
        SubsystemManager.GetSubsystems(own);
        Check(!own.Contains(system),"subsystem removed");
        SubsystemManager.GetSubsystemDescriptors(all);
        Check(all.Contains(entry),"descriptor survives");
        var next=generic.Create() as XRHandSubsystem;
        Check(next!=null&&next!=system&&entry.Create()==next,"new subsystem");
        if(next==null)return;
        Note(next.running);
        Check(!next.running,"fresh subsystem stopped");
        SubsystemManager.GetSubsystems(own);
        Check(own.Contains(next),"new subsystem discoverable");
        next.Start();
        Check(next.running&&next.jointsInLayout.Length==26,"fresh subsystem started");
        Check(!next.TryGetConfiguration<float>(out var previous)&&previous==0,"empty handlers after recreation");
        Check(!next.TryGetExtendedData<long>(Handedness.Right,out var unhandled)&&unhandled==0,"optional service");
        Note(next.running);Note(next.jointsInLayout.Length);Note(previous);
        system=next;
    }

    void Ownership()
    {
        var hand=XRHandProviderUtility.CreateHand(Handedness.Right,Allocator.Persistent);
        var raw=hand.GetRawJointArray();
        var joint=XRHandProviderUtility.CreateJoint(Handedness.Right,XRHandJointTrackingState.Pose|
            XRHandJointTrackingState.Radius,XRHandJointID.Wrist,Pose.identity,.011f);
        raw[0]=joint;
        var pose=new Pose(new Vector3(1,2,-1),Quaternion.Euler(30,40,50));
        hand.SetRootPose(pose);
        Check(raw[0].TryGetRadius(out var radius)&&radius==.011f,"authored joint radius");
        Check(raw[0].TryGetPose(out var current)&&current==pose,"hand-relative update");
        bool foreign=false,borrowed=false;
        try { system.SetCorrespondingHand(hand); } catch(InvalidOperationException) { foreign=true; }
        try { system.leftHand.Dispose(); } catch(InvalidOperationException) { borrowed=true; }
        Check(foreign&&borrowed,"hand ownership checks");
        Note(current.position);Note(current.rotation);Note(radius);Note(foreign);Note(borrowed);
        XRHandProviderUtility.DisposeHand(hand);
    }

    void Update()
    {
        if(complete||system==null)return;
        // Submit and update in the same frame so the device cannot replace
        // a test sample while the program is measuring it.
        bool left=stage!=6&&stage!=7, right=stage>=2&&stage<=7, gap=stage==4;
        if(stage<=8)
        {
            if(left)Feed(SpatialSource.Left,stage==1?0:.04f,stage>=2,stage>=2?.86f:.1f,gap);
            else SpatialInput.Cancel(SpatialSource.Left);
            if(right)Feed(SpatialSource.Right,.02f,false,.15f,false);
            else SpatialInput.Cancel(SpatialSource.Right);
            State(left,right,gap,stage==5?Phase.BeforeRender:Phase.Dynamic);
            if(stage==1)
            {
                earlier=system.leftHand;
                oldWrist=earlier.GetJoint(XRHandJointID.Wrist);
                Check(oldWrist.TryGetPose(out oldPose),"initial wrist");
            }
            if(stage==2)
            {
                var now=system.leftHand;
                Check(earlier.isTracked&&earlier!=now&&earlier.rootPose!=now.rootPose,"root value snapshot");
                Check(earlier.GetJoint(XRHandJointID.Wrist)==now.GetJoint(XRHandJointID.Wrist)&&
                      earlier.GetJoint(XRHandJointID.Wrist)!=oldWrist,"shared array and copied joint");
                Check(oldWrist.TryGetPose(out var old)&&old==oldPose&&
                    Vector3.Distance(old.position,earlier.rootPose.position)<.000001f&&
                    Quaternion.Dot(old.rotation,earlier.rootPose.rotation)>.999999f,"saved pose");
                Note(old.position);Note(old.rotation);
            }
            if(stage==6)Check(earlier.isTracked&&!earlier.GetJoint(XRHandJointID.Wrist).TryGetPose(out _),"loss after snapshot");
        }
        else if(stage==9) Ownership();
        else if(stage==10) Handlers();
        else if(stage==11) Mesh();
        else if(stage==12)
        {
            system.UnregisterProcessor(last);
            system.UnregisterProcessor(first);
            SpatialInput.Cancel(SpatialSource.Left);
            SpatialInput.Cancel(SpatialSource.Right);
            sampling=true;order=0;
            Note((int)system.TryUpdateHands(Phase.Dynamic));
            sampling=false;
            Check(order==14,"unregistered processors");
            system.trackingAcquired-=Acquired;
            system.trackingLost-=Lost;
            system.preprocessJoints-=Before;
            system.updatedHands-=After;
            system.Stop();
            Check(!system.running&&system.TryUpdateHands(Phase.Dynamic)==Flags.None,"stopped updates");
            system.Start();
            Check(system.running,"restart");
            Note(order);Note(system.running);
        }
        else
        {
            Reallocate();
            complete=true;
        }
        End();
    }
}
