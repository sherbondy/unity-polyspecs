using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

// Drive the original Gamepad Mouse Cursor sample through its virtual
// mouse and UI actions. The fixture adds listeners to the empty buttons.
[DefaultExecutionOrder(-30000)]
public sealed class MenuPointerTrial : HallTrial
{
    public VirtualMouseInput driver;
    public InputSystemUIInputModule module;
    public ScrollRect list;
    public Button first,second;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        driver=GameObject.Find("Cursor").GetComponent<VirtualMouseInput>();
        module=GameObject.Find("EventSystem").GetComponent<InputSystemUIInputModule>();
        list=GameObject.Find("Scroll View").GetComponent<ScrollRect>();
        first=GameObject.Find("Button").GetComponent<Button>();
        second=GameObject.Find("Button (3)").GetComponent<Button>();
        if(!driver||!module||!list||!first||!second)throw new InvalidOperationException("Expected the intact sample.");
    }
#endif
    int tick,a,b;
    float initial;
    InputSettings.UpdateMode saved;
    Gamepad pad;
    Mouse mouse;
    void Awake(){
        try{
            saved=InputSystem.settings.updateMode;
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            pad=InputSystem.AddDevice<Gamepad>("Arcade");
        }catch(Exception e){Fail(e);}
    }
    void Start(){
        if(failure!=null)return;
        try{
            mouse=driver.virtualMouse;
            Check(module.actionsAsset!=null&&mouse.added);
            Check(mouse.layout=="VirtualMouse");
            Check(driver.cursorGraphic!=null);
            first.onClick.AddListener(First);
            second.onClick.AddListener(Second);
        }catch(Exception e){Fail(e);}
    }
    void First(){a++;}
    void Second(){b++;}
    void Aim(RectTransform target){
        var center=target.TransformPoint(target.rect.center);
        var location=RectTransformUtility.WorldToScreenPoint(null,center);
        InputState.Change(mouse.position,location);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            ++tick;
            var state=new GamepadState();
            if(tick==4){
                // Startup focus changes differ between window systems.
                // Exercise the same device event on both hosts.
                var cursor=mouse.position.ReadValue();
                InputSystem.ResetDevice(mouse);
                Check(mouse.position.ReadValue()==cursor);
                Add(cursor);Add(module.point.action.activeControl==mouse.position);
            }
            if(tick==9)Aim((RectTransform)first.transform);
            if(tick==20)Aim((RectTransform)second.transform);
            if(tick==32)Aim(list.viewport);
            if(tick==12||tick==13||tick==24)state=state.WithButton(GamepadButton.South);
            if(tick>=36&&tick<42)state=state.WithButton(GamepadButton.RightShoulder);
            InputSystem.QueueStateEvent(pad,state);
            InputSystem.Update();
        }catch(Exception e){Fail(e);}
    }
    void LateUpdate(){
        if(complete||failure!=null||tick<8||tick%2!=0)return;
        try{
            Add(tick);Add(a);Add(b);
            Add(mouse.leftButton.isPressed);
            Add(mouse.scroll.ReadValue());
            Add(module.point.action.activeControl==mouse.position);
            var selected=EventSystem.current.currentSelectedGameObject;
            Add(selected==first.gameObject);Add(selected==second.gameObject);
            Check(a==(tick>=14?1:0)&&b==(tick>=25?1:0));
            if(tick==12||tick==24)Check(mouse.leftButton.isPressed);
            if(tick==34)initial=list.verticalNormalizedPosition;
            if(tick>=36&&tick<42)Check(mouse.scroll.ReadValue().y<0);
            if(tick==54){
                Check(list.verticalNormalizedPosition<initial);
                InputSystem.RemoveDevice(pad);
                InputSystem.settings.updateMode=saved;
                Finish();return;
            }
            Mark();
        }catch(Exception e){Fail(e);}
    }
}
