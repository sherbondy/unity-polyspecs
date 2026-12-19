using System;
using System.Linq;
using System.Linq.Expressions;
using UnityEngine.InputSystem.Processors;
using UnityEngine.InputSystem.Composites;
using UnityEngine.InputSystem.Interactions;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Utilities;

// Run the same C# survey in Unity and inside the signed project. All values
// come from live binding instances rather than a parse of the original JSON.
public sealed class InputValueProbe : MonoBehaviour
{
    public string values;
    public int checks;
    public bool finished;

    void Start() => Inspect();

    void Record(PrimitiveValue value)
    {
        values += ((int)value.type).ToString() + "=" + value.ToString() + "|";
        checks++;
    }

    void Parameter(InputAction action, string key, int index)
    {
        var result=action.GetParameterValue(key,index);
        Record(result.GetValueOrDefault());
    }

    public void Inspect()
    {
        values="";
        checks=0;
        Record(false);
        Record('B');
        Record((sbyte)-127);
        Record((byte)247);
        Record((short)-1034);
        Record((ushort)58000);
        Record(-9876543);
        Record(4000000000u);
        Record(long.MinValue);
        Record(ulong.MaxValue);
        Record(-0.625f);
        Record(2.375d);
        Record(PrimitiveValue.FromString("0x8000000000000009"));
        Record(PrimitiveValue.FromString("1.25e2"));
        Record(PrimitiveValue.FromObject((object)1.5f));
        Record(PrimitiveValue.FromInt16(-32767).ConvertTo(TypeCode.UInt16));
        Record(PrimitiveValue.FromInt32(65).ToChar());
        Record(PrimitiveValue.FromSingle(-2.75f).ToInt32());
        Record(PrimitiveValue.FromDouble(0.0d).ToBoolean());
        Record(PrimitiveValue.FromDouble(7.0d)==PrimitiveValue.FromSingle(7.0f));
        Record(PrimitiveValue.From(InputActionType.Value));
        Record(InputSystem.IsFirstLayoutBasedOnSecond("DualShockGamepad","Gamepad"));
        Record(InputSystem.IsFirstLayoutBasedOnSecond("Gamepad","keyboard"));
        Record(InputSystem.GetNameOfBaseLayout("Mouse")=="Pointer");
        Record(InputSystem.ListLayouts().Contains("Gamepad"));
        Record(InputSystem.ListLayoutsBasedOn("Gamepad").Contains("DualShockGamepad"));
        var asset=ScriptableObject.CreateInstance<InputActionAsset>();
        var map=asset.AddActionMap("Flight");
        var lift=map.AddAction("Lift",InputActionType.Value);
        lift.AddBinding("<Keyboard>/w",processors:"scale(factor=1.5)",interactions:"hold(duration=0.5)",groups:"Main;Desktop");
        lift.AddBinding("<Keyboard>/s",processors:"scale(factor=2)",interactions:"hold(duration=0.75)",groups:"Desktop");
        var glide=map.AddAction("Glide",InputActionType.Value);
        glide.AddBinding("<Keyboard>/e",processors:"scale",interactions:"tap",groups:"Desktop");
        glide.AddBinding("<Keyboard>/q",processors:"scale",interactions:"tap",groups:"Alternate");
        var turn=map.AddAction("Turn",InputActionType.Value,processors:"invertVector2(invertX=false)");
        turn.AddCompositeBinding("2DVector").With("Right","<Keyboard>/d").With("Left","<Keyboard>/a");
        Parameter(lift,"scale:factor",0);
        Parameter(lift,"factor",1);
        Parameter(lift,"hold:duration",1);
        Parameter(lift,"hold:pressPoint",1);
        Parameter(lift,"scale:missing",0);
        asset.ApplyParameterOverride("factor",3f);
        Parameter(glide,"factor",1);
        map.ApplyParameterOverride("scale:factor",4f,InputBinding.MaskByGroup("Desktop"));
        Parameter(glide,"factor",0);
        Parameter(glide,"factor",1);
        lift.ApplyParameterOverride("Scale:factor",5f,InputBinding.MaskByGroup("Main"));
        Parameter(lift,"factor",0);
        Parameter(lift,"factor",1);
        asset.ApplyParameterOverride("scale:factor",8f,new InputBinding("<Keyboard>/w"));
        Parameter(lift,"factor",0);
        lift.ApplyParameterOverride("scale:factor",-3f,new InputBinding("<Keyboard>/w"));
        Parameter(lift,"factor",0);
        lift.ApplyParameterOverride("hold:duration",0.25f,1);
        Parameter(lift,"duration",0);
        Parameter(lift,"duration",1);
        lift.ApplyBindingOverride(0,"<Keyboard>/p");
        Parameter(lift,"factor",0);
        Parameter(lift,"factor",1);
        Record(lift.bindings[0].effectivePath=="<Keyboard>/p");
        asset.RemoveAllBindingOverrides();
        Record(lift.bindings[0].effectivePath=="<Keyboard>/w");
        Parameter(lift,"factor",0);
        Parameter(turn,"invertVector2:invertX",0);
        Parameter(turn,"invertVector2:invertY",0);
        Parameter(turn,"2DVector:mode",0);
        turn.ApplyParameterOverride("2DVector:mode",2);
        turn.ApplyParameterOverride("invertVector2:invertY",false);
        Parameter(turn,"invertVector2:invertY",0);
        Parameter(turn,"2DVector:mode",0);
        Expression<Func<ScaleProcessor,float>> factor = p => p.factor;
        var member=(MemberExpression)factor.Body;
        var field=(System.Reflection.FieldInfo)member.Member;
        Record((int)member.NodeType);
        Record(member.Type==typeof(float));
        Record(member.Expression==factor.Parameters[0]);
        Record(factor.Parameters[0].Name=="p");
        Record(factor.ReturnType==typeof(float));
        Record(field.Name=="factor");
        Record(field==System.Reflection.FieldInfo.GetFieldFromHandle(field.FieldHandle));
        Record(lift.GetParameterValue(factor,InputBinding.MaskByGroup("Main")).Value);
        Record(lift.GetParameterValue<ScaleProcessor,double>(p=>p.factor).Value);
        Record(lift.GetParameterValue<TapInteraction,float>(t=>t.duration).HasValue);
        Record(glide.GetParameterValue<TapInteraction,float>(t=>t.duration).HasValue);
        asset.ApplyParameterOverride<ScaleProcessor,float>(p=>p.factor,7.5f,InputBinding.MaskByGroup("Alternate"));
        Record(glide.GetParameterValue(factor,InputBinding.MaskByGroup("Alternate")).Value);
        map.ApplyParameterOverride<HoldInteraction,float>(h=>h.duration,0.125f,InputBinding.MaskByGroup("Main"));
        Record(lift.GetParameterValue<HoldInteraction,float>(h=>h.duration).Value);
        Record(lift.GetParameterValue<HoldInteraction,float>(h=>h.duration,InputBinding.MaskByGroup("Desktop")).Value);
        turn.ApplyParameterOverride<InvertVector2Processor,bool>(p=>p.invertY,true);
        Record(turn.GetParameterValue<InvertVector2Processor,bool>(p=>p.invertY).Value);
        Record(turn.GetParameterValue<InvertVector2Processor,bool>(p=>p.invertX).Value);
        turn.ApplyParameterOverride<Vector2Composite,Vector2Composite.Mode>(v=>v.mode,Vector2Composite.Mode.Digital);
        Record((int)turn.GetParameterValue<Vector2Composite,Vector2Composite.Mode>(v=>v.mode).Value);
        glide.ApplyParameterOverride(factor,-3.25f);
        Record(glide.GetParameterValue(factor).Value);
        Record(glide.GetParameterValue<ScaleProcessor,int>(p=>(int)p.factor).Value);
        Record(lift.GetParameterValue(factor,new InputBinding("<Keyboard>/s")).Value);
        if(Application.isPlaying)Destroy(asset);
        else DestroyImmediate(asset);
        finished=true;
    }
}
