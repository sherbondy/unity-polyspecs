using System;
using System.IO;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using UnityEngine.InputSystem.LowLevel;
using Contact = UnityEngine.InputSystem.EnhancedTouch.Touch;
using Phase = UnityEngine.InputSystem.TouchPhase;

// Exercises typed state, device lifetimes and the Input System's binary
// recorder. Each call goes through the normal public package API.
public sealed class DigitizerTrial : MonoBehaviour
{
    public bool complete;
    [System.NonSerialized] public string failure;
    public int checks, count;
    public float[] samples = new float[420];
    int penPackets, contacts, down, moved, up, performed, canceled;

    void Check(bool valid, string label)
    {
        checks++;
        if (!valid && failure == null) failure = label;
    }

    void Measure(float value) => samples[count++] = value;
    void Pair(Vector2 value) { Measure(value.x); Measure(value.y); }
    void Down(Finger finger) { down++; Measure(finger.index); }
    void Move(Finger finger) { moved++; Measure(finger.index); }
    void Up(Finger finger) { up++; Measure(finger.index); }
    void Press(InputAction.CallbackContext context) { performed++; Measure(context.ReadValue<float>()); }
    void Release(InputAction.CallbackContext context) { canceled++; Measure(context.ReadValue<float>()); }

    void Event(InputEventPtr p, InputDevice device)
    {
        if (!p.IsA<StateEvent>()) return;
        if (device is Pen)
        {
            var state=StateEvent.GetState<PenState>(p);
            var pen=(Pen)device;
            Check(pen.tilt.ReadValueFromEvent(p,out var tilt)&&tilt==state.tilt,"pen event tilt");
            Check(pen.position.ReadValueFromEvent(p)==state.position,"pen event position");
            Check(pen.pressure.ReadValueFromEvent(p)==state.pressure,"pen event pressure");
            Check(pen.tip.ReadValueFromEvent(p)==(state.buttons%2),"pen event tip");
            penPackets++;
            Measure(p.sizeInBytes);
            Pair(state.position);
            Pair(state.delta);
            Pair(state.tilt);
            Measure(state.pressure); Measure(state.twist); Measure(state.buttons);
            Check(state.format==PenState.Format,"pen format");
        }
        if (device is Touchscreen)
        {
            var state=StateEvent.GetState<TouchState>(p);
            var screen=(Touchscreen)device;
            var primary=screen.primaryTouch;
            Check(primary.position.ReadValueFromEvent(p,out var point)&&point==state.position,"single event position");
            Check(primary.touchId.ReadValueFromEvent(p)==state.touchId,"single event id");
            Check(primary.radius.ReadValueFromEvent(p)==state.radius,"event radius");
            Check(primary.displayIndex.ReadValueFromEvent(p)==state.displayIndex,"event display");
            Check(primary.ReadValueFromEvent(p,out var one)&&one.touchId==state.touchId&&one.phase==state.phase,"whole contact");
            Check(!screen.touches[0].position.ReadValueFromEvent(p,out var other)&&other==Vector2.zero,"isolated packet");
            Check(!screen.position.ReadValueFromEvent(p,out _),"pointer aliases need a full packet");
            contacts++;
            Measure(p.sizeInBytes);
            Measure(state.touchId);
            Pair(state.position); Pair(state.delta); Pair(state.radius);
            Measure(state.pressure); Measure((int)state.phase); Measure(state.displayIndex);
            Check(state.format==TouchState.Format,"touch format");
        }
    }

    void Sample(Pen d)
    {
        Pair(d.position.ReadValue());
        Pair(d.delta.ReadValue());
        Pair(d.tilt.ReadValue());
        Pair(d.radius.ReadValue());
        Measure(d.pressure.ReadValue());Measure(d.twist.ReadValue());Measure(d.displayIndex.ReadValue());
        for (int i=0; i<7; i++) Measure(d[(PenButton)i].ReadValue());
    }

