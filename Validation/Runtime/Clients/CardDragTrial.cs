using System;
using UnityEngine;
using UnityEngine.UIElements;

// Move a token between slots, then try the same drop with a second
// contact, a cancellation, a removed manipulator and an out-of-bounds
// release. Input is created through public Unity event factories.
public sealed class CardDragTrial : HallTrial
{
    public UIDocument screen;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var panel=ScriptableObject.CreateInstance<PanelSettings>();
        panel.scaleMode=PanelScaleMode.ConstantPixelSize;
        panel.referenceResolution=new Vector2Int(960,540);
        UnityEditor.AssetDatabase.CreateAsset(panel,assets+"/Panel.asset");
        gameObject.SetActive(false);
        screen=gameObject.AddComponent<UIDocument>();
        screen.panelSettings=panel;
        gameObject.SetActive(true);
    }
#endif
    static void Pin(VisualElement e,int x,int y,int w,int h){
        e.style.position=Position.Absolute;
        e.style.left=x;e.style.top=y;e.style.width=w;e.style.height=h;
    }

    VisualElement board,token,socket;
    DragToken drag;
    int tick,starts,moves,ends,enters,exits,cancels,seenDown,bubbled;
    int owner=-1;
    Vector2 original,origin;
    bool dropped;
    // Compare the legacy input used by older projects with the current
    // style API at a layout boundary. Keep the sample on style.translate.
#pragma warning disable CS0618
    static Vector3 CompatibilityPosition(VisualElement e)=>e.transform.position;
