using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Operation = UnityEngine.InputSystem.InputActionRebindingExtensions.RebindingOperation;

// Exercise an ordinary remap menu. The game binds by layout while the
// menu can bind one of two local devices by its unique name.
public sealed class ReassignTrial : HallTrial
{
    InputSettings.UpdateMode original;
    InputActionMap map;
    InputAction fire,menu;
    Keyboard keys,other;
    Operation op;
    int presses,back,applied,canceled,scored;
    string saved;
    void Start(){
        try{
            original=InputSystem.settings.updateMode;
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            keys=InputSystem.AddDevice<Keyboard>("RedControls");
            other=InputSystem.AddDevice<Keyboard>("BlueControls");
            map=new InputActionMap("pilot");
            fire=map.AddAction("fire",InputActionType.Button,"<Keyboard>/space");
            menu=map.AddAction("menu",InputActionType.Button,"<Keyboard>/a");
            fire.performed+=Hit;
            menu.performed+=Back;
            map.Enable();
        }catch(Exception ex){Fail(ex);}
    }
    void Hit(InputAction.CallbackContext ctx){presses++;Add((int)ctx.phase);}
    void Back(InputAction.CallbackContext ctx){back++;Add((int)ctx.phase);}
    float Score(InputControl c,InputEventPtr e){
        Check(e.valid&&e.deviceId==keys.deviceId);
        Check(c.device==keys);
        scored++;
        return c==keys.bKey?5:1;
    }
    void Committed(Operation change){
        Check(change.completed&&!change.canceled&&change.selectedControl!=null);
        Check(change.selectedControl.device==keys);
        Check(change.action==fire);
        Add(change.scores[0]);Add(change.magnitudes[0]);Add(change.candidates.Count);
        applied++;
    }
    void Canceled(Operation change){
        Check(change.canceled&&!change.completed);
        canceled++;
    }
    void Edit(bool exact=false){
        fire.Disable();
        op=fire.PerformInteractiveRebinding(0)
            .WithControlsHavingToMatchPath("<Keyboard>")
            .WithControlsExcluding("<Keyboard>/anyKey")
            .WithCancelingThrough("<Keyboard>/escape")
            .WithActionEventNotificationsBeingSuppressed()
            .OnCancel(Canceled).OnComplete(Committed)
            .OnMatchWaitForAnother(0);
        if(exact)op.WithoutGeneralizingPathOfSelectedControl().OnComputeScore(Score);
        op.Start();
        Check(op.started);
    }
    static void Push(Keyboard device,params Key[] codes){
        InputSystem.QueueStateEvent(device,new KeyboardState(codes));
        InputSystem.Update();
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            switch(phase){
                case 0:
                    Push(keys,Key.Space);Push(keys);
                    Check(presses==1);Edit();break;
                case 1:
                    Push(keys,Key.A);
                    Check(applied==1&&back==0);
                    Check(keys.aKey.isPressed);
                    Check(fire.bindings[0].effectivePath=="<Keyboard>/a");
                    Push(keys);op.Dispose();fire.Enable();break;
                case 2:
                    Push(other,Key.A);Push(other);
                    Check(presses==2&&back==1);
                    map.Disable();
                    saved=map.SaveBindingOverridesAsJson();
                    Check(saved.Contains("<Keyboard>/a"));
                    map.RemoveAllBindingOverrides();
                    Check(fire.bindings[0].overridePath==null);
                    Check(fire.bindings[0].effectivePath=="<Keyboard>/space");
                    map.LoadBindingOverridesFromJson(saved);
                    Check(fire.bindings[0].overridePath=="<Keyboard>/a");
                    Edit();break;
                case 3:
                    Push(keys,Key.Escape);Push(keys);
                    Check(canceled==1&&applied==1);
                    Check(fire.bindings[0].effectivePath=="<Keyboard>/a");
                    op.Dispose();Edit(true);break;
                case 4:
                    Push(keys,Key.B,Key.C);Push(keys);
                    Check(applied==2&&scored==2);
                    Check(fire.bindings[0].effectivePath==keys.bKey.path);
                    op.Dispose();map.Enable();break;
                case 5:
                    Push(other,Key.B);Push(other);
                    Check(presses==2);
                    Push(keys,Key.B);Push(keys);
                    Check(presses==3);
                    map.Disable();map.LoadBindingOverridesFromJson(saved);map.Enable();break;
                case 6:
                    Push(other,Key.A);Push(other);
                    Check(presses==4&&back==2);
                    map.Dispose();InputSystem.RemoveDevice(keys);InputSystem.RemoveDevice(other);
                    InputSystem.settings.updateMode=original;
                    Add(presses);Add(back);Finish();return;
            }
            Add(applied);Add(canceled);Add(scored);Add(presses);Add(back);
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