    void Draw()
    {
        var a=InputSystem.AddDevice<Pen>();
        var b=InputSystem.AddDevice<Pen>();
        using var trace=new InputEventTrace(a,2048);
        using var press=new InputAction("Draw",InputActionType.Button,"<Pen>/tip");
        press.performed+=Press;
        press.canceled+=Release;
        try
        {
            Check(a.added&&b.added,"both pens");
            Check(Pen.current==b&&Pointer.current==b,"most recent pointer");
            Check(a.tip==a[PenButton.Tip]&&a.eraser==a[PenButton.Eraser],"tip and eraser");
            Check(a.firstBarrelButton==a[PenButton.BarrelFirst]&&a.secondBarrelButton==a[PenButton.BarrelSecond],"barrel pair");
            Check(a.thirdBarrelButton==a[PenButton.BarrelThird]&&a.fourthBarrelButton==a[PenButton.BarrelFourth],"barrel extras");
            Check(a.inRange==a[PenButton.InRange],"in range");
            Check(a["barrelFirst"]==a.firstBarrelButton,"barrel alias");
            press.Enable();
            trace.Enable();
            var state=new PenState {
                position=new Vector2(80,40), delta=new Vector2(2,-1), tilt=new Vector2(.25f,-.5f),
                pressure=.75f,twist=.125f
            }.WithButton(PenButton.Tip).WithButton(PenButton.InRange).WithButton(PenButton.BarrelSecond);
            InputSystem.QueueStateEvent(a,state);
            InputSystem.Update();
            Check(Pen.current==a&&Pointer.current==a,"state changed pointer");
            Check(a.press.isPressed&&a.tip.isPressed&&!b.tip.isPressed,"independent pens");
            Check(a.inRange.isPressed&&a.secondBarrelButton.isPressed&&!a.firstBarrelButton.isPressed,"mask");
            Check(press.activeControl==a.tip&&performed==1,"action binding");
            Sample(a);
            state.position=new Vector2(82,44);
            state.delta=new Vector2(2,4);
            InputSystem.QueueStateEvent(a,state);
            state.position=new Vector2(90,48);
            state.delta=new Vector2(8,4);
            state.pressure=.5f;
            state=state.WithButton(PenButton.BarrelThird).WithButton(PenButton.BarrelFourth);
            InputSystem.QueueStateEvent(a,state);
            InputSystem.Update();
            Check(a.delta.ReadValue()==new Vector2(10,8),"delta accumulation");
            Check(a.thirdBarrelButton.isPressed&&a.fourthBarrelButton.isPressed,"extra barrels");
            Sample(a);
            InputSystem.Update();
            Check(a.delta.ReadValue()==Vector2.zero&&a.tilt.ReadValue()==state.tilt,"delta reset");
            state=state.WithButton(PenButton.Tip,false).WithButton(PenButton.Eraser);
            state.delta=Vector2.zero;
            state.twist=.625f;
            InputSystem.QueueStateEvent(a,state);
            InputSystem.Update();
            Check(!a.tip.isPressed&&a.eraser.isPressed&&canceled==1,"erase");
            Sample(a);
            trace.Disable();press.Disable();
            Check(trace.eventCount==4&&penPackets==4,"recorded pen events");
            using var replay=trace.Replay().WithDeviceMappedFromTo(a,b);
            replay.PlayAllEvents();
            InputSystem.Update();
            Check(replay.finished&&b.eraser.isPressed&&!b.tip.isPressed,"pen replay");
            Check(b.position.ReadValue()==a.position.ReadValue()&&b.pressure.ReadValue()==.5f,"replayed position");
            Sample(b);
            a.MakeCurrent();
            Check(Pen.current==a&&Pointer.current==a,"make current");
            InputSystem.QueueDeltaStateEvent(b.pressure,.875f);
            InputSystem.Update();
            Check(b.pressure.ReadValue()==.875f&&a.pressure.ReadValue()==.5f,"partial state");
            Check(Pen.current==b,"delta device");
            Measure(b.pressure.ReadValue());
            Measure(performed);Measure(canceled);
        }
        finally
        {
            press.Disable();trace.Disable();
            InputSystem.RemoveDevice(b);
            InputSystem.RemoveDevice(a);
        }
    }

    void Send(Touchscreen screen,int id,Phase phase,Vector2 position,float pressure=.625f)
    {
        var value=new TouchState {touchId=id,phase=phase,position=position,pressure=pressure,radius=new Vector2(4,5),displayIndex=2};
        value.isIndirectTouch=true;
        InputSystem.QueueStateEvent(screen,value);
        InputSystem.Update();
    }

