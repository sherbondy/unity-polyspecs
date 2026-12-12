using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.XR.Hands;

namespace PolySpecs.Checks
{
    /// <summary>Verifies that actions referenced through multiple Unity APIs retain identity.</summary>
    public sealed class ActionProbe : MonoBehaviour
    {
        public InputActionAsset controls;
        public InputActionReference select;
        public InputActionProperty primary;
        public InputAction position;
        public int started,performed,canceled,clicks,presses,releases,handPresses,held,deviceDown,deviceUp;
        public Vector3 joint,tip;
        public Vector2 mouse;
        public bool same,selected,pressed,wasPerformed;
        public bool trace;
        public HandEventsProbe listeners;
        int elapsed;
        InputAction dynamicAction;
        void OnEnable()
        {
            controls.Enable();
            var action=select.action;
            action.started+=Begin;
            action.performed+=Do;
            action.canceled+=End;
            same=controls.FindAction("Hands/Select")==action;
            position.Enable();primary.action.Enable();
            dynamicAction=new InputAction("Grab",InputActionType.Button,"<XRHandDevice>{RightHand}/pinchTouched");
            dynamicAction.Enable();
        }
        void OnDisable()
        {
            var action=select.action;
            action.started-=Begin;
            action.performed-=Do;
            action.canceled-=End;
            controls.Disable();position.Disable();primary.action.Disable();dynamicAction.Dispose();
        }
        void Begin(InputAction.CallbackContext ctx){if(ctx.started)started++;}
        void Do(InputAction.CallbackContext ctx){if(ctx.performed&&ctx.ReadValueAsButton()&&ctx.action==select.action)performed++;}
        void End(InputAction.CallbackContext ctx){if(ctx.canceled)canceled++;}
        void Update()
        {
            var action=select.action;
            selected=action.IsPressed();wasPerformed=action.WasPerformedThisFrame();
            if(action.WasPressedThisFrame())presses++;
            if(action.WasReleasedThisFrame())releases++;
            if(dynamicAction.WasPressedThisFrame())handPresses++;
            if(primary.action.WasPressedThisFrame())clicks++;
            tip=position.ReadValue<Vector3>();
            if(XRHandDevice.leftHand!=null)joint=XRHandDevice.leftHand.pokePosition.ReadValue();
            if(XRHandDevice.rightHand!=null)
            {
                var pinch=XRHandDevice.rightHand.pinchTouched;
                pressed=pinch.isPressed;
                if(pinch.wasPressedThisFrame)deviceDown++;
                if(pinch.wasReleasedThisFrame)deviceUp++;
                if(pressed)held++;
            }
            if(Mouse.current!=null)mouse=Mouse.current.position.ReadValue();
            if(!trace)return;
            elapsed++;
            if(elapsed==6)LensBridge.Send("checks.input","start");
            if(elapsed==10)LensBridge.Send("checks.input","release");
            if(elapsed==14)
            {
                bool valid=same&&started==1&&performed==1&&canceled==1&&presses==1&&releases==1&&
                    handPresses==1&&deviceDown==1&&deviceUp==1&&held==4&&
                    !pressed&&!selected&&Mathf.Abs(tip.x+.4f)<.001f&&Vector3.Distance(tip,joint)<.0001f&&
                    listeners.acquired==1&&listeners.lost==1&&listeners.activations==1&&listeners.deactivations==1&&
                    listeners.updates==4&&listeners.before==4&&listeners.events==4;
                LensBridge.Send("checks.result",valid?"PASS":"FAIL");
                LensBridge.Send("checks.input","end");
            }
        }
    }
}
