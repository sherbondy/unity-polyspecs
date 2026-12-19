using System;
using UnityEngine;
using UnityEngine.InputSystem;

// Inventory and gameplay can overlap for a frame. The pressed control
// belongs to an action state, not globally to the player or to the Lens.
public sealed class ShortcutTrial : MonoBehaviour
{
    [NonSerialized] public float[] samples;
    public int checks,count,step;
    public bool complete;
    public string failure;
    InputActionMap map,copy,tools;
    InputAction power,low,dual,west,mute,fire;
    int charged,glowed,picked,switched,muted,fired;
    InputAction jump,select,confirm,inspect,aim,independent,copyJump;
    int jumped,selected,confirmed,inspected,separate,aimed,canceled;
    bool oldPriority,oldConsume;
    void Check(bool ok,string note)
    {
        if(!ok)throw new InvalidOperationException(note);
        ++checks;
    }
    void Add(float value)=>samples[count++]=value;
    void Phase(InputAction.CallbackContext e)
    {
        if(e.canceled){++canceled;return;}
        if(e.action==power)++charged;
        if(e.action==low)++glowed;
        if(e.action==dual)++picked;
        if(e.action==west)++switched;
        if(e.action==mute){++muted;mute.Disable();}
        if(e.action==fire)++fired;
        if(e.action==jump)++jumped;
        if(e.action==select)++selected;
        if(e.action==confirm)++confirmed;
        if(e.action==inspect)++inspected;
        if(e.action==independent)++separate;
        if(e.action==aim)++aimed;
    }
    public void Configure()
    {
        if(samples!=null)return;
        samples=new float[40*136];
        var settings=InputSystem.settings;
        oldPriority=settings.shortcutKeysUseActionPriority;
        oldConsume=settings.shortcutKeysConsumeInput;
        settings.shortcutKeysConsumeInput=true;
        settings.shortcutKeysUseActionPriority=true;
        const string press="<Gamepad>/buttonSouth";
        map=new InputActionMap("Inventory");
        jump=map.AddAction("Jump",InputActionType.Button,press);
        select=map.AddAction("Select",InputActionType.Button,press);
        confirm=map.AddAction("Confirm",InputActionType.Button,press);
        inspect=map.AddAction("Inspect",InputActionType.Button);
        inspect.AddCompositeBinding("OneModifier")
            .With("Modifier","<Gamepad>/buttonEast")
            .With("Binding",press);
        aim=map.AddAction("Aim",InputActionType.Value,"<Gamepad>/rightTrigger",processors:"scale(factor=2)");
        jump.Priority=-10;
        select.Priority=70000;
        Check(jump.Priority==0&&select.Priority==65535,"priority range");
        jump.Priority=1;
        select.Priority=12;
        confirm.Priority=2;
        inspect.Priority=16;
        jump.performed+=Phase;
        select.performed+=Phase;
        confirm.performed+=Phase;
        inspect.performed+=Phase;
        aim.performed+=Phase;
        aim.canceled+=Phase;
        independent=jump.Clone();
        Check(independent.actionMap==null&&independent.id!=jump.id&&independent.Priority==1,"free action");
        Check(independent.bindings[0].id==jump.bindings[0].id,"free binding");
        independent.performed+=Phase;
        copy=map.Clone();
        copyJump=copy.FindAction("Jump",true);
        Check(copy.id!=map.id&&copy.asset==null&&!copy.enabled,"unowned");
        Check(copyJump.Priority==0&&copyJump.actionMap==copy&&copyJump.id!=jump.id,"cloned map");
        Check(copyJump.bindings[0].id!=jump.bindings[0].id,"fresh binding");
        copyJump.ApplyBindingOverride(0,"<Gamepad>/buttonEast");
        Check(jump.bindings[0].effectivePath==press,"private overrides");
        var serialized=InputActionMap.FromJson(map.ToJson())[0];
        Check(serialized.FindAction("Select",true).Priority==12,"priority in JSON");
        serialized.Dispose();
        // One high priority value action receives several changes in
        // succession. Rejected changes must not leak into a lower action
        // when the button stays held or an unrelated control changes.
        const string analog="<Gamepad>/leftTrigger";
        const string alt="<Gamepad>/buttonWest";
        const string shoulder="<Gamepad>/rightShoulder";
        tools=new InputActionMap("Tools");
        power=tools.AddAction("Charge",InputActionType.Value,analog);
        low=tools.AddAction("Glow",InputActionType.Value,analog);
        dual=tools.AddAction("Pick",InputActionType.Button,analog);
        dual.AddBinding(alt);
        west=tools.AddAction("Switch",InputActionType.Button,alt);
        mute=tools.AddAction("Mute",InputActionType.Button,shoulder);
        fire=tools.AddAction("Fire",InputActionType.Button,shoulder);
        power.Priority=9;
        low.Priority=1;
        dual.Priority=2;
        west.Priority=1;
        mute.Priority=6;
        power.performed+=Phase;
        low.performed+=Phase;
        dual.performed+=Phase;
        west.performed+=Phase;
        mute.performed+=Phase;
        fire.performed+=Phase;
        tools.Enable();
        map.Enable();
        copyJump.Enable();
        independent.Enable();
    }
    void Record(InputAction a)
    {
        Add((int)a.phase);
        Add(a.ReadValue<float>());
        Add(a.GetControlMagnitude());
        Add(a.IsPressed()?1:0);
        Add(a.WasPerformedThisFrame()?1:0);
        Add(a.WasCompletedThisFrame()?1:0);
        Add(a.WasPressedThisFrame()?1:0);
        Add(a.WasReleasedThisFrame()?1:0);
        Add(a.activeControl==null?0:1);
    }
    public void Observe()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            Configure();
            if(step==5)select.Disable();
            if(step==7)power.Disable();
            if(step==11)power.Enable();
            if(step==16)power.Priority=1;
            if(step==10||step==19||step==29)mute.Enable();
            if(step==9)select.Enable();
            if(step==10)confirm.Priority=12;
            if(step==14)jump.Priority=13;
            if(step==7||step==15)aim.Reset();
            if(step==16)jump.Reset();
            if(step==20)InputSystem.settings.shortcutKeysUseActionPriority=false;
            if(step==30)InputSystem.settings.shortcutKeysConsumeInput=false;
            if(step==36)InputSystem.DisableAllEnabledActions();
            if(step==37)map.Enable();
            Record(jump);Record(select);Record(confirm);Record(inspect);
            Record(aim);Record(independent);Record(copyJump);
            Add(jumped);Add(selected);Add(confirmed);Add(inspected);
            Add(separate);Add(aimed);Add(canceled);
            Add(map.enabled?1:0);
            Add(copy.enabled?1:0);
            Add(jump.Priority);Add(confirm.Priority);
            Add(InputSystem.settings.shortcutKeysUseActionPriority?1:0);
            Add(InputSystem.settings.shortcutKeysConsumeInput?1:0);
            Record(power);Record(low);Record(dual);Record(west);Record(mute);Record(fire);
            Add(charged);Add(glowed);Add(picked);Add(switched);Add(muted);Add(fired);
            step++;
            if(step==40){
                Check(jumped>0&&selected>0&&confirmed>0,"shared presses");
                Check(separate>selected&&inspected>0,"independent bindings");
                Check(aimed>0&&canceled>0,"reset");
                Check(charged>0&&glowed>0&&picked>0&&switched>0,"alternative controls");
                Check(muted>1&&fired>0,"disabled by callback");
                complete=true;
            }
        }catch(Exception e){failure=e.Message;}
    }
    void Update()=>Observe();
    void OnDestroy()
    {
        map?.Dispose();
        independent?.Dispose();
        copy?.Dispose();
        tools?.Dispose();
        if(samples==null)return;
        InputSystem.settings.shortcutKeysConsumeInput=oldConsume;
        InputSystem.settings.shortcutKeysUseActionPriority=oldPriority;
    }
}
