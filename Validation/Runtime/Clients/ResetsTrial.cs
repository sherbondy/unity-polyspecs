using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

// Device-wide resets must not fire a tap or turn a parked cursor into
// another move. Check what actions and device observers see, in order.
public sealed class ResetsTrial : HallTrial
{
    Mouse mouse;
    Gamepad pad;
    InputAction point,click,jump;
    int soft,hard,performed,canceled,taps,jumps;
    bool listen;
    void Changed(InputDevice device,InputDeviceChange reason){
        if(!listen||device!=mouse&&device!=pad)return;
        if(reason==InputDeviceChange.SoftReset)soft++;
        if(reason==InputDeviceChange.HardReset)hard++;
        Add(device==mouse);Add((int)reason);
        Add(mouse.position.ReadValue());Add(mouse.leftButton.isPressed);
        Add((int)point.phase);Add((int)jump.phase);Add(canceled);
    }
    void Point(InputAction.CallbackContext ctx){performed++;}
    void Cancel(InputAction.CallbackContext ctx){canceled++;}
    void Tap(InputAction.CallbackContext ctx){taps++;}
    void Jump(InputAction.CallbackContext ctx){jumps++;}
    void Snapshot(){
        Add(soft);Add(hard);Add(performed);Add(canceled);Add(taps);Add(jumps);
        Add(mouse.position.ReadValue());Add(mouse.leftButton.isPressed);Add(pad.buttonSouth.isPressed);
        Add((int)point.phase);Add((int)click.phase);Add((int)jump.phase);
        Add(point.activeControl==mouse.position);
        Add(point.ReadValue<Vector2>());Add(click.ReadValue<float>());Add(jump.ReadValue<float>());
        Mark();
    }
    void Start(){
        var mode=InputSystem.settings.updateMode;
        var behavior=InputSystem.settings.backgroundBehavior;
        try{
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            InputSystem.settings.backgroundBehavior=InputSettings.BackgroundBehavior.ResetAndDisableAllDevices;
            Check(InputSystem.settings.backgroundBehavior==InputSettings.BackgroundBehavior.ResetAndDisableAllDevices);
            mouse=InputSystem.AddDevice<Mouse>("Navigation");
            pad=InputSystem.AddDevice<Gamepad>("Player");
            InputSystem.SetDeviceUsage(mouse,"Navigator");
            InputSystem.SetDeviceUsage(pad,"Player");
            point=new InputAction("Point",InputActionType.PassThrough,"<Mouse>{Navigator}/position");
            click=new InputAction("Tap",InputActionType.Button,"<Mouse>{Navigator}/leftButton","tap");
            jump=new InputAction("Jump",InputActionType.Button,"<Gamepad>{Player}/buttonSouth");
            point.performed+=Point;point.canceled+=Cancel;click.performed+=Tap;jump.performed+=Jump;
            point.Enable();click.Enable();jump.Enable();
            Vector2 position=new Vector2(92,140);
            InputSystem.QueueStateEvent(pad,new GamepadState().WithButton(GamepadButton.South));
            InputSystem.QueueStateEvent(mouse,new MouseState{position=position}.WithButton(MouseButton.Left));
            InputSystem.Update();
            // Observe explicit resets after the initial hardware focus update.
            InputSystem.onDeviceChange+=Changed;
            listen=true;
            Check(point.activeControl==mouse.position&&jump.IsPressed());
            Check(mouse.leftButton.isPressed&&performed==1&&jumps==1);
            Snapshot();
            InputSystem.ResetDevice(mouse);
            Check(mouse.position.ReadValue()==position);
            Check(!mouse.leftButton.isPressed&&jump.IsPressed());
            Check(point.activeControl==null&&taps==0&&canceled==1);
            Snapshot();
            InputSystem.Update();
            Check(point.activeControl==null&&performed==1);
            InputSystem.ResetDevice(pad);
            Check(!jump.IsPressed()&&soft==1&&hard==1);
            Snapshot();
            InputState.Change(mouse.position,new Vector2(12,20));
            Check(point.activeControl==mouse.position&&performed==2);
            Snapshot();
            InputSystem.ResetDevice(mouse,true);
            Check(mouse.position.ReadValue()==Vector2.zero&&hard==2);
            Snapshot();
            InputSystem.DisableDevice(pad);
            Check(!pad.enabled);
            InputSystem.EnableDevice(pad);
            Check(pad.enabled);
            Snapshot();
            Check(jumps==1&&taps==0);
            Add((int)InputSystem.settings.backgroundBehavior);
            Finish();
        }catch(Exception error){Fail(error);}
        finally{
            listen=false;
            InputSystem.onDeviceChange-=Changed;
            point?.Dispose();click?.Dispose();jump?.Dispose();
            if(mouse!=null&&mouse.added)InputSystem.RemoveDevice(mouse);
            if(pad!=null&&pad.added)InputSystem.RemoveDevice(pad);
            InputSystem.settings.updateMode=mode;
            InputSystem.settings.backgroundBehavior=behavior;
        }
    }
}
