using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Layouts;

public struct LowerDrive : IComparer<float>
{
    public int Compare(float x,float y)=>y.CompareTo(x);
}

public abstract class DriveCompositeBase : InputBindingComposite<Vector2>
{
    [InputControl(layout="Axis")] public int power;
    [InputControl(layout="Button")] public int assist;
    public float gain=1;
    protected int channels;
    protected override void FinishSetup(ref InputBindingCompositeContext context)
    {
        base.FinishSetup(ref context);
        channels=0;
        foreach(var part in context.controls){
            if(part.control!=null&&part.part==power)channels++;
        }
    }
}

public sealed class DualDriveComposite : DriveCompositeBase
{
    [InputControl(layout="Axis")] public int brake;
    [InputControl(layout="Button")] public int optional;
    public bool reverse;
    public override Vector2 ReadValue(ref InputBindingCompositeContext context)
    {
        float high=context.ReadValue<float>(power,out var primary);
        float low=context.ReadValue<float,LowerDrive>(power,out var secondary);
        float trim=context.ReadValue<float>(brake);
        float sign=reverse?-1:1;
        if(context.ReadValueAsButton(assist))high*=2;
        var pad=Gamepad.current;
        float adjustment=primary==pad.rightTrigger?1:0;
        if(secondary==pad.leftTrigger)adjustment+=2;
        var boxed=context.ReadValueAsObject(power);
        if(boxed is float f)adjustment+=4*f;
        if(context.EvaluateMagnitude(optional)!=float.MinValue||context.GetPressTime(optional)!=-1||
            context.ReadValue<float>(optional,out var unbound)!=0||unbound!=null||context.ReadValueAsObject(optional)!=null)
            throw new InvalidOperationException("Unbound part");
        return new Vector2((high-trim)*gain*sign,low+channels+adjustment);
    }
    public override float EvaluateMagnitude(ref InputBindingCompositeContext context)
    {
        return Mathf.Max(context.EvaluateMagnitude(power),context.EvaluateMagnitude(brake));
    }
}

public sealed class CompositeBindingsTrial : MonoBehaviour
{
    [NonSerialized] public float[] samples;
    public int checks,count,step;
    public bool complete;
    public string failure;
    InputAction drive,reverse;
    int previous=-1;
    int performed;
    bool callbackFailed;
    void Performed(InputAction.CallbackContext e)
    {
        performed++;
        if(!e.performed||e.valueType!=typeof(Vector2)||e.valueSizeInBytes!=8||
            !(e.ReadValueAsObject() is Vector2 value)||e.ReadValue<Vector2>()!=value)callbackFailed=true;
    }
    void Check(bool value,string message)
    {
        if(!value)throw new InvalidOperationException(message);
        checks++;
    }
    void Add(float value){samples[count++]=value;}
    static InputAction Bind(string path)
    {
        var action=new InputAction("Drive");
        action.AddCompositeBinding(path)
            .With("PoWer","<Gamepad>/leftTrigger")
            .With("power","<Gamepad>/rightTrigger")
            .With("assist","<Gamepad>/buttonSouth")
            .With("brake","<Gamepad>/buttonEast",processors:"scale(factor=0.5)");
        action.Enable();
        return action;
    }
    public void Configure()
    {
        if(samples!=null)return;
        samples=new float[512];
        InputSystem.RegisterBindingComposite<DualDriveComposite>();
        InputSystem.RegisterBindingComposite(typeof(DualDriveComposite),"transmission");
        Check(InputSystem.TryGetBindingComposite("duALdrive")==typeof(DualDriveComposite),"registration");
        Check(InputSystem.TryGetBindingComposite("Transmission")==typeof(DualDriveComposite),"alias");
        Check(InputSystem.TryGetBindingComposite("not-a-drive")==null,"unknown name");
        Check(InputSystem.TryGetBindingComposite("Dpad")==InputSystem.TryGetBindingComposite("2DVector"),"built-in alias");
        Check(InputBindingComposite.GetExpectedControlLayoutName("DualDrive","POWER")=="Axis","power layout");
        Check(InputBindingComposite.GetExpectedControlLayoutName("Transmission","assist")=="Button","button layout");
        Check(InputBindingComposite.GetExpectedControlLayoutName("Transmission","missing")==null,"missing field");
        var item=new DualDriveComposite();
        Check(item.valueType==typeof(Vector2)&&item.valueSizeInBytes==8,"value type");
        var part=new InputBindingCompositeContext.PartBinding {part=3,control=Gamepad.current.leftTrigger};
        Check(part.part==3&&part.control==Gamepad.current.leftTrigger,"part");
        drive=Bind("DualDrive(gain=1.5)");
        drive.performed+=Performed;
        reverse=Bind("Transmission(gain=2,reverse=true)");
        Check(drive.controls.Count==4&&reverse.controls.Count==4,"controls");
        Check(drive.GetParameterValue("DualDrive:gain").Value.ToSingle()==1.5f,"gain");
        Check(reverse.GetParameterValue("transmission:reverse").Value.ToBoolean(),"reverse");
    }
    public void Observe()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        try{
            Configure();
            var pad=Gamepad.current;
            if(pad==null)return;
            int mask=(pad.leftTrigger.isPressed?1:0)|(pad.rightTrigger.isPressed?2:0)|
                (pad.buttonSouth.isPressed?4:0)|(pad.buttonEast.isPressed?8:0);
            if(previous==mask)return;
            previous=mask;
            float l=pad.leftTrigger.ReadValue(),r=pad.rightTrigger.ReadValue();
            var v=drive.ReadValue<Vector2>();
            var w=reverse.ReadValue<Vector2>();
            Add(mask);Add(l);Add(r);Add(v.x);Add(v.y);Add(w.x);Add(w.y);
            Add((int)drive.phase);Add((int)reverse.phase);
            Check(drive.phase==reverse.phase,"phase");
            bool active=(mask&11)!=0;
            Check(active==drive.inProgress,"activity");
            Check(drive.activeValueType==(active?typeof(Vector2):null),"active type");
            object current=drive.ReadValueAsObject();
            Check(active?current is Vector2 asVector&&asVector==v:current==null,"boxed composite");
            object trigger=pad.leftTrigger.ReadValueAsObject();
            Check(trigger is float asFloat&&asFloat==l,"boxed control");
            float power=Mathf.Max(l,r)*((mask&4)!=0?2:1)-((mask&8)!=0?.5f:0);
            float encoded=active?Mathf.Min(l,r)+2+(r>l?1:0)+(l<=r?2:0)+4*Mathf.Max(l,r):0;
            Check(v.x==power*(step<8?1.5f:.75f)&&w.x==power*-2,"processed value");
            Check(v.y==encoded&&w.y==encoded,"control selection");
            step++;
            if(step==8){
                drive.ApplyParameterOverride("DualDrive:gain",.75f);
                Check(drive.GetParameterValue("DualDrive:gain").Value.ToSingle()==.75f,"edited gain");
            }
            if(step==17){
                Check(performed>1&&!callbackFailed,"callback context");
                drive.performed-=Performed;
                drive.Disable();reverse.Disable();
                Check(!drive.enabled&&!reverse.enabled,"disabled");
                complete=true;
            }
        }catch(Exception ex){failure=ex.Message;}
    }
    void Update()=>Observe();
    void OnDestroy(){drive?.Dispose();reverse?.Dispose();}
}
