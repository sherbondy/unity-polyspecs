using System;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Interactions;
using UnityEngine.XR.Interaction.Toolkit.Inputs.Interactions;

public sealed class ChargeInteraction : IInputInteraction<float>
{
    public float lead=.031f;
    public float finish=.031f;
    bool armed;
    public int resets;
    public void Process(ref InputInteractionContext context)
    {
        if(context.timerHasExpired){
            if(!context.isStarted||context.time<=context.startTime||context.ReadValue<float>()<.5f)
                throw new Exception("timer");
            if(armed)context.PerformedAndStayPerformed();
            else{
                armed=true;
                context.SetTimeout(finish);
            }
            return;
        }
        if(context.isWaiting){
            if(context.ControlIsActuated(.5f)&&context.ComputeMagnitude()>=.5f){
                if(context.action==null||context.control!=Gamepad.current.buttonSouth)
                    throw new Exception("trigger");
                context.Started();
                context.SetTotalTimeoutCompletionTime(lead+finish);
                context.SetTimeout(lead);
            }
        }else if(!context.ControlIsActuated(.5f))context.Canceled();
    }
    public void Reset(){armed=false;resets++;}
}

public struct TriggerPulseInteraction : IInputInteraction<float>
{
    public int pulses;
    public float target;
    void IInputInteraction.Process(ref InputInteractionContext context)
    {
        if(!context.ControlIsActuated()){
            if(context.isStarted)context.Canceled();
            return;
        }
        if(context.isWaiting)context.Started();
        if(pulses==0){
            bool rejected=false;
            try{context.ReadValue<Vector2>();}
            catch(InvalidOperationException){rejected=true;}
            if(!rejected)throw new Exception("value type");
        }
        pulses++;
        if(context.ReadValue<float>()>=target)context.Performed();
        else context.PerformedAndStayStarted();
    }
    void IInputInteraction.Reset(){pulses=0;}
}

