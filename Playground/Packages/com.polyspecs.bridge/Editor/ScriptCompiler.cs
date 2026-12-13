using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;
using System.Text;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    // Reads only method bodies reachable from scene callbacks. No assemblies,
    // reflection metadata, dynamic code loader or Unity player are sent to Lens.
    internal sealed partial class ScriptCompiler
    {
        static readonly string[] Hooks = {
            "Awake","OnEnable","Start","FixedUpdate","Update","LateUpdate","OnDisable","OnDestroy","OnMouseDown","OnMouseUp",
            "OnTriggerEnter","OnTriggerExit","OnTriggerStay","OnCollisionEnter","OnCollisionExit","OnCollisionStay",
            "OnTriggerEnter2D","OnTriggerExit2D","OnTriggerStay2D","OnCollisionEnter2D","OnCollisionExit2D","OnCollisionStay2D",
            "OnApplicationPause","OnApplicationFocus","OnLensTap","OnLensMessage"
        };
        static readonly Dictionary<short,OpCode> Ops=typeof(OpCodes).GetFields(BindingFlags.Public|BindingFlags.Static)
            .Where(f=>f.FieldType==typeof(OpCode)).Select(f=>(OpCode)f.GetValue(null)).ToDictionary(o=>o.Value);
        readonly Dictionary<string,string> bindings=JsonConvert.DeserializeObject<Dictionary<string,string>>(Source("bindings.json"));
        readonly List<MethodBase> methods=new List<MethodBase>();
        readonly Dictionary<MethodBase,int> ids=new Dictionary<MethodBase,int>();
        readonly HashSet<Assembly> scripts=new HashSet<Assembly>();
        readonly BuildReport report;
        internal bool UsesFingerShapes {get;private set;}
        internal bool UsesHands {get;private set;}
        internal bool UsesAnimator {get;private set;}
        internal bool UsesInput {get;private set;}
        internal readonly JObject initializers=new JObject();
        internal readonly JObject staticFields=new JObject();
        internal readonly JObject types=new JObject();
        internal readonly JArray symbols=new JArray();
        internal ScriptCompiler(BuildReport report){ this.report=report; }
        int Id(MethodBase m)
        {
            if(ids.TryGetValue(m,out var index)) return index;
            if(methods.Count>=4096) throw new NotSupportedException("More than 4096 reachable methods. Split this Lens into smaller scenes.");
            ids.Add(m,methods.Count);
            methods.Add(m);
            symbols.Add(TypeKey(m.DeclaringType)+"."+m.Name);
            return methods.Count-1;
        }
        internal void Register(Type t)
        {
            scripts.Add(t.Assembly);
            var name=TypeKey(t);
            if(types[name]!=null)return;
            var hooks=new JObject();
            types[name]=hooks;
            for(var c=t;c!=null && c!=typeof(MonoBehaviour)&&c!=typeof(ScriptableObject);c=c.BaseType)
                foreach(var m in c.GetMethods(BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.DeclaredOnly)
                    .Where(m=>Hooks.Contains(m.Name)).OrderBy(m=>m.MetadataToken))
                    if(hooks[m.Name]==null) hooks[m.Name]=Id(m);
            // EventSystem dispatch is interface-based. Avoid matching unrelated
            // methods by name and support explicit implementations.
            foreach(var contract in t.GetInterfaces())
            {
                if(contract.Namespace!="UnityEngine.EventSystems")continue;
                var map=t.GetInterfaceMap(contract);
                for(int i=0;i<map.InterfaceMethods.Length;i++){
                    var method=map.InterfaceMethods[i];
                    var args=method.GetParameters();
                    if(args.Length==1&&(args[0].ParameterType==typeof(UnityEngine.EventSystems.PointerEventData)||
                        args[0].ParameterType==typeof(UnityEngine.EventSystems.BaseEventData)||
                        args[0].ParameterType==typeof(UnityEngine.EventSystems.AxisEventData)))
                        hooks[method.Name]=Id(map.TargetMethods[i]);
                }
            }
            EnsureInitializer(t);
        }
        internal int RegisterCallback(MethodInfo m)
        {
            Register(m.DeclaringType);
            return Id(m);
        }
        internal bool RegisterAction(Type type,string name,out int id)
        {
            id=-1;
            if(string.IsNullOrEmpty(name))return false;
            var m=type.GetMethod(name,BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic,null,Type.EmptyTypes,null);
            if(m==null||m.ReturnType!=typeof(void))return false;
            Register(type);
            id=Id(m);
            return true;
        }
        void EnsureInitializer(Type t)
        {
            if(t.TypeInitializer!=null && initializers[TypeKey(t)]==null) initializers[TypeKey(t)]=Id(t.TypeInitializer);
        }
        internal string Compile()
        {
            var output=new StringBuilder("[");
            for(int i=0;i<methods.Count;i++)
            {
                var method=methods[i];
                if(i>0)output.Append(",\n");
                try { output.Append(CompileMethod(method)); }
                catch(Exception ex)
                {
                    report.Error("PS210",method.ToString(),TypeKey(method.DeclaringType)+": "+ex.Message);
                    output.Append("null");
                }
            }
            report.methods=methods.Count;
            return output.Append("]").ToString();
        }

        sealed class Instruction
        {
            public int offset;
            public string code;
            public OpCode opcode;
            public NumberKind input;
            public object operand;
        }
        static List<Instruction> Read(MethodBase m,MethodBody body)
        {
            using var r=new BinaryReader(new MemoryStream(body.GetILAsByteArray()));
            var list=new List<Instruction>();
            var context=m.DeclaringType.GetGenericArguments();
            var args=m.IsGenericMethod?m.GetGenericArguments():Type.EmptyTypes;
            int Pc()=>(int)r.BaseStream.Position;
            while(Pc()<r.BaseStream.Length)
            {
                var ins=new Instruction{offset=Pc()};
                short value=r.ReadByte();
                if(value==0xfe)value=unchecked((short)(0xfe00|r.ReadByte()));
                var op=Ops[value]; ins.code=op.Name;ins.opcode=op;
                object x=null;
                switch(op.OperandType)
                {
                    case OperandType.InlineNone: break;
                    case OperandType.InlineI:x=r.ReadInt32();break;
                    case OperandType.ShortInlineI:x=(int)r.ReadSByte();break;
                    case OperandType.InlineI8: x=r.ReadInt64();break;
                    case OperandType.ShortInlineR:x=r.ReadSingle();break;
                    case OperandType.InlineR:x=r.ReadDouble();break;
                    case OperandType.ShortInlineVar:x=(int)r.ReadByte();break;
                    case OperandType.InlineVar:x=(int)r.ReadUInt16();break;
                    case OperandType.InlineString:x=m.Module.ResolveString(r.ReadInt32());break;
                    case OperandType.InlineMethod:x=m.Module.ResolveMethod(r.ReadInt32(),context,args);break;
                    case OperandType.InlineField:x=m.Module.ResolveField(r.ReadInt32(),context,args);break;
                    case OperandType.InlineType:x=m.Module.ResolveType(r.ReadInt32(),context,args);break;
                    case OperandType.InlineTok:x=m.Module.ResolveMember(r.ReadInt32(),context,args);break;
                    case OperandType.ShortInlineBrTarget:x=r.ReadSByte()+Pc();break;
                    case OperandType.InlineBrTarget:x=r.ReadInt32()+Pc();break;
                    case OperandType.InlineSwitch:
                        var n=r.ReadInt32();
                        var start=Pc()+n*4;
                        x=Enumerable.Range(0,n).Select(_=>start+r.ReadInt32()).ToArray();
                        break;
                    default:throw new NotSupportedException("Unsupported operand for "+op.Name);
                }
                if(ins.code.EndsWith(".s",StringComparison.Ordinal))ins.code=ins.code.Substring(0,ins.code.Length-2);
                ins.operand=x; list.Add(ins);
            }
            return list;
        }
        static string Default(Type t)
        {
            if(!t.IsValueType)return "null";
            return t.IsPrimitive||t.IsEnum?"0":"R.zero("+Quote(TypeKey(t))+")";
        }
        static string Constant(object value)
        {
            if(value is float fp&&float.IsInfinity(fp))return fp>0?"Infinity":"-Infinity";
            if(value is double dp&&double.IsInfinity(dp))return dp>0?"Infinity":"-Infinity";
            if(value is float f)return float.IsFinite(f)?f.ToString("R",CultureInfo.InvariantCulture):throw new NotSupportedException("Non-finite float");
            if(value is double d)return double.IsFinite(d)?d.ToString("R",CultureInfo.InvariantCulture):throw new NotSupportedException("Non-finite double");
            if(value is long v && (v>9007199254740991L || v< -9007199254740991L))throw new NotSupportedException("Integer outside JS safe range");
            return Convert.ToString(value,CultureInfo.InvariantCulture);
        }
        static readonly Dictionary<string,string> Binary=new Dictionary<string,string> {
            {"add","+"},{"sub","-"},{"mul","*"},{"div","/"},{"div.un","/"},{"rem","%"},{"rem.un","%"},
            {"and","&"},{"or","|"},{"xor","^"},{"shl","<<"},{"shr",">>"},{"shr.un",">>>"},
            {"ceq","==="},{"clt","<"},{"clt.un","<"},{"cgt",">"},{"cgt.un",">"},
            {"beq","==="},{"bne.un","!=="},{"bgt",">"},{"bgt.un",">"},{"bge",">="},{"bge.un",">="},
            {"ble","<="},{"ble.un","<="},{"blt","<"},{"blt.un","<"}
        };
        string CompileMethod(MethodBase method)
        {
            var body=method.GetMethodBody()??throw new NotSupportedException("No managed method body");
            var il=Read(method,body);
            // A compiler-generated foreach over List<T> ends with an empty
            // Enumerator.Dispose(). Recognize only this exact no-op finally.
            // General exception handling and user disposals must still fail closed.
            foreach(var clause in body.ExceptionHandlingClauses)
            {
                var handler=il.Where(i=>i.offset>=clause.HandlerOffset&&i.offset<clause.HandlerOffset+clause.HandlerLength).ToArray();
                var ops=handler.Where(i=>i.code!="nop").ToArray();
                var allowed=clause.Flags==ExceptionHandlingClauseOptions.Finally&&
                    ops.Length==4&&ops[0].code=="ldloca"&&ops[1].code=="constrained."&&
                    ops[1].operand is Type enumerator&&enumerator.IsGenericType&&
                    enumerator.GetGenericTypeDefinition()==typeof(List<>.Enumerator)&&
                    body.LocalVariables[Convert.ToInt32(ops[0].operand)].LocalType==enumerator&&
                    ops[2].code=="callvirt"&&ops[2].operand is MethodBase dispose&&
                    dispose.DeclaringType==typeof(IDisposable)&&dispose.Name=="Dispose"&&ops[3].code=="endfinally";
                if(!allowed)throw new NotSupportedException("Only List<T> foreach disposal is supported. Use an indexed loop or remove custom exception handlers.");
                foreach(var op in handler)op.code="nop";
            }
            foreach(var op in il.Where(i=>i.code=="leave"))
            {
                op.code="br";
                op.opcode=OpCodes.Br;
            }
            TraceTypes(il,method,body);
            var targets=new HashSet<int>{0};
            foreach(var i in il) {
                if(i.code.StartsWith("br",StringComparison.Ordinal)||i.code.StartsWith("b",StringComparison.Ordinal)&&Binary.ContainsKey(i.code))targets.Add((int)i.operand);
                if(i.code=="switch")foreach(int j in (int[])i.operand)targets.Add(j);
            }
            var sb=new StringBuilder("function(R,a){var s=[],l=["+string.Join(",",body.LocalVariables.Select(v=>Default(v.LocalType)))+"],x,y,z,p=0;for(;;){R.step();switch(p){");
            void Emit(string src)=>sb.Append(src);
            void Push(string value)=>Emit("s.push("+value+");");
            for(int index=0;index<il.Count;index++)
            {
                var i=il[index];
                var op=i.code;
                var v=i.operand;
                if(targets.Contains(i.offset))Emit("case "+i.offset+":");
                if(op=="nop"||op=="readonly."||op=="constrained."||op=="volatile.")continue;
                if(op.StartsWith("ldc.",StringComparison.Ordinal))
                {
                    Push(v!=null?Constant(v):op.EndsWith("m1",StringComparison.Ordinal)?"-1":op.Substring(op.LastIndexOf('.')+1));
                    continue;
                }
                if(op.StartsWith("ldloc",StringComparison.Ordinal)||op.StartsWith("stloc",StringComparison.Ordinal)||
                   op.StartsWith("ldarg",StringComparison.Ordinal)||op.StartsWith("starg",StringComparison.Ordinal))
                {
                    string storage=op.Contains("arg")?"a":"l";
                    string n=v==null?op.Substring(op.Length-1):v.ToString();
                    if(op.StartsWith("st",StringComparison.Ordinal))Emit(storage+"["+n+"]=R.val(s.pop());");
                    else if(op.EndsWith("a",StringComparison.Ordinal))Push("R.ref("+storage+","+n+")");
                    else Push("R.val("+storage+"["+n+"])");
                    continue;
                }
                if(Binary.TryGetValue(op,out string token))
                {
                    Emit("y=s.pop();x=s.pop();");
                    string expr=Expression(i,token);
                    if(op.StartsWith("b",StringComparison.Ordinal))Emit("if("+expr+"){p="+v+";continue;}");
                    else Push(op.StartsWith("c",StringComparison.Ordinal)?"("+expr+"?1:0)":expr);
                    continue;
                }
                if(op=="ldelema"){Emit("y=s.pop();");Push("R.ref(s.pop(),y)");continue;}
                if(op.StartsWith("ldelem",StringComparison.Ordinal)){Emit("y=s.pop();");Push("R.at(s.pop(),y)");continue;}
                if(op.StartsWith("stelem",StringComparison.Ordinal)){Emit("z=s.pop();y=s.pop();R.put(s.pop(),y,z);");continue;}
                if(op.StartsWith("ldind",StringComparison.Ordinal)||op=="ldobj"){Push("R.val(R.get(s.pop()))");continue;}
                if(op.StartsWith("stind",StringComparison.Ordinal)||op=="stobj"){Emit("y=s.pop();R.write(s.pop(),y);");continue;}
                if(op.StartsWith("conv.",StringComparison.Ordinal))
                {
                    if(op=="conv.r8")continue;
                    if(op=="conv.r4"){Push("Math.fround(s.pop())");continue;}
                    if(op=="conv.r.un"){Push("s.pop()>>>0");continue;}
                    if(op=="conv.i4"||op=="conv.i") Push("s.pop()|0");
                    else if(op=="conv.u4"||op=="conv.u")Push("s.pop()>>>0");
                    else if(op=="conv.i1")Push("(s.pop()<<24)>>24");
                    else if(op=="conv.i2")Push("(s.pop()<<16)>>16");
                    else if(op=="conv.u1")Push("s.pop()&255");
                    else if(op=="conv.u2")Push("s.pop()&65535");
                    else throw new NotSupportedException(op);
                    continue;
                }
                switch(op)
                {
                    case "ldftn":
                        var function=(MethodBase)v;
                        if(!scripts.Contains(function.DeclaringType.Assembly))throw new NotSupportedException("Only local event methods may be referenced.");
                        Push(Id(function).ToString(CultureInfo.InvariantCulture));break;
                    case "ldstr":Push(Quote((string)v));break;
                    case "ldnull":Push("null");break;
                    case "dup":Push("R.val(s[s.length-1])");break;
                    case "pop":Emit("s.pop();");break;
                    case "neg":Push(i.input==NumberKind.I4?"(-s.pop())|0":"-s.pop()");break;
                    case "not":Push("~s.pop()");break;
                    case "br":Emit("p="+v+";continue;");break;
                    case "brtrue":case "brfalse": Emit("if("+(op=="brfalse"?"!":"")+"R.truth(s.pop())){p="+v+";continue;}");break;
                    case "switch":Emit("x=["+string.Join(",",(int[])v)+"][s.pop()];if(x!==undefined){p=x;continue;}");break;
                    case "ldlen":Push("s.pop().length");break;
                    case "newarr":Push("R.array(s.pop(),"+Default((Type)v)+")");break;
                    case "box":case "unbox.any":case "castclass":break;
                    case "isinst":Push("R.as(s.pop(),"+Quote(TypeKey((Type)v))+")");break;
                    case "initobj":Emit("R.write(s.pop(),"+Default((Type)v)+");");break;
                    case "ldtoken":
                        if(v is Type type)Push(Quote(TypeKey(type)));
                        else Push(ArrayLiteral(il,index));
                        break;
                    case "ldfld":case "stfld":case "ldflda":case "ldsfld":case "stsfld":case "ldsflda":
                        var field=(FieldInfo)v;
                        var key=field.IsStatic?TypeKey(field.DeclaringType)+"."+field.Name:field.Name;
                        if(field.IsStatic)
                        {
                            if(!scripts.Contains(field.DeclaringType.Assembly))throw new NotSupportedException("Static field "+key);
                            EnsureInitializer(field.DeclaringType);
                            if(staticFields[key]==null)staticFields[key]=field.FieldType.IsValueType?new JValue(0):JValue.CreateNull();
                        }
                        string receiver=field.IsStatic?"R.statics":"R.get(s.pop())";
                        if(op.StartsWith("st",StringComparison.Ordinal))Emit("y=s.pop();R.set("+receiver+","+Quote(key)+",y);");
                        else if(op.EndsWith("a",StringComparison.Ordinal))Push("R.ref("+receiver+","+Quote(key)+")");
                        else Push("R.field("+receiver+","+Quote(key)+","+Default(field.FieldType)+")");
                        break;
                    case "call":case "callvirt":case "newobj":
                        var callee=(MethodBase)v;
                        int count=callee.GetParameters().Length;
                        bool ctor=op=="newobj";
                        Emit("y="+(count==0?"[]":"s.splice(s.length-"+count+","+count+")")+";");
                        Emit("x="+(callee.IsStatic||ctor?"null":"s.pop()")+";");
                        string call=TranslateCall(callee,ctor);
                        if(ctor || callee is MethodInfo mi && mi.ReturnType!=typeof(void))Push(call);
                        else Emit(call+";");
                        break;
                    case "ret":Emit(method is MethodInfo m && m.ReturnType!=typeof(void)?"return s.pop();":"return;");break;
                    default:throw new NotSupportedException("Unsupported IL "+op+" at IL_"+i.offset.ToString("x4"));
                }
            }
            return sb.Append("default:throw Error('Invalid branch '+p);}}}").ToString();
        }
        string TranslateCall(MethodBase m,bool ctor)
        {
            var t=m.DeclaringType;
            var type=TypeKey(t);
            var name=m.Name;
            if(type=="Animator"||type=="Animation"||type=="AnimatorStateInfo"||type=="AnimationClip"||type=="Motion"||type=="RuntimeAnimatorController")UsesAnimator=true;
            if(type.StartsWith("XR.Hands.Gestures.",StringComparison.Ordinal))UsesFingerShapes=true;
            if(type=="XR.Hands.XRHandDevice"||type.StartsWith("InputSystem.",StringComparison.Ordinal))UsesInput=true;
            if((type=="InputSystem.InputAction"&&name==".ctor")||type=="InputSystem.InputActionSetupExtensions")UsesHands=true;
            if(type=="PolySpecs.SpatialInput"||type=="PolySpecs.SpecsHands"||type=="PolySpecs.SpecsSurface"||
               type.StartsWith("XR.",StringComparison.Ordinal)&&!scripts.Contains(t.Assembly)||type=="SubsystemManager")UsesHands=true;
            if(t==typeof(System.Runtime.CompilerServices.RuntimeHelpers)&&name=="InitializeArray")return "R.initializeArray(y[0],y[1])";
            if(scripts.Contains(t.Assembly))
            {
                EnsureInitializer(t);
                if(ctor)
                {
                    var move=t.GetMethod("MoveNext",BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
                    return "R.make("+Quote(type)+","+Id(m)+",y,"+(move==null?-1:Id(move))+")";
                }
                return "R.run("+Id(m)+","+(m.IsStatic?"y":"[x].concat(y)")+")";
            }
            if(!bindings.TryGetValue(type,out string members)||!members.Split(' ').Contains(name))
                throw new NotSupportedException("No standalone binding for "+type+"."+name+". Use Play to Lens or a supported equivalent.");
            var pars=m.GetParameters();
            if(type=="XR.Hands.Gestures.XRFingerShapeMath"&&pars.Length!=3)
                throw new NotSupportedException("Only the provider's default finger calibration is exported.");
            if(type=="Animation"&&name=="Play"&&pars.Length>0&&pars[0].ParameterType!=typeof(string))
                throw new NotSupportedException("Use the Play() or Play(clipName) overload.");
            if(type=="Material"&&name==".ctor"&&(pars.Length==0||pars[0].ParameterType!=typeof(Material)))
                throw new NotSupportedException("Construct a material from an existing material asset.");
            if(type=="SubsystemManager"&&(!m.IsGenericMethod||TypeKey(m.GetGenericArguments()[0])!="XR.Hands.XRHandSubsystem"))
                throw new NotSupportedException("Only the XRHandSubsystem is exposed.");
            if(type.StartsWith("InputSystem.",StringComparison.Ordinal)&&name=="ReadValue"&&pars.Length!=0)
                throw new NotSupportedException("Use ReadValue<T>() without an unsafe buffer.");
            if(type=="System.Delegate"&&pars.Length!=2)throw new NotSupportedException("Use two single delegates for Combine or Remove.");
            if(type=="Input" && name.StartsWith("GetKey",StringComparison.Ordinal) && pars[0].ParameterType!=typeof(KeyCode))
                throw new NotSupportedException("Input.GetKey needs a KeyCode.");
            if(type=="Physics2D"&&pars.Any(p=>p.ParameterType==typeof(ContactFilter2D)||p.ParameterType.IsArray||p.ParameterType.IsGenericType))
                throw new NotSupportedException("Use the Physics2D overload that returns a hit, collider or array.");
            if(type=="Physics"&&pars.Any(p=>p.ParameterType.IsGenericType))throw new NotSupportedException("Unsupported query buffer.");
            if(type=="GameObject"&&name=="AddComponent" && (!m.IsGenericMethod||!new[]{"Rigidbody","Rigidbody2D","BoxCollider","SphereCollider","CapsuleCollider","BoxCollider2D","CircleCollider2D","CapsuleCollider2D"}.Contains(TypeKey(m.GetGenericArguments()[0]))))
                throw new NotSupportedException("Use primitive 3D or 2D colliders and rigidbodies with AddComponent.");
            if(type=="GameObject"&&name=="CreatePrimitive" && !types.ContainsKey("$primitive"))types["$primitive"]=true;
            string generic=m.IsGenericMethod?TypeKey(m.GetGenericArguments()[0]):"";
            string param=pars.Length>0?TypeKey(pars[0].ParameterType):"";
            string second=pars.Length>1&&type=="Transform"&&name=="Rotate"?","+Quote(TypeKey(pars[1].ParameterType)):"";
            return "R.call("+Quote(type)+","+Quote(name)+",x,y,"+Quote(generic)+","+Quote(param)+second+")";
        }
    }
}
