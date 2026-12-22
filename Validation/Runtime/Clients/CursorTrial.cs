using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

// A cursor driven by the installed Input System component. Inject pad
// packets through the public queue and observe its actual Mouse, controls,
// click callbacks and rect transform. Never take over a system mouse.
public sealed class CursorTrial : HallTrial
{
    public GameObject panel;
    public VirtualMouseInput driver;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        panel=new GameObject("Pointer",typeof(RectTransform),typeof(Canvas));
        panel.GetComponent<Canvas>().renderMode=RenderMode.ScreenSpaceOverlay;
        panel.SetActive(false);
        var icon=new GameObject("Crosshair",typeof(RectTransform),typeof(Image));
        var t=(RectTransform)icon.transform;
        t.SetParent(panel.transform,false);
        t.anchorMin=t.anchorMax=Vector2.zero;
        t.anchoredPosition=new Vector2(88,90);
        t.sizeDelta=new Vector2(18,18);
        var g=icon.GetComponent<Image>();
        g.color=Color.cyan;g.raycastTarget=false;
        driver=icon.AddComponent<VirtualMouseInput>();
        driver.cursorGraphic=g;
        driver.cursorTransform=t;
        driver.cursorMode=VirtualMouseInput.CursorMode.SoftwareCursor;
        driver.cursorSpeed=680f;
        driver.scrollSpeed=5f;
        InputActionProperty Assign(string key,bool button=true)=>new InputActionProperty(
            new InputAction(key,button?InputActionType.Button:InputActionType.Value,
                "<Gamepad>/"+key,expectedControlType:button?"Button":"Vector2"));
        driver.stickAction=Assign("leftStick",false);
        driver.scrollWheelAction=Assign("rightStick",false);
        driver.leftButtonAction=Assign("buttonSouth");
        driver.rightButtonAction=Assign("buttonEast");
        driver.middleButtonAction=Assign("buttonNorth");
        driver.forwardButtonAction=Assign("rightShoulder");
        driver.backButtonAction=Assign("leftShoulder");
    }
#endif
    InputSettings.UpdateMode original;
    Gamepad pad;
    Mouse pointer;
    InputAction click;
    int edges,presses;
    void Press(InputAction.CallbackContext ctx){
        Check(ctx.control==pointer.leftButton);
        Add((int)ctx.phase);
        if(ctx.performed)presses++;
        edges++;
    }
    void Start(){
        try{
            original=InputSystem.settings.updateMode;
            InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsManually;
            pad=InputSystem.AddDevice<Gamepad>("Arcade");
            panel.SetActive(true);
            pointer=driver.virtualMouse;
            Check(pointer!=null&&pointer.added&&pointer.layout=="VirtualMouse");
            Check(driver.cursorMode==VirtualMouseInput.CursorMode.SoftwareCursor);
            Check(driver.cursorGraphic.color==Color.cyan);
            Check(driver.leftButtonAction.action.enabled);
            Add(driver.cursorSpeed);Add(driver.scrollSpeed);
            Check(driver.leftButtonAction.reference==null);
            click=new InputAction("click",InputActionType.Button,"<Mouse>/leftButton");
            click.performed+=Press;click.canceled+=Press;
            click.Enable();
        }catch(Exception ex){Fail(ex);}
    }
    void Send(GamepadState state){
        InputSystem.QueueStateEvent(pad,state);
        InputSystem.Update();
    }
    unsafe void Read(int mask,float scroll=0){
        pointer.CopyState(out MouseState value);
        Check(value.buttons==mask);
        Check(Mathf.Abs(value.scroll.y-scroll)<.001f);
        var v=pointer.position.ReadValue();
        Check(v==value.position);
        Check(driver.cursorTransform.anchoredPosition==v);
        Check(pointer.leftButton.isPressed==((mask&1)!=0));
        Check(pointer.rightButton.isPressed==((mask&2)!=0));
        Check(pointer.middleButton.isPressed==((mask&4)!=0));
        // Subrange copy leaves the caller's sentinel and unrelated state intact.
        byte* raw=stackalloc byte[6];raw[0]=23;raw[5]=42;
        pointer.CopyState(raw+1,4);
        Check(raw[0]==23&&raw[5]==42);
        Add(value.buttons);Add(value.scroll);Add(edges);Add(presses);
        if(phase<5)Add(v);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            switch(phase){
                case 0:
                    Send(default);
                    Check(pointer.position.ReadValue()==new Vector2(88,90));
                    Read(0);break;
                case 1:
                    Send(new GamepadState(GamepadButton.South,GamepadButton.East));
                    Read(3);Check(presses==1);break;
                case 2:
                    Send(new GamepadState(GamepadButton.North,GamepadButton.LeftShoulder,GamepadButton.RightShoulder));
                    Read(28);Check(edges==2);break;
                case 3:
                    Send(new GamepadState{rightStick=Vector2.up});Read(0,5);break;
                case 4:
                    Send(new GamepadState{leftStick=Vector2.right});Read(0);break;
                case 5:
                    Send(new GamepadState{leftStick=Vector2.right});Read(0);
                    Check(pointer.position.ReadValue().x>88);break;
                case 6:
                    Send(default);Read(0);
                    panel.SetActive(false);
                    Check(!pointer.added);
                    Check(!driver.leftButtonAction.action.enabled);
                    break;
                case 7:
                    panel.SetActive(true);Send(new GamepadState(GamepadButton.South));
                    Check(driver.virtualMouse==pointer&&pointer.added);
                    Read(1);Check(presses==2);break;
                case 8:
                    Send(default);Read(0);Check(edges==4);
                    click.Dispose();
                    panel.SetActive(false);
                    InputSystem.RemoveDevice(pad);
                    InputSystem.settings.updateMode=original;
                    Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
