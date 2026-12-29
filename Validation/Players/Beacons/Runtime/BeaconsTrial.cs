using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.Events;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.XR;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit.Inputs;
using PolySpecs;
using Mode=UnityEngine.XR.Interaction.Toolkit.Inputs.XRInputModalityManager.InputMode;
using Usages=UnityEngine.InputSystem.CommonUsages;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class BeaconsTrial : MonoBehaviour
{
    public XRInputModalityManager manager;
    XRHandSubsystem system;
    XRController left, right;
    int handIn, handOut, padIn, padOut, observations, trace;
    int bindings;
    readonly Pose[] poses = new Pose[26];
    public int count, stage, checks;
    public int[] sections = new int[16];
    public float[] samples = new float[300];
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

    void Mark(int code) => trace=(trace*11+code)%65521;
    void EnterHand() { handIn++; Mark(1); }
    void ExitHand() { handOut++; Mark(2); }
    void EnterController() { padIn++; Mark(3); }
    void ExitController() { padOut++; Mark(4); }
    void Observe(Mode current) { observations++; Mark(5+(int)current); }

    void Start()
    {
        var list=new List<XRHandSubsystemDescriptor>();
        SubsystemManager.GetSubsystemDescriptors(list);
        foreach (var descriptor in list)
            if (descriptor.id=="PolySpecs-Hands") system=descriptor.Create();
        Check(system!=null,"SPECS hand source");
        if(system==null)return;
        if(!system.running)system.Start();
        Check(manager!=null&&!manager.enabled,"authored manager");
        manager.trackedHandModeStarted.AddListener(EnterHand);
        manager.trackedHandModeEnded.AddListener(ExitHand);
        manager.motionControllerModeStarted.AddListener(EnterController);
        manager.motionControllerModeEnded.AddListener(ExitController);
        var mode=XRInputModalityManager.currentInputMode;
        bindings=mode.BindingCount;
        mode.SubscribeAndUpdate(Observe);
        Check(observations==1&&mode.BindingCount==bindings+1,"initial subscription");
        manager.enabled=true;
    }

    void Track(SpatialSource side)
    {
        for(int i=0;i<poses.Length;i++)
            poses[i]=new Pose(new Vector3(side==SpatialSource.Left?-.2f:.2f,.8f,.55f+i*.006f),Quaternion.identity);
        SpecsHands.Submit(side,poses);
        SpatialInput.Submit(side,SpatialMode.Ray,new Vector2(.5f,.5f),new Ray(poses[0].position,Vector3.forward),
            poses[0].position+Vector3.forward,Quaternion.identity,null,false,0);
    }

    static void Push(XRController device,bool tracked,int state)
    {
        using (var buffer=StateEvent.From(device,out var e))
        {
            device.trackingState.WriteValueIntoEvent(state,e);
            device.isTracked.WriteValueIntoEvent(tracked?1f:0f,e);
            device.devicePosition.WriteValueIntoEvent(new Vector3(.1f*state,.2f,.3f),e);
            InputSystem.QueueEvent(e);
        }
        InputSystem.Update();
    }

    void Read(int l,int r)
    {
        var mode=XRInputModalityManager.currentInputMode;
        Note((int)mode.Value);Note(mode.BindingCount-bindings);
        Note(manager.enabled);
        Note(manager.leftHand.activeSelf);Note(manager.rightHand.activeSelf);
        Note(manager.leftController.activeSelf);Note(manager.rightController.activeSelf);
        Note(system.leftHand.isTracked);Note(system.rightHand.isTracked);
        Note(handIn);Note(handOut);Note(padIn);Note(padOut);
        Note(observations);Note(trace);
        Note(left!=null&&left.added);Note(right!=null&&right.added);
        Check(manager.leftHand.activeSelf==(l==1),"left hand root");
        Check(manager.rightHand.activeSelf==(r==1),"right hand root");
        Check(manager.leftController.activeSelf==(l==2),"left controller root");
        Check(manager.rightController.activeSelf==(r==2),"right controller root");
        Check(handIn-handOut==((l==1||r==1)?1:0),"first hand in, last hand out");
        Check(padIn-padOut==((l==2||r==2)?1:0),"first controller in, last controller out");
        End();
    }

    void Update()
    {
        if(complete||system==null||!string.IsNullOrEmpty(failure))return;
        switch (stage)
        {
            case 0:
                Read(0,0);
                return;
            case 1:
                Track(SpatialSource.Left);
                system.TryUpdateHands(XRHandSubsystem.UpdateType.Dynamic);
                Read(1,0);
                return;
            case 2:
                Track(SpatialSource.Right);
                system.TryUpdateHands(XRHandSubsystem.UpdateType.Dynamic);
                Check(handIn==1&&handOut==0,"single entry for both hands");
                Read(1,1);
                return;
            case 3:
                left=InputSystem.AddDevice<XRController>();
                InputSystem.SetDeviceUsage(left,Usages.LeftHand);
                Check(left.added&&XRController.leftHand==left,"left usage");
                Read(0,1);
                return;
            case 4:
                // A position and orientation are sufficient even on runtimes
                // which do not set isTracked.
                Push(left,false,3);
                Check(left.trackingState.value==3&&!left.isTracked.isPressed,"pose without flag");
                Read(2,1);
                return;
            case 5:
                right=InputSystem.AddDevice<XRController>();
                InputSystem.SetDeviceUsage(right,Usages.RightHand);
                Check(right.added&&XRController.rightHand==right,"right usage");
                Read(2,0);
                return;
            case 6:
                Push(right,true,1);
                Check(right.trackingState.value==1&&right.isTracked.isPressed,"tracked controller");
                Read(2,2);
                return;
            case 7:
                InputSystem.RemoveDevice(left);
                Check(!left.added,"removed while tracked");
                Read(1,2);
                return;
            case 8:
                SpatialInput.Cancel(SpatialSource.Right);
                system.TryUpdateHands(XRHandSubsystem.UpdateType.Dynamic);
                InputSystem.RemoveDevice(right);
                Check(!right.added,"removed without hand");
                Read(1,0);
                return;
            case 9:
                manager.enabled=false;
                Track(SpatialSource.Right);
                system.TryUpdateHands(XRHandSubsystem.UpdateType.Dynamic);
                Read(1,0);
                return;
            case 10:
                manager.enabled=true;
                Read(1,1);
                return;
            case 11:
                left=InputSystem.AddDevice<XRController>();
                InputSystem.SetDeviceUsage(left,Usages.LeftHand);
                Push(left,true,3);
                Read(2,1);
                return;
            case 12:
                InputSystem.DisableDevice(left);
                Check(!left.enabled,"suspended device");
                Read(1,1);
                return;
            case 13:
                InputSystem.EnableDevice(left);
                Push(left,true,3);
                Check(left.enabled,"resumed device");
                Read(2,1);
                return;
            case 14:
                InputSystem.RemoveDevice(left);
                Read(1,1);
                return;
            case 15:
                XRInputModalityManager.currentInputMode.Unsubscribe(Observe);
                manager.trackedHandModeStarted.RemoveListener(EnterHand);
                manager.motionControllerModeStarted.RemoveListener(EnterController);
                int seen=observations;
                SpatialInput.Cancel(SpatialSource.Left);
                SpatialInput.Cancel(SpatialSource.Right);
                system.TryUpdateHands(XRHandSubsystem.UpdateType.Dynamic);
                manager.enabled=false;
                manager.enabled=true;
                Check(observations==seen&&XRInputModalityManager.currentInputMode.BindingCount==bindings,"unbind");
                Read(0,0);
                complete=true;
                return;
        }
    }
}
