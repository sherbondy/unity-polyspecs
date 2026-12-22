using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Text;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Lower pure arithmetic job bodies to scalar locals. This is a second
        // pass after ordinary linking and IL verification. Unsupported methods
        // keep their original body, including all checked calls and exceptions.
        // No user-provided text is ever parsed as JavaScript.
        string LowerJob(MethodBase method,MethodBody body,List<Instruction> il,
            HashSet<int> targets,bool memory)
        {
            if(memory||body.ExceptionHandlingClauses.Count!=0||method is not MethodInfo info||
                !jobProducers.ContainsValue(info)||info.IsStatic||info.ReturnType!=typeof(void)||
                info.DeclaringType.TypeInitializer!=null||info.GetParameters().Any(p=>p.ParameterType!=typeof(int)))
                return null;
            try{return new ScalarJob().Build(info,body,il,targets);}
            catch(ScalarJob.Fallback){return null;}
        }

        sealed class ScalarJob
        {
            public sealed class Fallback:Exception {}
            const string Axes="xyzw";
            readonly StringBuilder code=new StringBuilder();
            readonly Stack<Value> stack=new Stack<Value>();
            int cursor,version;
            // A store to an unrelated local (for example an accumulator)
            // does not change the index used by a previous array read.
            // Version individual lanes, including writes through ldloca.
            readonly Dictionary<string,int> writes=new Dictionary<string,int>();
            readonly Dictionary<string,string> lengths=new Dictionary<string,string>();
            readonly HashSet<string> floats=new HashSet<string>();
            // A repeated NativeArray<T>[index] expression is a copy. Reads of
            // the same unmodified handle and index inside one basic block can
            // share the snapshot. Flush on any write, even to a distinct
            // handle (two subarrays may alias the same allocation).
            readonly Dictionary<string,Value> snapshots=new Dictionary<string,Value>();
            // A reference contains assignable local names. Arithmetic and
            // ldind take snapshots before a later write can change a value.
            readonly struct Value
            {
                public readonly Type type;
                public readonly string[] lanes;
                public readonly bool address;
                public readonly string source;
                public Value(Type type,string[] lanes,bool address=false,string source=null)
                {
                    this.type=type;this.lanes=lanes;this.address=address;this.source=source;
                }
                public string One=>lanes.Length==1?lanes[0]:throw new Fallback();
                public string At(int i)=>lanes.Length==1?One:i<lanes.Length?lanes[i]:throw new Fallback();
            }
            static bool Buffer(Type t)=>t.IsGenericType&&
                (t.GetGenericTypeDefinition().FullName is "Unity.Collections.NativeArray`1" or
                 "Unity.Collections.NativeArray`1+ReadOnly" or "Unity.Collections.NativeSlice`1");
            static int Width(Type t)
            {
                if(t==typeof(float)||t==typeof(double)||t==typeof(bool)||t==typeof(uint)||t==typeof(int))return 1;
                if(t==typeof(Vector2))return 2;
                if(t==typeof(Vector3))return 3;
                if(t==typeof(Vector4))return 4;
                if(t==typeof(Matrix4x4))return 16;
                if(NumericData(t)&&NumericShape.IsMatch(t.Name)&&!t.Name.Contains("x"))
                    return t.Name[t.Name.Length-1]-'0';
                throw new Fallback();
            }
            static Type Element(Type t)
            {
                if(Width(t)==1)return t;
                if(t.Namespace=="UnityEngine")return typeof(float);
                return t.GetField("x")?.FieldType??throw new Fallback();
            }
            string ConvertTo(Type type,string e)
            {
                var t=Element(type);
                if(t==typeof(float))return floats.Contains(e)?e:"f("+e+")";
                if(t==typeof(int))return "(("+e+")|0)";
                if(t==typeof(uint))return "(("+e+")>>>0)";
                if(t==typeof(bool))return "+!!("+e+")";
                if(t==typeof(double))return e;
                throw new Fallback();
            }
            string Temp(string expression)
            {
                if(cursor>=1024)throw new Fallback();
                string name="t"+(cursor++).ToString(CultureInfo.InvariantCulture);
                code.Append("var ").Append(name).Append('=').Append(expression).Append(';');
                return name;
            }
            static string[] Lanes(Type t,Func<int,string> fn)=>Enumerable.Range(0,Width(t)).Select(fn).ToArray();
            string LaneResult(Type t,string e)
            {
                if(Element(t)!=typeof(float))return Temp(ConvertTo(t,e));
                if(floats.Contains(e))return e;
                var id=Temp(ConvertTo(t,e));
                floats.Add(id);
                return id;
            }
            Value Result(Type t,Func<int,string> fn)=>new Value(t,Lanes(t,i=>LaneResult(t,fn(i))));
            Value Read(Type t,string expression)
            {
                string src=Temp(expression);
                if(Buffer(t))return new Value(t,new[]{src},false,expression);
                return Result(t,i=>Width(t)==1?src:src+"?."+Lane(t,i)+"??0");
            }
            static string Pack(Value v)
            {
                if(v.address||Width(v.type)!=v.lanes.Length)throw new Fallback();
                if(v.lanes.Length==1)return v.One;
                var prefix=v.type==typeof(Matrix4x4)?"{$type:'Matrix4x4',":"{";
                return prefix+string.Join(",",v.lanes.Select((x,i)=>Lane(v.type,i)+":"+x))+"}";
            }
            static void Check(bool ok){if(!ok)throw new Fallback();}
            Value Pop()=>stack.Count==0?throw new Fallback():stack.Pop();
            void Push(Value v)=>stack.Push(v);
            void Scalar(Type t,string e)=>Push(new Value(t,new[]{Temp(e)}));
            Value Load(Value v)
            {
                string key=null;
                if(v.address&&v.lanes.Length==1){
                    writes.TryGetValue(v.One,out var stamp);
                    key=v.One+"@"+stamp;
                }
                // Always snapshot a variable before any subsequent writes
                // in the expression, even if the index is post-incremented.
                var copy=v.lanes.Select(Temp).ToArray();
                if(Element(v.type)==typeof(float))
                    foreach(string id in copy)floats.Add(id);
                return new Value(v.type,copy,false,key);
            }
            void Store(Value target,Value value)
            {
                Check(target.address&&!value.address&&target.lanes.Length==value.lanes.Length);
                foreach(var id in target.lanes)writes[id]=++version;
                // All arguments are already evaluated, even for v.yx = v.xy.
                for(int k=0;k<target.lanes.Length;k++)
                    code.Append(target.lanes[k]).Append('=').Append(ConvertTo(target.type,value.lanes[k])).Append(';');
            }
            void Field(Instruction ins,Type job)
            {
                var field=(FieldInfo)ins.operand;
                bool save=ins.code=="stfld",reference=ins.code=="ldflda";
                var value=save?Pop():default;
                var parent=Pop();
                Check(field.DeclaringType==parent.type&&!field.IsStatic);
                if(parent.type==job||parent.lanes.Length==1&&parent.type.IsValueType&&!parent.type.IsPrimitive){
                    // An array record never escapes. We only read its fields.
                    // Job fields may hold handles, but only the pointed-to
                    // storage may change in this optimized representation.
                    Check(!save&&(!reference||Buffer(field.FieldType)||Width(field.FieldType)>1));
                    string access=parent.One+"["+Quote(field.Name)+"]";
                    if(!Buffer(field.FieldType)&&Width(field.FieldType)==1)access+="??0";
                    Push(Read(field.FieldType,access));
                    return;
                }
                int axis=Array.FindIndex(parent.lanes.Select((_,i)=>Lane(parent.type,i)).ToArray(),x=>x==field.Name);
                Check(axis>=0&&Element(parent.type)==field.FieldType);
                var location=new Value(field.FieldType,new[]{parent.lanes[axis]},parent.address);
                if(save)Store(location,value);
                else if(reference){Check(location.address);Push(location);}
                else Push(Load(location));
            }
            void Container(MethodBase method,Value owner,Value[] args)
            {
                var t=method.DeclaringType.GetGenericArguments()[0];
                Check(owner.type==method.DeclaringType);
                string x=owner.One;
                Check(args.Length==method.GetParameters().Length);
                switch(method.Name){
                    case "get_Length":{
                        // These handles cannot resize or be reassigned in
                        // a lowered body. Resolve deferred length on first
                        // use in this invocation, never on an untaken path.
                        var key=owner.source;
                        if(key==null||!key.StartsWith("j[",StringComparison.Ordinal)){Scalar(typeof(int),"R.buffers.count("+x+")");return;}
                        if(!lengths.TryGetValue(key,out var slot)){
                            slot="n"+lengths.Count.ToString(CultureInfo.InvariantCulture);
                            lengths.Add(key,slot);
                            code.Append("var ").Append(slot).Append(';');
                        }
                        Scalar(typeof(int),slot+"??("+slot+"=R.buffers.count("+x+"))");
                        return;
                    }
                    case "get_IsCreated":Scalar(typeof(bool),"+!!"+x+"?.block");return;
                    case "get_Item":{
                        Check(args.Length==1);
                        var key=owner.source!=null&&args[0].source!=null?owner.source+":"+args[0].source:null;
                        if(key!=null&&snapshots.TryGetValue(key,out var saved)){Push(saved);return;}
                        string e="R.buffers.numeric("+x+","+args[0].One+")";
                        if(t.IsValueType&&!t.IsPrimitive&&!NumericData(t)&&t!=typeof(Vector2)&&t!=typeof(Vector3)&&t!=typeof(Vector4)&&t!=typeof(Matrix4x4)){
                            Check(!t.IsEnum&&!Buffer(t));
                            Push(new Value(t,new[]{Temp(e)}));
                        }else Push(Read(t,e));
                        if(key!=null)snapshots[key]=stack.Peek();
                        return;
                    }
                    case "set_Item":
                        Check(args.Length==2&&Width(t)==args[1].lanes.Length);
                        snapshots.Clear();
                        var encoded=Pack(Result(t,args[1].At));
                        code.Append("R.buffers.writeNumeric(").Append(x).Append(',').Append(args[0].One).Append(',')
                            .Append(encoded).Append(");");
                        return;
                }
                throw new Fallback();
            }

            static readonly Dictionary<string,string> Ops=new Dictionary<string,string>{
                {"op_Addition","+"},{"op_Subtraction","-"},{"op_Multiply","*"},{"op_Division","/"},
                {"op_Modulus","%"},{"op_Equality","==="},{"op_Inequality","!=="},
                {"op_GreaterThan",">"},{"op_GreaterThanOrEqual",">="},{"op_LessThan","<"},{"op_LessThanOrEqual","<="},
                {"op_BitwiseAnd","&"},{"op_BitwiseOr","|"},{"op_ExclusiveOr","^"},
                {"op_LeftShift","<<"},{"op_RightShift",">>"}
            };
            static bool Integer(Type t)=>Element(t)==typeof(int)||Element(t)==typeof(uint);
            Value Numeric(string name,Type first,Type output,Value[] args)
            {
                var a=args[0];var b=args.Length>1?args[1]:default;var c=args.Length>2?args[2]:default;
                bool integral=Integer(first),unsigned=Element(first)==typeof(uint);
                string Product(string x,string y)=>integral?"Math.imul("+x+","+y+")":x+"*"+y;
                string Dot(Value q)=>"("+string.Join("+",a.lanes.Select((x,i)=>Product(x,q.At(i))))+")";
                if(Ops.TryGetValue(name,out var op)){
                    Check(args.Length==2);
                    if(op=="*")return Result(output,i=>Product(a.At(i),b.At(i)));
                    if(integral&&(op=="/"||op=="%"))
                        return Result(output,i=>"R.divide("+a.At(i)+","+b.At(i)+","+(unsigned?1:0)+","+(op=="%"?1:0)+")");
                    if(unsigned&&op==">>")op=">>>";
                    return Result(output,i=>a.At(i)+op+b.At(i));
                }
                if(name is "mad" or "lerp" or "select" or "clamp")Check(args.Length==3);
                if(name=="dot")Check(args.Length==2);
                switch(name){
                    case "op_UnaryNegation":return Result(output,i=>"-"+a.At(i));
                    case "op_UnaryPlus":return Result(output,a.At);
                    case "op_OnesComplement":return Result(output,i=>"~"+a.At(i));
                    case "op_LogicalNot":return Result(output,i=>"!"+a.At(i));
                    case "op_Increment":return Result(output,i=>a.At(i)+"+1");
                    case "op_Decrement":return Result(output,i=>a.At(i)+"-1");
                    case "dot":return Result(output,_=>Dot(b));
                    case "lengthsq":return Result(output,_=>Dot(a));
                    case "length":return Result(output,_=>"Math.sqrt("+Dot(a)+")");
                    case "normalize":case "normalizesafe":{
                        Check(!integral);
                        var len=Temp(Dot(a));
                        var inv=Temp("1/Math.sqrt("+len+")");
                        var threshold=Element(first)==typeof(float)?"1.17549435e-38":"2.2250738585072014e-308";
                        return Result(output,i=>name=="normalize"?a.At(i)+"*"+inv:
                            len+">"+threshold+"?"+a.At(i)+"*"+inv+":"+(args.Length>1?b.At(i):"0"));
                    }
                    case "mad":return Result(output,i=>Product(a.At(i),b.At(i))+"+"+c.At(i));
                    case "square":return Result(output,i=>Product(a.At(i),a.At(i)));
                    case "lerp":return Result(output,i=>a.At(i)+"+("+b.At(i)+"-"+a.At(i)+")*"+c.At(i));
                    case "select":return Result(output,i=>c.At(i)+"?"+b.At(i)+":"+a.At(i));
                    case "saturate":return Result(output,i=>"R.numerics.clamp("+a.At(i)+",0,1)");
                    case "clamp":return Result(output,i=>"R.numerics.clamp("+a.At(i)+","+b.At(i)+","+c.At(i)+")");
                    case "rcp":return Result(output,i=>"1/"+a.At(i));
                    case "rsqrt":return Result(output,i=>"1/Math.sqrt("+a.At(i)+")");
                    case "radians":return Result(output,i=>a.At(i)+"*(Math.PI/180)");
                    case "degrees":return Result(output,i=>a.At(i)+"*(180/Math.PI)");
                    case "frac":return Result(output,i=>a.At(i)+"-Math.floor("+a.At(i)+")");
                    case "min":case "max":
                        Check(args.Length==2);
                        return Result(output,i=>a.At(i)+(name=="min"?"<":">")+b.At(i)+
                            "||Number.isNaN("+b.At(i)+")?"+a.At(i)+":"+b.At(i));
                    case "atan2":case "pow":
                        Check(args.Length==2);
                        return Result(output,i=>"Math."+name+"("+a.At(i)+","+b.At(i)+")");
                    case "sqrt":case "sin":case "cos":case "tan":case "acos":case "asin":case "atan":
                    case "exp":case "log":case "log2":case "log10":case "abs":case "floor":case "ceil":
                    case "trunc":case "sinh":case "cosh":case "tanh":
                        Check(args.Length==1);
                        return Result(output,i=>"Math."+name+"("+a.At(i)+")");
                }
                throw new Fallback();
            }
            // Unity stores Matrix4x4 columns contiguously. Keep components
            // in that order so both a field read (m12) and a NativeArray
            // write have the same semantics as the managed matrix path.
            static string Lane(Type type,int i)=>type==typeof(Matrix4x4)
                ?"m"+(i%4)+(i/4):Axes[i].ToString();
            void Matrix(MethodBase method,Value receiver,Value[] args,bool create)
            {
                var name=method.Name;
                if(name==".ctor"){
                    Check(args.Length==4&&args.All(a=>a.type==typeof(Vector4)));
                    var columns=Result(typeof(Matrix4x4),i=>args[i/4].At(i%4));
                    if(create)Push(columns);else Store(receiver,columns);
                    return;
                }
                if(name is "get_zero" or "get_identity"){
                    Push(Result(typeof(Matrix4x4),i=>name=="get_identity"&&i%5==0?"1":"0"));
                    return;
                }
                bool mul=name=="op_Multiply";
                Check(mul&&args.Length==2||!mul&&args.Length==1&&
                    (name is "MultiplyPoint3x4" or "MultiplyVector" or "MultiplyPoint"));
                Value a=mul?args[0]:receiver,b=mul?args[1]:args[0];
                bool matrix=b.type==typeof(Matrix4x4),vector=name=="MultiplyVector";
                Check(a.type==typeof(Matrix4x4)&&a.lanes.Length==16);
                Check(mul?matrix||b.type==typeof(Vector4):b.type==typeof(Vector3));
                string Row(int index)
                {
                    int start=index/4*4;
                    string entry(int j)=>a.At(j*4+index%4)+"*"+b.At(start+j);
                    string sum=entry(0)+"+"+entry(1)+"+"+entry(2);
                    if(mul)return sum+"+"+entry(3);
                    return vector?sum:sum+"+"+a.At(12+index);
                }
                if(name=="MultiplyPoint"){
                    var r=Temp("f(1/f("+Row(3)+"))");
                    Push(Result(typeof(Vector3),i=>"f("+Row(i)+")*"+r));
                }
                else Push(Result(matrix?typeof(Matrix4x4):mul?typeof(Vector4):typeof(Vector3),Row));
            }
            void Invoke(MethodBase m,bool create)
            {
                var t=m.DeclaringType;
                var pars=m.GetParameters();
                var args=new Value[pars.Length];
                for(int i=args.Length-1;i>=0;i--){
                    args[i]=Pop();Check(!args[i].address&&!pars[i].ParameterType.IsByRef);
                    if(pars[i].ParameterType==typeof(float))args[i]=Result(typeof(float),args[i].At);
                }
                Value receiver=m.IsStatic||create?default:Pop();
                if(Buffer(t)){Container(m,receiver,args);return;}
                if(t==typeof(Matrix4x4)){Matrix(m,receiver,args,create);return;}
                bool math=t.FullName=="Unity.Mathematics.math";
                bool vector=t==typeof(Vector2)||t==typeof(Vector3)||t==typeof(Vector4);
                Check(math||NumericData(t)||vector);
                Type output=m is MethodInfo mi?mi.ReturnType:t;
                var name=m.Name;
                if(name==".ctor"||name=="op_Implicit"||name=="op_Explicit"||math&&name==output.Name){
                    // UnityEngine's conversions can drop dimensions or insert
                    // implicit zeros. Only lower exact constructors and splats.
                    var lanes=args.SelectMany(a=>a.lanes).ToArray();
                    Check(lanes.Length==Width(output)||lanes.Length==1&&!vector);
                    var v=Result(output,i=>lanes.Length==1?lanes[0]:lanes[i]);
                    if(m.IsStatic||create)Push(v);else Store(receiver,v);
                    return;
                }
                if(name.StartsWith("get_",StringComparison.Ordinal)||name.StartsWith("set_",StringComparison.Ordinal)){
                    var fields=name.Substring(4);
                    Check(!m.IsStatic&&fields.Length>0&&fields.All(c=>Axes.Contains(c)&&Axes.IndexOf(c)<receiver.lanes.Length));
                    if(name[0]=='g'){
                        Check(fields.Length==Width(output));
                        Push(Result(output,i=>receiver.lanes[Axes.IndexOf(fields[i])]));
                    }else{
                        Check(receiver.address&&args.Length==1&&fields.Length==args[0].lanes.Length);
                        Store(new Value(args[0].type,fields.Select(c=>receiver.lanes[Axes.IndexOf(c)]).ToArray(),true),args[0]);
                    }
                    return;
                }
                Check(m.IsStatic&&args.Length>0&&args.Length<=3);
                // UnityEngine.Vector equality uses a tolerance.
                Check(!vector||name is "op_Addition" or "op_Subtraction" or "op_UnaryNegation" or "op_Multiply" or "op_Division");
                for(int i=0;i<args.Length;i++)Check(Width(pars[i].ParameterType)==args[i].lanes.Length);
                Push(Numeric(name,pars[0].ParameterType,output,args));
            }

            public string Build(MethodInfo method,MethodBody body,List<Instruction> il,HashSet<int> targets)
            {
                Type job=method.DeclaringType;
                code.Append("function(R,a){var j=R.get(a[0]),f=Math.fround,p=0,x,y;");
                var locals=body.LocalVariables.Select((v,i)=>{
                    Check(!v.IsPinned);
                    // A compound indexer assignment may keep the address of
                    // a job's buffer field in a local. Handles are immutable
                    // in this path, but the aliased allocation is writable.
                    if(v.LocalType.IsByRef&&Buffer(v.LocalType.GetElementType()))
                        return new Value(v.LocalType.GetElementType(),new[]{Temp("null")},true);
                    return new Value(v.LocalType,Lanes(v.LocalType,_=>Temp("0")),true);
                }).ToArray();
                code.Append("for(;;){R.step();switch(p){");
                foreach(var ins in il){
                    if(ins.height<0)continue;
                    // No stack joins in the scalar path. Local variables alone
                    // carry data between basic blocks, also across back edges.
                    Check(stack.Count==ins.height);
                    if(targets.Contains(ins.offset)){
                        snapshots.Clear();
                        Check(stack.Count==0);
                        code.Append("case ").Append(ins.offset).Append(':');
                    }
                    var op=ins.code;
                    var operand=ins.operand;
                    if(op.StartsWith("ldc.",StringComparison.Ordinal)){
                        Check(op!="ldc.i8");
                        var number=operand!=null?Constant(operand):op.EndsWith("m1",StringComparison.Ordinal)?"-1":op.Substring(op.LastIndexOf('.')+1);
                        Scalar(op=="ldc.r4"?typeof(float):op=="ldc.r8"?typeof(double):typeof(int),number);
                        continue;
                    }
                    if(op.StartsWith("ldloc",StringComparison.Ordinal)||op.StartsWith("stloc",StringComparison.Ordinal)||
                        op.StartsWith("ldarg",StringComparison.Ordinal)){
                        int index=operand==null?op[op.Length-1]-'0':(int)operand;
                        if(op.StartsWith("ldarg",StringComparison.Ordinal)){
                            Check(op!="ldarga");
                            if(index==0)Push(new Value(job,new[]{"j"},true));
                            else Push(new Value(typeof(int),new[]{"a["+index+"]"},false,"arg"+index));
                        }
                        else if(Buffer(locals[index].type)){
                            var handle=locals[index];
                            if(op.StartsWith("stloc",StringComparison.Ordinal)){
                                var value=Pop();
                                Check(!value.address&&value.type==handle.type);
                                code.Append(handle.One).Append('=').Append(value.One).Append(';');
                            }else{
                                Check(op!="ldloca");
                                Push(new Value(handle.type,new[]{Temp(handle.One)}));
                            }
                        }
                        else if(op.StartsWith("stloc",StringComparison.Ordinal))Store(locals[index],Pop());
                        else if(op=="ldloca")Push(locals[index]);
                        else Push(Load(locals[index]));
                        continue;
                    }
                    if(Binary.TryGetValue(op,out var token)){
                        Check(Floating(ins.input)||ins.input==NumberKind.I4);
                        var right=Pop();var left=Pop();
                        Check(!left.address&&!right.address);
                        code.Append("x=").Append(left.One).Append(";y=").Append(right.One).Append(';');
                        string expression=Expression(ins,token,round:"f");
                        if(op.StartsWith("b",StringComparison.Ordinal)){
                            Check(stack.Count==0);
                            code.Append("if(").Append(expression).Append("){p=").Append((int)operand).Append(";continue;}");
                        }else if(op.StartsWith("c",StringComparison.Ordinal))Scalar(typeof(int),"+("+expression+")");
                        else Scalar(left.type,expression);
                        continue;
                    }
                    switch(op){
                        case "nop":case "readonly.":break;
                        case "dup":var item=Pop();Push(item);Push(item);break;
                        case "pop":Pop();break;
                        case "ldsfld":
                            // Unity.Mathematics exposes vector zero as a
                            // readonly field. Never fold authored statics.
                            var constant=(FieldInfo)operand;
                            Check(constant.IsStatic&&constant.IsInitOnly&&constant.Name=="zero"&&
                                constant.FieldType==constant.DeclaringType&&NumericData(constant.FieldType)&&
                                NumericShape.IsMatch(constant.FieldType.Name));
                            Push(Result(constant.FieldType,_=>"0"));break;
                        case "ldfld":case "ldflda":case "stfld":Field(ins,job);break;
                        case "call":case "newobj":Invoke((MethodBase)operand,op=="newobj");break;
                        case "ldobj":case "ldind.i4":case "ldind.u4":case "ldind.r4":case "ldind.r8":
                            var source=Pop();Check(source.address);Push(Load(source));break;
                        case "stobj":case "stind.i4":case "stind.r4":case "stind.r8":
                            var stored=Pop();Store(Pop(),stored);break;
                        case "initobj":var dst=Pop();Store(dst,Result((Type)operand,_=>"0"));break;
                        case "conv.r4":Scalar(typeof(float),"f("+Pop().One+")");break;
                        case "conv.r8":Scalar(typeof(double),Pop().One);break;
                        case "conv.r.un":Scalar(typeof(double),Pop().One+">>>0");break;
                        case "conv.i4":Scalar(typeof(int),Floating(ins.input)?"R.fromFloat("+Pop().One+")":Pop().One+"|0");break;
                        case "conv.u4":Scalar(typeof(uint),Floating(ins.input)?"R.fromFloat("+Pop().One+",true)":Pop().One+">>>0");break;
                        case "neg":var n=Pop();Scalar(n.type,"-"+n.One+(ins.input==NumberKind.I4?"|0":""));break;
                        case "not":Scalar(typeof(int),"~"+Pop().One);break;
                        case "brtrue":case "brfalse":
                            var test=Pop();Check(!test.address&&stack.Count==0&&IntegerOrBool(test.type));
                            code.Append(op=="brfalse"?"if(!":"if(").Append(test.One).Append("){p=").Append((int)operand).Append(";continue;}");
                            break;
                        case "br":
                            Check(stack.Count==0);code.Append("p=").Append((int)operand).Append(";continue;");break;
                        case "ret":Check(stack.Count==0);code.Append("return;");break;
                        default:throw new Fallback();
                    }
                }
                return code.Append("default:throw Error('Invalid job branch '+p);}}}").ToString();
            }
            static bool IntegerOrBool(Type t)=>t==typeof(bool)||t==typeof(uint)||t==typeof(int);
        }
    }
}
