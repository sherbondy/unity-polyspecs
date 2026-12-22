using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

// A packet inspector and modifier using only package APIs. The controller's
// state pointer can be shared across its controls for one event lifetime.
public sealed class PacketsTrial : HallTrial
{
    Gamepad pad;
    InputSettings.UpdateMode original;
    int hits;
    void Start(){
        try{
            original=InputSystem.settings.updateMode;
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            pad=InputSystem.AddDevice<Gamepad>("PilotControls");
            InputSystem.QueueStateEvent(pad,new GamepadState(GamepadButton.East){leftStick=Vector2.up});
            InputSystem.Update();
        }catch(Exception ex){Fail(ex);}
    }
    unsafe void Adjust(InputEventPtr ptr,InputDevice source){
        if(source!=pad||!ptr.IsA<StateEvent>())return;
        void* p=pad.leftStick.GetStatePtrFromStateEvent(ptr);
        Check(p!=null);
        Check(pad.buttonSouth.ReadValueFromState(p)==1);
        Check(pad.buttonEast.ReadValueFromState(p)==1);
        Check(pad.buttonSouth.HasValueChangeInState(p));
        Check(!pad.leftStick.HasValueChangeInState(p));
        pad.buttonEast.WriteValueIntoState(0,p);
        pad.rightTrigger.WriteValueFromObjectIntoState(.625f,p);
        hits++;
    }
    unsafe void Update(){
        if(complete||failure!=null)return;
        try{
            var trigger=pad.rightTrigger;
            InputControl raw=trigger;
            InputControl<Vector2> stick=pad.leftStick;
            switch(phase){
                case 0:
                    InputSystem.onEvent+=Adjust;
                    pad.buttonSouth.QueueValueChange(1f);
                    Check(!pad.buttonSouth.isPressed);
                    InputSystem.Update();
                    InputSystem.onEvent-=Adjust;
                    Check(hits==1);
                    Check(!pad.buttonEast.isPressed&&pad.buttonSouth.isPressed);
                    Add(hits);Add(trigger.ReadValue());Add(stick.ReadValue());
                    Check(trigger.ReadValue()==.625f);break;
                case 1:
                    using(StateEvent.From(pad,out var src))
                    using(StateEvent.FromDefaultStateFor(pad,out var zero)){
                        void* a=trigger.GetStatePtrFromStateEvent(src);
                        void* b=trigger.GetStatePtrFromStateEvent(zero);
                        Check(a!=null&&b!=null&&a!=b&&a==stick.GetStatePtrFromStateEvent(src));
                        Check(raw.CompareValue(a,b));
                        Check(!raw.CompareState(a,b,null));
                        Check(!raw.CheckStateIsAtDefault(a));
                        Check(raw.CheckStateIsAtDefaultIgnoringNoise(b));
                        Check(raw.CompareStateIgnoringNoise(a));
                        Add((float)raw.ReadValueFromStateAsObject(a));
                        Add(raw.EvaluateMagnitude(a));
                        var cmd=stackalloc byte[16];
                        for(int i=0;i<16;i++)cmd[i]=127;
                        raw.ReadValueFromStateIntoBuffer(a,cmd+4,4);
                        Check(cmd[3]==127&&cmd[8]==127);
                        Add((float)raw.ReadValueFromBufferAsObject(cmd+4,4));
                        raw.WriteValueFromBufferIntoState(cmd+4,4,b);
                        Check(!raw.CompareValue(a,b));
                        Check(raw.CompareState(a,b,null));
                        Check(!raw.HasValueChangeInState(b));
                        Add(trigger.ReadValueFromStateWithCaching(b));
                        raw.WriteValueIntoState(b);
                        Check(!raw.CompareValue(a,b));
                        stick.ReadValueIntoBuffer(cmd,8);
                        Add((Vector2)stick.ReadValueFromBufferAsObject(cmd,8));
                        stick.WriteValueIntoState(new Vector2(.25f,.5f),b);
                        Add(stick.ReadUnprocessedValueFromStateWithCaching(b));
                        Add(stick.ReadValueFromState(b));
                        Check(stick.HasValueChangeInState(b));
                        InputSystem.QueueEvent(zero);
                    }
                    InputSystem.Update();
                    Check(!pad.buttonSouth.isPressed);
                    Add(stick.ReadValue());break;
                case 2:
                    using(DeltaStateEvent.From(pad.rightStick,out var ptr)){
                        void* p=pad.rightStick.GetStatePtrFromStateEvent(ptr);
                        Check(p!=null&&stick.GetStatePtrFromStateEvent(ptr)==null);
                        pad.rightStick.WriteValueIntoState(Vector2.right,p);
                        Add(pad.rightStick.ReadValueFromEvent(ptr));
                        InputSystem.QueueEvent(ptr);
                    }
                    InputSystem.Update();
                    Check(pad.rightStick.ReadValue()==Vector2.right);
                    Add(stick.ReadValue());Add(pad.rightStick.ReadValue());break;
                case 3:
                    using(StateEvent.From(pad,out var cur))
                    using(StateEvent.FromDefaultStateFor(pad,out var dst)){
                        var source=trigger.GetStatePtrFromStateEvent(cur);
                        trigger.WriteValueIntoEvent(.125f,dst);
                        trigger.AccumulateValueInEvent(source,dst);
                        Add(trigger.ReadValueFromEvent(dst));
                        Check(trigger.ReadValueFromEvent(dst)==.75f);
                    }
                    // Standalone state structs are device-relative. With another
                    // device ahead of this one use an event's adjusted pointer.
                    using(StateEvent.FromDefaultStateFor(pad,out var change)){
                        void* p=stick.GetStatePtrFromStateEvent(change);
                        stick.WriteValueIntoState(Vector2.left,p);
                        pad.buttonNorth.WriteValueIntoState(1,p);
                        Check(stick.ReadUnprocessedValueFromState(p)==Vector2.left);
                        InputSystem.QueueEvent(change);
                    }
                    InputSystem.Update();
                    Check(pad.buttonNorth.isPressed&&stick.ReadValue()==Vector2.left);
                    Add(stick.ReadValue());Add(pad.buttonNorth.ReadValue());
                    InputSystem.RemoveDevice(pad);
                    InputSystem.settings.updateMode=original;
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