public sealed class InteractionQueueTrial : MonoBehaviour
{
    [NonSerialized] public float[] samples;
    public int checks,count,step;
    public bool complete;
    public string failure;
    InputAction charge,chain,tap,pulse,alias;
    int began,finished,stopped,which;
    InputAction press,release,slow,multi,mixed,analog;
    int plainBegan,plainPerformed,plainCanceled;
    InputAction locked,reenter,leave,free,sweep;
    int northBegan,northPerformed,northCanceled,northSectors;
    float previousPoint;
    bool invalid;
    ChargeInteraction first;
    void Check(bool ok,string note){
        if(!ok)throw new InvalidOperationException(note);
        checks++;
    }
    void Add(float n){samples[count++]=n;}
    void Callback(InputAction.CallbackContext e)
    {
        if(e.started)began++;
        if(e.performed)finished++;
        if(e.canceled)stopped++;
        int type=e.interaction is ChargeInteraction?1:e.interaction is TapInteraction?2:
            e.interaction is HoldInteraction?3:e.interaction is TriggerPulseInteraction?4:0;
        if(type==0||e.action==null||e.control==null||e.duration<-.00001)invalid=true;
        if(e.action==charge&&e.interaction is ChargeInteraction active){
            if(first!=null&&active!=first)invalid=true;
            first=active;
        }
        if(e.interaction is TriggerPulseInteraction counter&&e.performed){
            int expected=e.ReadValue<float>()>=.9f?3:e.ReadValue<float>()>.5f?2:1;
            if(counter.target!=.9f||counter.pulses!=expected)invalid=true;
        }
        if(e.action==chain)which=type;
    }
    void Subscribe(InputAction a){
        a.started+=Callback;a.performed+=Callback;a.canceled+=Callback;a.Enable();
    }
    void Ordinary(InputAction.CallbackContext e){
        if(e.interaction==null||e.control==null||e.duration<-.00001)invalid=true;
        if(e.started)plainBegan++;
        if(e.performed)plainPerformed++;
        if(e.canceled)plainCanceled++;
    }
    InputAction Builtin(string interactions,string control="<Gamepad>/buttonSouth"){
        var result=new InputAction("Button",InputActionType.Button);
        result.AddBinding(control).WithInteractions(interactions);
        result.started+=Ordinary;
        result.performed+=Ordinary;
        result.canceled+=Ordinary;
        result.Enable();
        return result;
    }
    void Turn(InputAction.CallbackContext e){
        if(e.control!=Gamepad.current.leftStick||e.duration<-.00001)invalid=true;
        if(e.interaction is SectorInteraction)northSectors++;
        else if(!(e.interaction is TapInteraction))invalid=true;
        if(e.started)northBegan++;
        if(e.performed)northPerformed++;
        if(e.canceled)northCanceled++;
    }
    InputAction Sector(string interactions){
        var a=new InputAction("Turn",InputActionType.Value,"<Gamepad>/leftStick",interactions);
        a.started+=Turn;
        a.performed+=Turn;
        a.canceled+=Turn;
        a.Enable();
        return a;
    }
    void Direction(InputAction a){
        var v=a.ReadValue<Vector2>();
        Add((int)a.phase);
        Add(v.x);Add(v.y);
        Add(a.IsPressed()?1:0);
        Add(a.WasPerformedThisFrame()?1:0);
        Add(a.WasCompletedThisFrame()?1:0);
        Add(a.WasPressedThisFrame()?1:0);
        Add(a.WasReleasedThisFrame()?1:0);
    }
    public void Configure()
    {
        if(samples!=null)return;
        samples=new float[5400];
        InputSystem.RegisterInteraction<ChargeInteraction>();
        InputSystem.RegisterInteraction(typeof(ChargeInteraction),"TwoStage");
        InputSystem.RegisterInteraction<TriggerPulseInteraction>();
        Check(InputSystem.TryGetInteraction("cHarge")==typeof(ChargeInteraction),"registered");
        Check(InputSystem.TryGetInteraction("twostage")==typeof(ChargeInteraction),"alias");
        Check(InputSystem.TryGetInteraction("unknown")==null,"unknown");
        Check(InputSystem.TryGetInteraction("Hold")==typeof(HoldInteraction),"hold");
        Check(InputSystem.ListInteractions().Contains("TriggerPulse"),"listing");
        charge=new InputAction("charge",InputActionType.Button);
        charge.AddBinding("<Gamepad>/buttonSouth").WithInteraction<ChargeInteraction>();
        alias=new InputAction("alias",InputActionType.Button,"<Gamepad>/buttonSouth","TwoStage(lead=0.051,finish=0.011)");
        chain=new InputAction("chain",InputActionType.Button,"<Gamepad>/buttonSouth","tap(duration=0.029),hold(duration=0.054)");
        tap=new InputAction("tap",InputActionType.Button,"<Gamepad>/buttonSouth","tap(duration=0.029),charge");
        pulse=new InputAction("pulse",InputActionType.Value,"<Gamepad>/rightTrigger","TriggerPulse(target=0.9)");
        var trigger=Gamepad.current.rightTrigger;
        previousPoint=trigger.pressPoint;
        trigger.pressPoint=.8f;
        Check(trigger.pressPointOrDefault==.8f&&trigger.IsValueConsideredPressed(.8f)&&
            !trigger.IsValueConsideredPressed(.75f),"control threshold");
        press=Builtin("press(behavior=2)");
        release=Builtin("press(behavior=1)");
        slow=Builtin("slowTap(duration=0.051)");
        multi=Builtin("multiTap(tapCount=2,tapTime=0.175,tapDelay=0.075)");
        mixed=Builtin("tap(duration=0.045),slowTap(duration=0.075)");
        analog=Builtin("press(pressPoint=0.7)","<Gamepad>/rightTrigger");
        InputSystem.RegisterInteraction<SectorInteraction>();
        locked=Sector("sector(directions=1,sweepBehavior=0)");
        reenter=Sector("sector(directions=1,sweepBehavior=1)");
        leave=Sector("sector(directions=1,sweepBehavior=2)");
        free=Sector("sector(directions=1,sweepBehavior=3)");
        sweep=Sector("tap(duration=0.029),sector(directions=1,sweepBehavior=3)");
        Subscribe(charge);
        Subscribe(chain);
        Subscribe(tap);
        Subscribe(pulse);
        Subscribe(alias);
        Check(Mathf.Abs(alias.GetParameterValue("TwoStage:lead").Value.ToSingle()-.051f)<1e-6f,"parameter");
    }
    void Record(InputAction a){
        Add((int)a.phase);
        Add(a.ReadValue<float>());
        Add(a.IsPressed()?1:0);
        Add(a.WasPerformedThisFrame()?1:0);
        Add(a.WasCompletedThisFrame()?1:0);
        Add(a.WasPressedThisFrame()?1:0);
        Add(a.WasReleasedThisFrame()?1:0);
        Add(a.GetTimeoutCompletionPercentage());
    }
    public void Observe()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            Configure();
            Check(!invalid,"callback");
            Record(charge);Record(chain);Record(tap);Record(pulse);Record(alias);
            Add(began);Add(finished);Add(stopped);Add(which);
            Add(first==null?0:first.resets);
            Record(press);Record(release);Record(slow);
            Record(multi);Record(mixed);Record(analog);
            Add(plainBegan);Add(plainPerformed);Add(plainCanceled);
            var trigger=Gamepad.current.rightTrigger;
            Add(trigger.isPressed?1:0);Add(trigger.IsPressed()?1:0);
            Add(trigger.wasPressedThisFrame?1:0);Add(trigger.wasReleasedThisFrame?1:0);
            Direction(locked);Direction(reenter);Direction(leave);
            Direction(free);Direction(sweep);
            Add(northBegan);Add(northPerformed);Add(northCanceled);Add(northSectors);
            step++;
            if(step==36){
                Check(first!=null&&first.resets>=3,"reset");
                Check(began>=10&&finished>=6&&stopped>=6,"callbacks");
                Check(plainBegan>12&&plainPerformed>9&&plainCanceled>10,"built-in callbacks");
                Check(northPerformed>=5&&northSectors>=7,"sector callbacks");
                complete=true;
            }
        }catch(Exception e){failure=e.Message;}
    }
    void Update()=>Observe();
    void OnDestroy(){
        charge?.Dispose();chain?.Dispose();tap?.Dispose();pulse?.Dispose();alias?.Dispose();
        if(samples!=null&&Gamepad.current!=null)Gamepad.current.rightTrigger.pressPoint=previousPoint;
        locked?.Dispose();reenter?.Dispose();leave?.Dispose();free?.Dispose();sweep?.Dispose();
        press?.Dispose();release?.Dispose();slow?.Dispose();multi?.Dispose();mixed?.Dispose();analog?.Dispose();
    }
}
