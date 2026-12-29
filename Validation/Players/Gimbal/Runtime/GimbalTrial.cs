using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.XR;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Simulation;
using Usages=UnityEngine.InputSystem.CommonUsages;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class GimbalTrial : MonoBehaviour
{
    public SimulatedDeviceLifecycleManager manager;
    readonly List<XRHandSubsystem> subsystems=new List<XRHandSubsystem>();
    readonly List<XRHandSubsystemDescriptor> descriptors=new List<XRHandSubsystemDescriptor>();
    XRHandSubsystem hands,playback;
    XRSimulatedHMD head;
    XRSimulatedController left,right;
    const string playbackId="Hand-Capture-Playback";
    public int count, stage, checks;
    public int[] sections = new int[16];
    public float[] samples = new float[1000];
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
        Check(manager!=null&&SimulatedDeviceLifecycleManager.instance==manager,"lifecycle manager");
        Check(!manager.removeOtherHMDDevices&&manager.handTrackingCapability,"manager configuration");
        SubsystemManager.GetSubsystemDescriptors(descriptors);
        foreach(var item in descriptors)
            if(item.id=="PolySpecs-Hands")
            {
                hands=item.Create();
                Check(hands==((ISubsystemDescriptor)item).Create()&&hands.subsystemDescriptor==item,"descriptor ownership");
                hands.Start();
            }
        SubsystemManager.GetSubsystems(subsystems);
        foreach(var item in subsystems)
            if(item!=hands&&item.running&&item.subsystemDescriptor.id==playbackId)playback=item;
        Check(hands!=null&&playback!=null,"live and playback providers");
        if(hands!=null&&playback!=null)
            Check(hands.running&&((ISubsystem)playback).running,"independent services");
        head=InputSystem.GetDevice<XRSimulatedHMD>();
        left=InputSystem.GetDevice<XRSimulatedController>(Usages.LeftHand);
        right=InputSystem.GetDevice<XRSimulatedController>(Usages.RightHand);
        Check(head!=null&&left!=null&&right!=null&&left!=right,"head and two controllers");
        if(!string.IsNullOrEmpty(failure))return;
        Check(head is XRHMD&&right is XRController,"base types");
        Check(head.devicePosition==head["devicePosition"]&&left.primary2DAxis==left["primary2DAxis"],"inherited controls");
        Check(right.triggerButton==right["triggerPressed"],"controller aliases");
        Check(left.devicePosition.device==left&&right.deviceRotation.device==right,"control owners");
    }

    static XRSimulatedControllerState Pad(int step,int side)
    {
        var packet=new XRSimulatedControllerState();
        packet.Reset();
        packet.primary2DAxis=new Vector2(-.5f,.75f);
        packet.secondary2DAxis=new Vector2(.375f,-.625f);
        packet.grip=(step%3)*.375f;
        packet.trigger=(step%5)*.25f;
        packet.batteryLevel=.625f;
        packet.trackingState=step%4;
        packet.isTracked=step%4!=0;
        packet.devicePosition=new Vector3(.21f*side,.02f*step,.43f);
        packet.deviceRotation=Quaternion.Euler(10*step,15*side,0);
        packet=packet.WithButton(ControllerButton.TriggerButton,(step&1)!=0);
        packet=packet.WithButton(ControllerButton.Secondary2DAxisClick,(step&2)!=0);
        packet=packet.WithButton(ControllerButton.UserPresence,side>0);
        return packet;
    }

    static XRSimulatedHMDState Head(int step)
    {
        var packet=new XRSimulatedHMDState();
        packet.Reset();
        packet.isTracked=step%3!=0;
        packet.trackingState=packet.isTracked?3:0;
        packet.devicePosition=new Vector3(-.03f*step,.75f,.5f);
        packet.deviceRotation=Quaternion.Euler(2*step,0,20);
        packet.centerEyePosition=packet.devicePosition+Vector3.forward*.02f;
        packet.centerEyeRotation=packet.deviceRotation;
        packet.leftEyePosition=packet.centerEyePosition+Vector3.left*.032f;
        packet.rightEyePosition=packet.centerEyePosition+Vector3.right*.032f;
        packet.leftEyeRotation=Quaternion.Euler(-5,3*step,7);
        packet.rightEyeRotation=Quaternion.Euler(7,-2*step,-5);
        return packet;
    }
    void Record(TrackedDevice device,Vector3 position,Quaternion rotation,int flags,bool tracked)
    {
        var p=device.devicePosition.ReadValue();
        var q=device.deviceRotation.ReadValue();
        var t=device.trackingState.ReadValue();
        bool valid=device.isTracked.isPressed;
        Note(p); Note(q); Note(t); Note(valid);
        Check(p==position&&Mathf.Abs(Quaternion.Dot(q,rotation))>.99999f,"pose");
        Check(device.devicePosition.y.ReadValue()==position.y,"child component");
        Check(t==flags&&valid==tracked,"tracking flags");
    }

    void RecordPad(XRSimulatedController device,XRSimulatedControllerState expected)
    {
        Record(device,expected.devicePosition,expected.deviceRotation,expected.trackingState,expected.isTracked);
        var a=device.primary2DAxis.ReadValue();
        var b=device.secondary2DAxis.ReadValue();
        Note(a.x); Note(a.y); Note(b.x); Note(b.y);
        Note(device.grip.ReadValue()); Note(device.trigger.ReadValue()); Note(device.batteryLevel.ReadValue());
        Note(device.triggerButton.isPressed); Note(device.secondary2DAxisClick.isPressed); Note(device.userPresence.isPressed);
        Check(a==expected.primary2DAxis&&b==expected.secondary2DAxis,"axes");
        Check(device.grip.ReadValue()==expected.grip&&device.trigger.ReadValue()==expected.trigger&&
              device.batteryLevel.ReadValue()==expected.batteryLevel,"analogue state");
        Check(device.triggerButton.isPressed==expected.HasButton(ControllerButton.TriggerButton)&&
              device.secondary2DAxisClick.isPressed==expected.HasButton(ControllerButton.Secondary2DAxisClick)&&
              device.userPresence.isPressed==expected.HasButton(ControllerButton.UserPresence),"button bits");
    }

    void RecordHead(XRSimulatedHMDState expected)
    {
        Record(head,expected.devicePosition,expected.deviceRotation,expected.trackingState,expected.isTracked);
        Note(head.leftEyePosition.ReadValue()); Note(head.leftEyeRotation.ReadValue());
        Note(head.centerEyePosition.ReadValue()); Note(head.centerEyeRotation.ReadValue());
        Note(head.rightEyePosition.ReadValue()); Note(head.rightEyeRotation.ReadValue());
        Check(head.leftEyePosition.ReadValue()==expected.leftEyePosition&&
              head.rightEyePosition.ReadValue()==expected.rightEyePosition,"eye separation");
        Check(head.centerEyePosition.ReadValue()==expected.centerEyePosition,"eye center");
    }

    void Update()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(stage>=1&&stage<=12)
        {
            RecordHead(Head(stage));
            RecordPad(left,Pad(stage,-1));
            RecordPad(right,Pad(stage+1,1));
        }
        if(stage<12)
        {
            InputSystem.QueueStateEvent(head,Head(stage+1));
            InputSystem.QueueStateEvent(left,Pad(stage+1,-1));
            InputSystem.QueueStateEvent(right,Pad(stage+2,1));
        }
        else if(stage==13)
        {
            manager.enabled=false;
            Check(!playback.running&&hands.running,"disable simulated input");
            Check(!head.added&&!left.added&&!right.added,"removed simulated devices");
        }
        else if(stage==14)
        {
            manager.enabled=true;
            Check(playback.running&&hands.running,"restart playback");
            Check(head.added&&right.added&&left.added,"re-add devices");
            Check(InputSystem.GetDevice<XRSimulatedController>(Usages.RightHand)==right,"usage retained");
            hands.Stop();
            Check(!hands.running&&playback.running,"stop live input");
        }
        else if(stage==15)
        {
            hands.Start();
            manager.enabled=false;
            Check(hands.running&&!playback.running,"independent shutdown");
        }
        Note(head.added); Note(left.added); Note(right.added);
        Note(hands.running); Note(playback.running);
        End();
        complete=stage==sections.Length;
    }
}
