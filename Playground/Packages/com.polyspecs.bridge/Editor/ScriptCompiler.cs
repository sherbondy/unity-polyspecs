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
        internal bool UsesLines {get;private set;}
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
                if(TypeKey(contract)=="XR.Hands.Processing.IXRHandProcessor"){
                    var processor=t.GetInterfaceMap(contract);
                    for(int i=0;i<processor.InterfaceMethods.Length;i++){
                        var hookName=processor.InterfaceMethods[i].Name;
                        if(hookName=="ProcessJoints"||hookName=="get_callbackOrder")hooks[hookName]=Id(processor.TargetMethods[i]);
                    }
                    UsesHands=true;
                }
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
            public int height=-1;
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
            // Emit catch (Exception) as an explicit jump to the IL handler.
            // Other exception types, filters and user disposals fail closed.
            var catches=new List<ExceptionHandlingClause>();
            foreach(var clause in body.ExceptionHandlingClauses)
            {
                if(clause.Flags==ExceptionHandlingClauseOptions.Clause&&clause.CatchType==typeof(Exception)){
                    catches.Add(clause);
                    continue;
                }
                var handler=il.Where(i=>i.offset>=clause.HandlerOffset&&i.offset<clause.HandlerOffset+clause.HandlerLength).ToArray();
                var ops=handler.Where(i=>i.code!="nop").ToArray();
                var allowed=clause.Flags==ExceptionHandlingClauseOptions.Finally&&
                    ops.Length==4&&ops[0].code=="ldloca"&&ops[1].code=="constrained."&&
                    ops[1].operand is Type enumerator&&enumerator.IsGenericType&&
                    enumerator.GetGenericTypeDefinition()==typeof(List<>.Enumerator)&&
                    body.LocalVariables[Convert.ToInt32(ops[0].operand)].LocalType==enumerator&&
                    ops[2].code=="callvirt"&&ops[2].operand is MethodBase dispose&&
                    dispose.DeclaringType==typeof(IDisposable)&&dispose.Name=="Dispose"&&ops[3].code=="endfinally";
                if(!allowed)throw new NotSupportedException("Only catch (System.Exception) and List<T> foreach disposal are supported. Remove filters, custom finally blocks or typed catches.");
                foreach(var op in handler)op.code="nop";
            }
            foreach(var op in il.Where(i=>i.code=="leave"))
            {
                op.code="br";
                op.opcode=OpCodes.Br;
            }
            TraceTypes(il,method,body);
            var targets=new HashSet<int>{0};
            foreach(var c in catches){
                targets.Add(c.TryOffset);targets.Add(c.TryOffset+c.TryLength);
                targets.Add(c.HandlerOffset);targets.Add(c.HandlerOffset+c.HandlerLength);
            }
            foreach(var i in il) {
                if(i.code.StartsWith("br",StringComparison.Ordinal)||i.code.StartsWith("b",StringComparison.Ordinal)&&Binary.ContainsKey(i.code))targets.Add((int)i.operand);
                if(i.code=="switch")foreach(int j in (int[])i.operand)targets.Add(j);
            }
            // Valid CLI branches agree on the evaluation stack height. Give
            // each slot a JS local instead of allocating and splicing a JS
            // array at every call site. The trace also labels unreachable IL.
            int height=0;
            string Slot(int slot)=>"r"+slot.ToString(CultureInfo.InvariantCulture);
            string Pop(){
                if(height<=0)throw new InvalidProgramException("Empty evaluation stack");
                return Slot(--height);
            }
            bool linear=catches.Count==0&&targets.Count==1&&!il.Any(i=>i.opcode.FlowControl==FlowControl.Branch||i.opcode.FlowControl==FlowControl.Cond_Branch);
            int size=Math.Max(1,il.Max(i=>i.height));
            var sb=new StringBuilder("function(R,a){var "+string.Join(",",Enumerable.Range(0,size).Select(Slot))+
                (body.LocalVariables.Count==0?"":",l=["+string.Join(",",body.LocalVariables.Select(v=>Default(v.LocalType)))+"]")+
                ",x,y,z,p=0;"+(linear?"R.step();":"for(;;){R.step();"+(catches.Count==0?"":"try{")+"switch(p){"));
            void Emit(string src)=>sb.Append(src);
            void Push(string value){
                if(height>=size)throw new InvalidProgramException("Evaluation stack overflow");
                Emit(Slot(height++)+"="+value+";");
            }
            static string Value(string expression,Type type)=>type.IsValueType&&!type.IsPrimitive&&!type.IsEnum||
                type.IsGenericParameter||type==typeof(object)?"R.val("+expression+")":expression;
            var parameters=method.GetParameters();
            for(int index=0;index<il.Count;index++)
            {
                var i=il[index];
                var op=i.code;
                var v=i.operand;
                height=i.height;
                if(height<0)continue;
                if(!linear&&targets.Contains(i.offset))Emit("case "+i.offset+":"+(catches.Count==0?"":"p="+i.offset+";"));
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
                    int slot=int.Parse(n,CultureInfo.InvariantCulture);
                    Type local=storage=="l"?body.LocalVariables[slot].LocalType:
                        !method.IsStatic&&slot==0?method.DeclaringType:parameters[slot-(method.IsStatic?0:1)].ParameterType;
                    string address=storage+"["+n+"]";
                    if(op.StartsWith("st",StringComparison.Ordinal))Emit(address+"="+Value(Pop(),local)+";");
                    else if(op.EndsWith("a",StringComparison.Ordinal))Push("R.ref("+storage+","+n+")");
                    else Push(Value(address,local));
                    continue;
                }
                if(Binary.TryGetValue(op,out string token))
                {
                    Emit("y="+Pop()+";x="+Pop()+";");
                    string expr=Expression(i,token);
                    if(op.StartsWith("b",StringComparison.Ordinal))Emit("if("+expr+"){p="+v+";continue;}");
                    else Push(op.StartsWith("c",StringComparison.Ordinal)?"("+expr+"?1:0)":expr);
                    continue;
                }
                if(op=="ldelema"){Emit("y="+Pop()+";");Push("R.ref("+Pop()+",y)");continue;}
                if(op.StartsWith("ldelem",StringComparison.Ordinal)){Emit("y="+Pop()+";");Push("R.at("+Pop()+",y)");continue;}
                if(op.StartsWith("stelem",StringComparison.Ordinal)){Emit("z="+Pop()+";y="+Pop()+";R.put("+Pop()+",y,z);");continue;}
                if(op.StartsWith("ldind",StringComparison.Ordinal)||op=="ldobj"){Push("R.val(R.get("+Pop()+"))");continue;}
                if(op.StartsWith("stind",StringComparison.Ordinal)||op=="stobj"){Emit("y="+Pop()+";R.write("+Pop()+",y);");continue;}
                if(op.StartsWith("conv.",StringComparison.Ordinal))
                {
                    if(op=="conv.r8")continue;
                    if(op=="conv.r4"){Push("Math.fround("+Pop()+")");continue;}
                    if(op=="conv.r.un"){Push(Pop()+">>>0");continue;}
                    if(op=="conv.i4"||op=="conv.i") Push(Pop()+"|0");
                    else if(op=="conv.u4"||op=="conv.u")Push(Pop()+">>>0");
                    else if(op=="conv.i1")Push("("+Pop()+"<<24)>>24");
                    else if(op=="conv.i2")Push("("+Pop()+"<<16)>>16");
                    else if(op=="conv.u1")Push(Pop()+"&255");
                    else if(op=="conv.u2")Push(Pop()+"&65535");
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
                    case "dup":Push("R.val("+Slot(height-1)+")");break;
                    case "pop":Pop();break;
                    case "neg":Push(i.input==NumberKind.I4?"(-"+Pop()+")|0":"-"+Pop());break;
                    case "not":Push("~"+Pop());break;
                    case "br":Emit("p="+v+";continue;");break;
                    case "brtrue":case "brfalse": Emit("if("+(op=="brfalse"?"!":"")+"R.truth("+Pop()+")){p="+v+";continue;}");break;
                    case "switch":Emit("x=["+string.Join(",",(int[])v)+"]["+Pop()+"];if(x!==undefined){p=x;continue;}");break;
                    case "ldlen":Push(Pop()+".length");break;
                    case "newarr":Push("R.array("+Pop()+","+Default((Type)v)+")");break;
                    case "box":case "unbox.any":case "castclass":break;
                    case "isinst":Push("R.as("+Pop()+","+Quote(TypeKey((Type)v))+")");break;
                    case "initobj":Emit("R.write("+Pop()+","+Default((Type)v)+");");break;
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
                        bool storing=op.StartsWith("st",StringComparison.Ordinal);
                        string assigned=storing?Pop():null;
                        string receiver=field.IsStatic?"R.statics":field.DeclaringType.IsValueType?"R.get("+Pop()+")":Pop();
                        if(storing)Emit("R.set("+receiver+","+Quote(key)+","+assigned+");");
                        else if(op.EndsWith("a",StringComparison.Ordinal))Push("R.ref("+receiver+","+Quote(key)+")");
                        else Push("R.field("+receiver+","+Quote(key)+","+Default(field.FieldType)+")");
                        break;
                    case "call":case "callvirt":case "newobj":
                        var callee=(MethodBase)v;
                        int count=callee.GetParameters().Length;
                        bool ctor=op=="newobj";
                        var args=new string[count];
                        for(int j=count-1;j>=0;j--)args[j]=Pop();
                        var self=callee.IsStatic||ctor?"null":Pop();
                        string call;
                        // Constrained value-type calls retain the declaring enum even when
                        // the selected method lives on System.Object.
                        if(callee.Name=="ToString"&&count==0&&index>0&&il[index-1].code=="constrained."&&
                           il[index-1].operand is Type enumType&&enumType.IsEnum){
                            string enumKey=TypeKey(enumType);
                            if(types["$enums"]==null)types["$enums"]=new JObject();
                            if(types["$enums"][enumKey]==null){
                                var table=new JObject();
                                foreach(var value in Enum.GetValues(enumType))
                                    table[Convert.ToDecimal(value,CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture)]=value.ToString();
                                types["$enums"][enumKey]=table;
                            }
                            call="R.enumName("+Quote(enumKey)+","+self+")";
                        }
                        else call=TranslateCall(callee,ctor,self,args);
                        if(ctor || callee is MethodInfo mi && mi.ReturnType!=typeof(void))Push(call);
                        else Emit(call+";");
                        break;
                    case "throw":Emit("throw R.exception("+Pop()+");");break;
                    case "ret":Emit(method is MethodInfo m && m.ReturnType!=typeof(void)?"return "+Pop()+";":"return;");break;
                    default:throw new NotSupportedException("Unsupported IL "+op+" at IL_"+i.offset.ToString("x4"));
                }
            }
            if(linear)return sb.Append("}").ToString();
            sb.Append("default:throw Error('Invalid branch '+p);}");
            if(catches.Count>0){
                Emit("}catch(e){if(!R.catchable(e))throw e;");
                foreach(var c in catches.OrderBy(c=>c.TryLength))
                    Emit("if(p>="+c.TryOffset+"&&p<"+(c.TryOffset+c.TryLength)+"){r0=e;p="+c.HandlerOffset+";continue;}");
                Emit("throw e;}");
            }
            return sb.Append("}}").ToString();
        }
        string TranslateCall(MethodBase m,bool ctor,string self,string[] args)
        {
            string arguments="["+string.Join(",",args)+"]";
            var t=m.DeclaringType;
            var type=TypeKey(t);
            var name=m.Name;
            if(type=="LineRenderer"||(type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod&&TypeKey(m.GetGenericArguments()[0])=="LineRenderer"))
                UsesLines=true;
            if(type=="GameObject"&&name=="AddComponent"&&m.IsGenericMethod&&TypeKey(m.GetGenericArguments()[0]).StartsWith("XR.Hands.",StringComparison.Ordinal))
                UsesHands=true;
            if(type=="Animator"||type=="Animation"||type=="AnimatorStateInfo"||type=="AnimationClip"||type=="Motion"||type=="RuntimeAnimatorController")UsesAnimator=true;
            if(type.StartsWith("XR.Hands.Gestures.",StringComparison.Ordinal))UsesFingerShapes=true;
            if(type=="XR.Hands.XRHandDevice"||type.StartsWith("InputSystem.",StringComparison.Ordinal))UsesInput=true;
            if((type=="InputSystem.InputAction"&&name==".ctor")||type=="InputSystem.InputActionSetupExtensions")UsesHands=true;
            if(type=="PolySpecs.SpatialInput"||type=="PolySpecs.SpecsHands"||type=="PolySpecs.SpecsSurface"||
               type.StartsWith("XR.",StringComparison.Ordinal)&&!scripts.Contains(t.Assembly)||type=="SubsystemManager")UsesHands=true;
            if(t==typeof(System.Runtime.CompilerServices.RuntimeHelpers)&&name=="InitializeArray")return "R.initializeArray("+string.Join(",",args)+")";
            if(scripts.Contains(t.Assembly))
            {
                EnsureInitializer(t);
                if(ctor)
                {
                    var move=t.GetMethod("MoveNext",BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
                    return "R.make("+Quote(type)+","+Id(m)+","+arguments+","+(move==null?-1:Id(move))+")";
                }
                var all=m.IsStatic?arguments:"["+self+(args.Length>0?","+string.Join(",",args):"")+"]";
                return "R.run("+Id(m)+","+all+")";
            }
            if(!bindings.TryGetValue(type,out string members)||!members.Split(' ').Contains(name))
                throw new NotSupportedException("No standalone binding for "+type+"."+name+". Use Play to Lens or a supported equivalent.");
            var pars=m.GetParameters();
            if(type=="XR.Hands.Gestures.XRFingerShapeMath"&&pars.Length!=3)
                throw new NotSupportedException("Only the provider's default finger calibration is exported.");
            if(type=="Animation"&&name=="Play"&&pars.Length>0&&pars[0].ParameterType!=typeof(string))
                throw new NotSupportedException("Use the Play() or Play(clipName) overload.");
            if(type=="LineRenderer"&&(name=="SetPositions"||name=="GetPositions")&&(pars.Length!=1||pars[0].ParameterType!=typeof(Vector3[])))
                throw new NotSupportedException("Use an array of Vector3 positions for line updates.");
            if(type=="System.Exception"&&name==".ctor"&&pars.Length>1)
                throw new NotSupportedException("Use Exception() or Exception(message) without an inner exception.");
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
            if(type=="GameObject"&&name=="AddComponent" && (!m.IsGenericMethod||!new[]{"Rigidbody","Rigidbody2D","BoxCollider","SphereCollider","CapsuleCollider","BoxCollider2D","CircleCollider2D","CapsuleCollider2D",
                "XR.Hands.XRHandSkeletonDriver","XR.Hands.XRHandMeshController","XR.Hands.XRHandTrackingEvents","LineRenderer"}.Contains(TypeKey(m.GetGenericArguments()[0]))))
                throw new NotSupportedException("AddComponent supports primitive colliders, rigidbodies, LineRenderer and XR hand events, skeletons and mesh controllers.");
            if(type=="GameObject"&&name=="CreatePrimitive" && !types.ContainsKey("$primitive"))types["$primitive"]=true;
            string generic=m.IsGenericMethod?TypeKey(m.GetGenericArguments()[0]):"";
            string param=pars.Length>0?TypeKey(pars[0].ParameterType):"";
            string second=pars.Length>1&&type=="Transform"&&name=="Rotate"?","+Quote(TypeKey(pars[1].ParameterType)):"";
            // Inline the most common pure math and value-type access paths.
            // Everything else goes through the exact same allow-listed binding.
            if(ctor&&(t==typeof(Vector3)||t==typeof(Vector2)||t==typeof(Quaternion)||t==typeof(Color))){
                string fn=t==typeof(Vector3)?"v":t==typeof(Vector2)?"v2":t==typeof(Quaternion)?"q":"color";
                return "R."+fn+"("+string.Join(",",args)+")";
            }
            if(t==typeof(Mathf)&&(name=="Clamp"||name=="Clamp01"))return "R.clamp("+string.Join(",",args)+")";
            if(type=="System.Collections.Generic.List`1"&&name=="get_Item")return "R.at("+self+","+args[0]+")";
            if(type=="System.Collections.Generic.List`1+Enumerator"){
                if(name=="MoveNext")return "R.nextItem(R.get("+self+"))";
                if(name=="get_Current")return "R.currentItem(R.get("+self+"))";
            }
            if(type=="Behaviour"&&name=="set_enabled")return "R.enabled(\"Behaviour\","+self+","+args[0]+")";
            if(type=="Renderer"&&name=="set_enabled")return self+".$node.visible=!!"+args[0];
            if(type=="UI.Graphic"&&name=="set_color")return "R.graphicColor("+self+","+args[0]+")";
            if((type=="TMPro.TMP_Text"||type=="UI.Text")&&name=="set_text")return self+".$node.label.text="+args[0]+"||\"\"";
            if(type=="XR.Hands.XRHandJointIDUtility"){
                if(name=="ToIndex")return args[0]+"-1";
                if(name=="FromIndex")return args[0]+"+1";
            }
            if(type=="XR.Hands.XRHandJoint"&&name=="get_id")return "R.get("+self+").index+1";
            if(type.StartsWith("XR.Hands.",StringComparison.Ordinal)&&type!="XR.Hands.XRHandDevice"){
                var receiver=m.IsStatic?"null":t.IsValueType?"R.get("+self+")":self;
                var api=type.StartsWith("XR.Hands.Gestures.",StringComparison.Ordinal)?"handShapes":"spatial";
                return "R."+api+".call("+Quote(type)+","+Quote(name)+","+receiver+","+arguments+")";
            }
            if(name=="get_transform"&&(t==typeof(GameObject)||t==typeof(Component)))return self+".$node.components.Transform";
            if(name=="get_gameObject"&&t==typeof(Component))return self+".$node.components.GameObject";
            if(t==typeof(GameObject)&&name=="SetActive")return "R.enable("+self+".$node,"+args[0]+")";
            if(t==typeof(Transform)){
                string member=name.EndsWith("localScale",StringComparison.Ordinal)?"s":
                    name.EndsWith("localRotation",StringComparison.Ordinal)?"q":name.EndsWith("localPosition",StringComparison.Ordinal)?"p":null;
                if(member!=null&&name.StartsWith("get_",StringComparison.Ordinal))return "R.val("+self+".$node."+member+")";
                if(member!=null&&name.StartsWith("set_",StringComparison.Ordinal))return self+".$node."+member+"=R.val("+args[0]+")";
                if(name=="get_position"||name=="get_rotation")return "R.val(R.world("+self+".$node)."+(name=="get_position"?"p":"q")+")";
            }
            return "R.call("+Quote(type)+","+Quote(name)+","+self+","+arguments+","+Quote(generic)+","+Quote(param)+second+")";
        }
    }
}
