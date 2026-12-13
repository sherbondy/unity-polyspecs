using UnityEngine;
using UnityEngine.InputSystem;

namespace PolySpecs.Checks
{
    // The Play Mode reference and the Lens build share this exact action map.
    public sealed class InputProbe : MonoBehaviour
    {
        public InputActionAsset controls;
        public bool trace;
        public float axis,scaled;
        public Vector2 move;
        public int started,fired,released;
        public string source;
        InputAction scaledAction,moveAction,combo;
        int frame;
        public static InputActionMap Profile()
        {
            var m=new InputActionMap("Parity");
            const string trigger="<Gamepad>/rightTrigger",stick="<Gamepad>/leftStick";
            m.AddAction("Digital",InputActionType.Button,trigger);
            m.AddAction("Analog",InputActionType.Value,trigger);
            m.AddAction("Overscale",InputActionType.Button,trigger,processors:"scale(factor=2)");
            m.AddAction("Under",InputActionType.Value,trigger,processors:"axisDeadzone(min=0.25,max=0.85),invert,scale(factor=0.5)");
            m.AddAction("Chain",InputActionType.Value,processors:"scale(factor=0.5)")
                .AddBinding(trigger,processors:"clamp(min=0,max=0.7),normalize(min=0,max=0.7)");
            m.AddAction("Press",InputActionType.Button,trigger,"press");
            m.AddAction("Release",InputActionType.Button,trigger,"press(behavior=1)");
            m.AddAction("Both",InputActionType.Button,trigger,"press(behavior=2)");
            m.AddAction("Tap",InputActionType.Button,trigger,"tap(duration=10)");
            m.AddAction("Hold",InputActionType.Button,trigger,"hold(duration=10)");
            m.AddAction("Twice",InputActionType.Button,trigger,"multiTap(tapTime=10,tapDelay=10)");
            m.AddAction("Slow",InputActionType.Button,trigger,"slowTap(duration=10)");
            m.AddAction("Move",InputActionType.Value,stick,processors:"stickDeadzone(min=0.2,max=0.85),invertVector2(invertY=false),scaleVector2(x=2,y=0.8)");
            m.AddAction("Unit",InputActionType.Value,stick,processors:"normalizeVector2");
            m.AddAction("Pass",InputActionType.PassThrough,stick);
            for(int i=0;i<4;i++)m.AddAction("Sector"+i,InputActionType.Value,stick,"Sector(directions=12,sweepBehavior="+i+")");
            m.AddAction("Snap",InputActionType.Value,stick,"Sector(directions=12,sweepBehavior=1),Sector(directions=2,sweepBehavior=2)");
            m.AddAction("Axis",InputActionType.Value).AddCompositeBinding("1DAxis(whichSideWins=2)")
                .With("negative",trigger).With("positive","<Gamepad>/leftTrigger");
            m.AddAction("Chord",InputActionType.Button).AddCompositeBinding("OneModifier(modifiersOrder=1)")
                .With("modifier","<Gamepad>/leftShoulder").With("binding","<Gamepad>/buttonSouth");
            return m;
        }
        void OnEnable()
        {
            controls.Enable();
            const string left="<XRController>{LeftHand}/",right="<XRController>{RightHand}/";
            scaledAction=new InputAction("Analog",InputActionType.Value,right+"{Trigger}",processors:"scale(factor=0.5)");
            moveAction=new InputAction("Move",InputActionType.Value);
            moveAction.AddCompositeBinding("2DVector(mode=1)",processors:"invertVector2(invertX=false)")
                .With("up",left+"{PrimaryButton}").With("right",right+"{TriggerButton}");
            combo=new InputAction("Chord",InputActionType.Button);
            combo.AddBinding(right+"{Trigger}").WithProcessor("scale(factor=0.75)").WithInteraction("press");
            combo.started+=Begin;combo.performed+=Act;combo.canceled+=End;
            scaledAction.Enable();moveAction.Enable();combo.Enable();
        }
        void Begin(InputAction.CallbackContext context){started++;}
        void Act(InputAction.CallbackContext context)
        {
            source=context.control.device.layout;
            if(context.time>=context.startTime)fired++;
        }
        void End(InputAction.CallbackContext context){if(context.control!=null)released++;}
        void Update()
        {
            axis=controls["Parity/Analog"].ReadValue<float>();
            scaled=scaledAction.ReadValue<float>();move=moveAction.ReadValue<Vector2>();
            if(!trace)return;
            frame++;
            if(frame==7)LensBridge.Send("input.test","down");
            if(frame==12)LensBridge.Send("input.test",Mathf.Abs(.4f-scaled)<.0001f&&move==new Vector2(1,-1)&&started==1&&
                fired==1&&source=="XRController"?"up":"bad");
            if(frame==16)LensBridge.Send("input.test",released==1&&scaled==0&&move==Vector2.zero?"end":"bad");
        }
        void OnDisable()
        {
            controls.Disable();combo.Dispose();scaledAction.Dispose();moveAction.Dispose();
        }
    }
}