#pragma warning restore CS0618
    sealed class DragToken : PointerManipulator
    {
        readonly CardDragTrial trial;
        public DragToken(CardDragTrial t){
            trial=t;
            activators.Add(new ManipulatorActivationFilter{button=MouseButton.LeftMouse});
        }
        protected override void RegisterCallbacksOnTarget(){
            target.RegisterCallback<PointerDownEvent>(Begin);
            target.RegisterCallback<PointerMoveEvent>(Move);
            target.RegisterCallback<PointerUpEvent>(End);
            target.RegisterCallback<PointerCancelEvent>(Cancel);
            target.RegisterCallback<PointerCaptureEvent>(Acquired);
            target.RegisterCallback<PointerCaptureOutEvent>(Released);
        }
        protected override void UnregisterCallbacksFromTarget(){
            target.UnregisterCallback<PointerDownEvent>(Begin);
            target.UnregisterCallback<PointerMoveEvent>(Move);
            target.UnregisterCallback<PointerUpEvent>(End);
            target.UnregisterCallback<PointerCancelEvent>(Cancel);
            target.UnregisterCallback<PointerCaptureEvent>(Acquired);
            target.UnregisterCallback<PointerCaptureOutEvent>(Released);
        }
        void Acquired(PointerCaptureEvent e){trial.enters++;}
        void Released(PointerCaptureOutEvent e){trial.exits++;}
        void Begin(PointerDownEvent e){
            if(trial.owner>=0||!CanStartManipulation(e))return;
            trial.starts++;trial.owner=e.pointerId;
            trial.original=target.resolvedStyle.translate;
            trial.origin=trial.board.WorldToLocal(e.position);
            target.CapturePointer(e.pointerId);
            trial.Observe(e);
            e.StopPropagation();
        }
        void Move(PointerMoveEvent e){
            if(trial.owner!=e.pointerId||!target.HasPointerCapture(e.pointerId))return;
            trial.moves++;
            trial.Observe(e);
            var delta=trial.board.WorldToLocal(e.position)-trial.origin;
            target.style.translate=new Translate(trial.original.x+delta.x,trial.original.y+delta.y);
        }
        void End(PointerUpEvent e){
            if(trial.owner!=e.pointerId||!CanStopManipulation(e))return;
            trial.ends++;
            trial.Observe(e);
            trial.dropped=trial.socket.worldBound.Contains(e.position);
            if(!trial.dropped)target.style.translate=new Translate(trial.original.x,trial.original.y);
            target.ReleasePointer(e.pointerId);
            trial.owner=-1;
        }
        void Cancel(PointerCancelEvent e){
            if(trial.owner!=e.pointerId)return;
            trial.cancels++;
            trial.Observe(e);
            target.style.translate=new Translate(trial.original.x,trial.original.y);
            target.ReleasePointer(e.pointerId);
            trial.owner=-1;
        }
    }
    void TraceDown(PointerDownEvent e){seenDown++;}
    void TraceBubble(PointerDownEvent e){bubbled++;}
    void Open(){
        var root=screen.rootVisualElement;
        board=new VisualElement{name="Board"};root.Add(board);Pin(board,16,10,300,160);
        socket=new VisualElement{name="Socket"};board.Add(socket);Pin(socket,178,42,64,64);
        token=new VisualElement{name="Token"};board.Add(token);Pin(token,18,42,64,64);
        socket.style.backgroundColor=Color.blue;
        token.style.backgroundColor=Color.green;
        board.RegisterCallback<PointerDownEvent>(TraceDown,TrickleDown.TrickleDown);
        board.RegisterCallback<PointerDownEvent>(TraceBubble);
        drag=new DragToken(this);
        token.AddManipulator(drag);
    }
    void Observe(IPointerEvent p){
        Add(p.pointerId);Add(p.pointerType==UnityEngine.UIElements.PointerType.touch);
        Add(p.isPrimary);Add(p.button);Add(p.pressedButtons);
        Add(p.position);Add(p.localPosition);Add(p.deltaPosition);
        Add(p.clickCount);Add(p.deltaTime);Add(p.pressure);
        Add(p.radius);Add(p.radiusVariance);Add(p.altitudeAngle);Add(p.azimuthAngle);
        Add(p.tilt);Add(p.twist);Add((int)p.penStatus);
        Add(p.tangentialPressure);Add(p.shiftKey);Add(p.altKey);
    }
    void Snapshot(){
        Add(phase);Add(starts);Add(moves);Add(ends);Add(cancels);Add(enters);Add(exits);
        Add(seenDown);Add(bubbled);Add(owner);Add(dropped);
        Add(CompatibilityPosition(token));Add(token.resolvedStyle.translate);Add(token.worldBound.center);
        Add(token.HasPointerCapture(PointerId.touchPointerIdBase));
        Add(token.HasPointerCapture(PointerId.touchPointerIdBase+1));
        Add(drag.target==token);
        Add(token.panel.Pick(token.worldBound.center)==token);
    }
    Touch Contact(int finger,TouchPhase state,int offset){
        return new Touch {
            fingerId=finger,phase=state,position=board.LocalToWorld(new Vector2(50+offset,74)),
            deltaPosition=state==TouchPhase.Moved?new Vector2(16,-2):Vector2.zero,
            tapCount=1,deltaTime=.015625f,pressure=3,maximumPossiblePressure=4,
            radius=6,radiusVariance=1.5f,altitudeAngle=.25f,azimuthAngle=.5f
        };
    }
    void Begin(int finger,int offset){
        using(var evt=PointerDownEvent.GetPooled(Contact(finger,TouchPhase.Began,offset),EventModifiers.None)){
            evt.target=token;
            board.SendEvent(evt);
        }
    }
    void Move(int finger,int offset){
        using(var evt=PointerMoveEvent.GetPooled(Contact(finger,TouchPhase.Moved,offset),EventModifiers.Shift)){
            board.SendEvent(evt);
        }
    }
    void End(int finger,int offset){
        using(var evt=PointerUpEvent.GetPooled(Contact(finger,TouchPhase.Ended,offset),EventModifiers.None)){
            board.SendEvent(evt);
        }
    }
    void OtherInputs(){
        var m=new Event {type=EventType.MouseDown,mousePosition=new Vector2(21,29),button=1,
            delta=new Vector2(3,-1),clickCount=2,modifiers=EventModifiers.Command};
        using(var e=PointerDownEvent.GetPooled(m)){
            Observe(e);
            using(var copy=PointerMoveEvent.GetPooled((IPointerEvent)e)){
                Observe(copy);Check(copy.target==null);
            }
        }
        m.type=EventType.MouseUp;
        using(var e=PointerUpEvent.GetPooled(m))Observe(e);
        using(var e=MouseMoveEvent.GetPooled(new Vector2(60,25),1,3,new Vector2(-2,1),EventModifiers.Shift)){
            using(var copy=MouseMoveEvent.GetPooled((IMouseEvent)e)){
                Add(copy.mousePosition);Add(copy.mouseDelta);Add(copy.button);Add(copy.clickCount);
                Add(copy.pressedButtons);Add(copy.shiftKey);
            }
        }
        m.type=EventType.ScrollWheel;
        using(var wheel=WheelEvent.GetPooled(m)){Add(wheel.delta);Add(wheel.mousePosition);}
        var pen=new PenData {contactType=PenEventType.PenDown,position=new Vector2(10,24),
            tilt=new Vector2(.5f,.25f),deltaPos=new Vector2(2,3),
            pressure=.75f,twist=.25f,penStatus=PenStatus.Barrel};
        using(var e=PointerDownEvent.GetPooled(pen,EventModifiers.Alt))Observe(e);
        pen.contactType=PenEventType.PenUp;pen.penStatus=PenStatus.None;
        using(var e=PointerUpEvent.GetPooled(pen,EventModifiers.None))Observe(e);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(tick++==0){Open();return;}
            if(tick%3!=0)return;
            Snapshot();
            switch(phase){
                case 0:Begin(0,0);break;
                case 1:Check(starts==1&&owner==PointerId.touchPointerIdBase);Move(0,78);break;
                case 2:Begin(1,78);Move(1,140);End(1,140);break;
                case 3:Check(starts==1&&moves==1&&ends==0);Move(0,160);break;
                case 4:End(0,160);break;
                case 5:Check(dropped&&ends==1&&owner<0);Begin(0,160);break;
                case 6:Move(0,20);break;
                case 7:
                    using(var e=PointerCancelEvent.GetPooled(Contact(0,TouchPhase.Canceled,20),EventModifiers.None))board.SendEvent(e);
                    break;
                case 8:Check(cancels==1&&owner<0);Begin(0,160);break;
                case 9:Move(0,320);End(0,320);break;
                case 10:Check(ends==2&&!dropped&&starts==3);token.RemoveManipulator(drag);break;
                case 11:Begin(0,160);End(0,160);break;
                case 12:Check(starts==3&&drag.target==null);token.AddManipulator(drag);OtherInputs();break;
                case 13:Check(enters==3&&exits==3);Finish();return;
            }
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
