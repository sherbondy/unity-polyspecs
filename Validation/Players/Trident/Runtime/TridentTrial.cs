using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.Hands;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Simulation;
using Usages = UnityEngine.InputSystem.CommonUsages;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TridentTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[16];
    public float[] samples = new float[5800];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public XRInteractionSimulator rig;
    public SimulatedDeviceLifecycleManager manager;
    public SimulatedHandPlaybackManager hands;
    Keyboard pad;
    bool wasHand;
    XRHandSubsystem playback;
    int tick;
    bool sawLeft,sawRight,sawHand,sawControl,sawPress,sawHead,hadPose,returned;
    int gestures, deviceChanges;

    void Start()
    {
        pad=InputSystem.AddDevice<Keyboard>();
        var providers=new List<XRHandSubsystem>();
        SubsystemManager.GetSubsystems(providers);
        foreach(var provider in providers)
            if(provider.running&&provider.subsystemDescriptor.id=="Hand-Capture-Playback")playback=provider;
        Check(playback!=null,"Playback provider");
        Check(XRInteractionSimulator.instance==rig&&SimulatedDeviceLifecycleManager.instance==manager,"Simulator ownership");
        Check(rig.deviceLifecycleManager==manager&&rig.handPlaybackManager==hands,"Prefab connections");
        Check(rig.GetComponentInChildren<Canvas>(true)!=null,"Sample UI");
    }

    static KeyboardState Keys(int frame)
    {
        switch(frame)
        {
            case 4: case 20: case 48: case 50: return new KeyboardState(Key.RightBracket);
            case 8: case 9: return new KeyboardState(Key.G,Key.T);
            case 12: case 13: return new KeyboardState(Key.J,Key.I);
            case 16: return new KeyboardState(Key.Backquote);
            case 24: case 25: case 26: case 27: case 28: case 29: return new KeyboardState(Key.M);
            case 32: case 33: case 34: return new KeyboardState(Key.N);
            case 36: case 37: case 38: return new KeyboardState(Key.K);
            case 40: return new KeyboardState(Key.LeftBracket);
            case 44: return new KeyboardState(Key.LeftBracket,Key.RightBracket);
            case 52: case 60: return new KeyboardState(Key.H);
            case 56: case 57: return new KeyboardState(Key.W,Key.UpArrow);
            default:return new KeyboardState();
        }
    }

    void RecordDevice(XRSimulatedController controller)
    {
        bool attached=controller!=null&&controller.added;
        Note(attached);
        Note(attached&&controller.triggerButton.isPressed);
        Note(attached&&controller.gripButton.isPressed);
        Note(attached?controller.trigger.ReadValue():0f);
        Note(attached?controller.grip.ReadValue():0f);
        Note(attached?controller.primary2DAxis.ReadValue():Vector2.zero);
        Note(attached?controller.devicePosition.ReadValue():Vector3.zero);
        Note(attached?controller.deviceRotation.ReadValue():Quaternion.identity);
        if(attached&&controller.triggerButton.isPressed&&controller.gripButton.isPressed)sawPress=true;
    }

    void RecordJoint(XRHand hand,XRHandJointID id)
    {
        var joint=hand.GetJoint(id);
        bool hasPose=joint.TryGetPose(out var pose);
        hadPose|=hand.isTracked&&hasPose;
        Note(hand.isTracked);
        Note(hasPose);
        Note(hasPose?pose.position:Vector3.zero);
    }

    int Expression(SimulatedHandExpression item)
    {
        if(item==null)return -1;
        if(item==hands.restingHandExpression)return 0;
        var list=hands.simulatedHandExpressions;
        for(int i=0;i<list.Count;i++)if(list[i]==item)return i+1;
        return -2;
    }

    void LateUpdate()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(tick==0)
        {
            var list=hands.simulatedHandExpressions;
            Note(list.Count);
            foreach(var expression in list)
            {
                Check(!string.IsNullOrEmpty(expression.name),"Deserialized expression");
                Note(expression.name.Length);
                Note(expression.toggleInput!=null);
                Note(expression.isQuickAction);
            }
            Note(rig.quickActionControllerInputModes.Count);
            foreach(var mode in rig.quickActionControllerInputModes)Note((int)mode);
        }
        Check(playback.running&&rig.currentState!=null,"Active XR simulation");
        bool hand=manager.deviceMode==SimulatedDeviceLifecycleManager.DeviceMode.Hand;
        sawHand|=hand;
        sawControl|=!hand;
        returned|=sawHand&&!hand;
        sawHead|=rig.manipulatingHMD;
        sawRight|=rig.manipulatingRightController||rig.manipulatingRightHand;
        sawLeft|=rig.manipulatingLeftController||rig.manipulatingLeftHand;
        Note((int)manager.deviceMode);
        Note((int)rig.targetedDeviceInput);
        Note(rig.manipulatingLeftDevice); Note(rig.manipulatingRightDevice);
        Note(rig.manipulatingLeftController); Note(rig.manipulatingRightController);
        Note(rig.manipulatingLeftHand); Note(rig.manipulatingRightHand);
        Note(rig.manipulatingFPS); Note(rig.manipulatingHMD);
        Note((int)rig.controllerInputMode);
        Note((int)rig.leftControllerInputMode); Note((int)rig.rightControllerInputMode);
        Note(Expression(rig.currentHandExpression));
        Note(Expression(rig.leftCurrentHandExpression));
        int choice=Expression(rig.rightCurrentHandExpression);
        Note(choice);
        if(hand&&choice>0)gestures|=1<<(choice-1);
        if(tick>0&&hand!=wasHand)++deviceChanges;
        wasHand=hand;
        RecordDevice(InputSystem.GetDevice<XRSimulatedController>(Usages.LeftHand));
        RecordDevice(InputSystem.GetDevice<XRSimulatedController>(Usages.RightHand));
        RecordJoint(playback.leftHand,XRHandJointID.IndexTip);
        RecordJoint(playback.rightHand,XRHandJointID.IndexTip);
        RecordJoint(playback.rightHand,XRHandJointID.ThumbTip);
        var head=InputSystem.GetDevice<XRSimulatedHMD>();
        Check(head!=null&&head.added,"Tracked headset");
        Note(head.devicePosition.ReadValue()); Note(head.deviceRotation.ReadValue());
        ++tick;
        if((tick&3)==0)End();
        if(tick==64){
            Check(sawLeft&&sawRight&&sawHead,"Manipulated both sides and headset");
            Check(sawControl&&sawPress,"Held trigger and grip");
            Check(sawHand&&hadPose&&returned&&deviceChanges==2,"Controller to hands and back with joints");
            Check(gestures==7,"Pinch, poke and grab");
            complete=true;
            return;
        }
        InputSystem.QueueStateEvent(pad,Keys(tick));
    }
}