    void ScreenState(Touchscreen d)
    {
        var control=d.primaryTouch;
        var state=control.ReadValue();
        Measure(state.touchId);
        Measure((int)state.phase);
        Pair(d.position.ReadValue());Pair(d.delta.ReadValue());
        Pair(control.startPosition.ReadValue());Pair(control.radius.ReadValue());
        Measure(d.pressure.ReadValue());Measure(control.displayIndex.ReadValue());
        Measure(control.indirectTouch.isPressed?1:0);
        Measure(d.press.isPressed?1:0);
        Measure(d.touches[0].touchId.ReadValue());Measure(d.touches[1].touchId.ReadValue());
    }

    void Fingers()
    {
        var a=InputSystem.AddDevice<Touchscreen>();
        var b=InputSystem.AddDevice<Touchscreen>();
        using var trace=new InputEventTrace(a,4096);
        EnhancedTouchSupport.Enable();
        Contact.onFingerDown+=Down;
        Contact.onFingerMove+=Move;
        Contact.onFingerUp+=Up;
        try
        {
            Check(EnhancedTouchSupport.enabled&&Touchscreen.current==b,"screen added");
            Check(a.touches.Count==10&&b.touches.Count==10,"slots");
            trace.Enable();
            Send(a,7,Phase.Began,new Vector2(12,14));
            Check(a.primaryTouch.isInProgress&&a.press.isPressed&&!b.press.isPressed,"first contact");
            Check(a.primaryTouch.touchId.ReadValue()==7,"primary id");
            Check(a.primaryTouch.startPosition.ReadValue()==new Vector2(12,14),"origin");
            Check(a.primaryTouch.radius.ReadValue()==new Vector2(4,5),"radius");
            Check(a.primaryTouch.displayIndex.ReadValue()==2&&a.primaryTouch.indirectTouch.isPressed,"display");
            Check(Touchscreen.current==a&&Pointer.current==a,"touch pointer");
            Check(Contact.activeTouches.Count==1&&Contact.activeTouches[0].screen==a,"active touch");
            ScreenState(a);
            Send(a,8,Phase.Began,new Vector2(110,22));
            Check(a.touches[0].isInProgress&&a.touches[1].isInProgress,"two slots");
            Check(Contact.activeFingers.Count==2,"two fingers");
            Send(a,7,Phase.Moved,new Vector2(25,26),.75f);
            Check(a.primaryTouch.delta.ReadValue()==new Vector2(13,12),"motion");
            Check(a.touches[1].touchId.ReadValue()==8,"second id");
            ScreenState(a);
            Send(a,7,Phase.Ended,new Vector2(25,26),0);
            Check(a.press.isPressed&&!a.touches[0].isInProgress&&a.touches[1].isInProgress,"primary lifted first");
            ScreenState(a);
            Send(a,8,Phase.Canceled,new Vector2(111,22),0);
            Check(!a.press.isPressed&&!a.touches[1].isInProgress,"last canceled");
            ScreenState(a);
            trace.Disable();
            Check(contacts==5&&trace.eventCount==5,"contact trace");
            Check(down==2&&moved==1&&up==2,"contact callbacks");
            Measure(down);Measure(moved);Measure(up);
            using var stream=new MemoryStream();
            trace.WriteTo(stream);stream.Position=0;
            using var copy=InputEventTrace.LoadFrom(stream);
            using var replay=copy.Replay().WithDeviceMappedFromTo(a,b);
            replay.PlayAllEvents();
            InputSystem.Update();
            Check(replay.finished&&contacts==10,"replayed contact trace");
            Check(!b.press.isPressed&&b.primaryTouch.touchId.ReadValue()==7,"copied lifetimes");
            Check(b.touches[1].touchId.ReadValue()==8&&!b.touches[1].isInProgress,"copied second contact");
            Check(down==4&&moved==2&&up==4,"replay callbacks");
            Measure(down);Measure(moved);Measure(up);
        }
        finally
        {
            trace.Disable();
            Contact.onFingerDown-=Down;
            Contact.onFingerMove-=Move;
            Contact.onFingerUp-=Up;
            EnhancedTouchSupport.Disable();
            InputSystem.RemoveDevice(b);
            InputSystem.RemoveDevice(a);
        }
    }

    void Start()
    {
        InputSystem.onEvent+=Event;
        try
        {
            Draw();Fingers();
            complete=failure==null;
        }
        finally { InputSystem.onEvent-=Event; }
    }
}
