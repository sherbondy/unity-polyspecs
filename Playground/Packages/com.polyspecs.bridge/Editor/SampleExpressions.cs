using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using E=System.Linq.Expressions.Expression;
using Local=System.Linq.Expressions.ParameterExpression;
using Label=System.Linq.Expressions.LabelTarget;

namespace PolySpecs.Editor
{
    // Build deterministic sample buffers once. Never invoke a project
    // method in the Editor. Lower only a closed scalar subset of its player
    // IL to checked, typed expressions, with no field or engine access.
    // An unsupported instruction, data-dependent failure or exhausted quota
    // leaves the entire original callable intact in the runtime.
    internal sealed partial class ScriptCompiler
    {
        sealed class BakedClip
        {
            public string name;
            public int frequency,channels,samples;
            public float[] data;
            public bool input;
        }

        sealed class SampleBudget
        {
            int jumps=16000000,samples=16777216,strings=16384,operations=100000,transfers=33554432;
            public void Tick(){if(--jumps<0)throw new Skip();}
            void Work(){if(--operations<0)throw new Skip();}
            public System.Random Generator(int seed){Work();return new System.Random(seed);}
            public float[] Allocate(int count){
                Work();
                if(count<0||count>samples)throw new Skip();
                samples-=count;
                return new float[count];
            }
            public string Join(string a,string b){
                int n=checked((a?.Length??0)+(b?.Length??0));
                if(n>strings)throw new Skip();
                strings-=n;Work();return a+b;
            }
            public BakedClip Create(string name,int frames,int channels,int hz,bool stream){
                if(stream||name==null||channels<1||channels>8||frames<1||hz<1||hz>192000)throw new Skip();
                return new BakedClip{name=name,samples=frames,channels=channels,frequency=hz,data=Allocate(checked(frames*channels))};
            }
            public bool Transfer(BakedClip clip,float[] buffer,int first,bool write){
                if(clip.input&&write||buffer.Length==0||first<0||first>=clip.samples||
                    buffer.Length%clip.channels!=0||buffer.Length>transfers)throw new Skip();
                transfers-=buffer.Length;
                for(int i=0,k=first*clip.channels;i<buffer.Length;k=0){
                    Work();
                    int n=Math.Min(clip.data.Length-k,buffer.Length-i);
                    if(write)Array.Copy(buffer,i,clip.data,k,n);
                    else Array.Copy(clip.data,k,buffer,i,n);
                    i+=n;
                }
                return true;
            }
        }
        sealed class Skip:Exception {}

        sealed class ScalarFactory
        {
            readonly ScriptCompiler owner;
            readonly Local budget=E.Parameter(typeof(SampleBudget));
            readonly Local source=E.Parameter(typeof(BakedClip));
            Type entry;
            int remaining=6000;
            bool creates,loops;
            public ScalarFactory(ScriptCompiler compiler){owner=compiler;}
            static Type Scalar(Type t)
            {
                if(t==typeof(AudioClip))return typeof(BakedClip);
                if(t==typeof(int)||t==typeof(bool)||t==typeof(float)||t==typeof(double)||t==typeof(float[])||
                    t==typeof(string)||t==typeof(System.Random)||t==typeof(void))return t;
                throw new Skip();
            }
            static E As(E value,Type type)
            {
                if(value.Type==type)return value;
                if(type==typeof(bool)&&value.Type==typeof(int))return E.NotEqual(value,E.Constant(0));
                if(type==typeof(int)&&value.Type==typeof(bool))return E.Condition(value,E.Constant(1),E.Constant(0));
                if((type==typeof(float)||type==typeof(double)||type==typeof(int))&&
                    (value.Type==typeof(int)||value.Type==typeof(float)||value.Type==typeof(double)))return E.Convert(value,type);
                throw new Skip();
            }
            E Context(string name,params E[] args)=>E.Call(budget,typeof(SampleBudget).GetMethod(name),args);
            static readonly HashSet<string> functions=new HashSet<string>(
                ("Abs Acos Asin Atan Atan2 Ceil Ceiling CeilToInt Clamp Clamp01 Cos Cosh DeltaAngle Exp Floor FloorToInt "+
                 "InverseLerp Lerp LerpUnclamped Log Log10 Max Min MoveTowards PingPong Pow Repeat Round RoundToInt Sign Sin Sinh SmoothStep Sqrt Tan Tanh Truncate").Split(' '));
            E Invoke(MethodBase m,E[] args,int depth)
            {
                var t=m.DeclaringType;
                string name=m.Name;
                if(t==typeof(AudioClip)){
                    if(name=="Create"&&m.IsStatic&&args.Length==5&&m.GetParameters()[4].ParameterType==typeof(bool)){
                        creates=true;
                        return Context("Create",args);
                    }
                    if(!m.IsStatic&&args.Length==1&&(name is "get_channels" or "get_samples" or "get_frequency"))
                        return E.Field(args[0],name.Substring(4));
                    if(!m.IsStatic&&args.Length==3&&(name is "GetData" or "SetData"))
                        return Context("Transfer",args[0],args[1],args[2],E.Constant(name=="SetData"));
                }
                if(t==typeof(UnityEngine.Object)&&name=="get_name"&&args.Length==1)
                    return E.Field(args[0],"name");
                if(t==typeof(string)&&name=="Concat"&&args.Length==2)return Context("Join",args);
                if(t==typeof(System.Random)){
                    if(m.IsConstructor&&args.Length==1)return Context("Generator",args);
                    if(name is "Next" or "NextDouble")return E.Call(args[0],(MethodInfo)m,args.Skip(1));
                }
                if(m is MethodInfo fn&&m.IsStatic){
                    if((t==typeof(Mathf)||t==typeof(Math)||t==typeof(MathF))&&functions.Contains(name)
                        &&args.All(a=>a.Type==typeof(int)||a.Type==typeof(float)||a.Type==typeof(double)))
                        return E.Call(fn,args);
                    if(owner.scripts.Contains(t.Assembly))return Lower(fn,args,depth+1);
                }
                throw new Skip();
            }
            readonly struct Cell
            {
                public readonly Local slot;
                public readonly bool pointer;
                public Cell(Local item,bool address=false){slot=item;pointer=address;}
            }
            E Lower(MethodInfo method,E[] args,int depth)
            {
                if(depth>12||!method.IsStatic||method.DeclaringType!=entry&&method.DeclaringType.TypeInitializer!=null||method.IsGenericMethod||
                    (method.GetMethodImplementationFlags()&MethodImplAttributes.Synchronized)!=0)throw new Skip();
                var body=method.GetMethodBody();
                if(body==null||body.ExceptionHandlingClauses.Count>0||!body.InitLocals&&body.LocalVariables.Count!=0||
                    body.GetILAsByteArray().Length>16384)throw new Skip();
                var il=Read(method,body);
                if((remaining-=il.Count)<0)throw new Skip();
                var locals=body.LocalVariables.Select(l=>E.Variable(Scalar(l.LocalType))).ToArray();
                var fields=new List<Local>(locals);
                var sequence=new List<E>();
                var done=E.Label(Scalar(method.ReturnType));
                var cells=new Dictionary<(int,Type),Local>();
                var targets=new Dictionary<int,Label>();
                var incoming=new Dictionary<int,Cell[]>();
                var stack=new List<Cell>();
                int pos=0;
                void Push(E item){
                    if(item.Type==typeof(void)){sequence.Add(item);return;}
                    // Mono evaluates floating arithmetic on its F stack.
                    // An explicit conv.r4, local, argument, return or array
                    // store rounds to Single. An intermediate product does
                    // not, which matters for oscillator phase and remainder.
                    if(item.Type==typeof(float))item=E.Convert(item,typeof(double));
                    if(!cells.TryGetValue((stack.Count,item.Type),out var variable)){
                        cells[(stack.Count,item.Type)]=variable=E.Variable(item.Type);
                        fields.Add(variable);
                    }
                    sequence.Add(E.Assign(variable,item));
                    stack.Add(new Cell(variable));
                }
                Local Pop(bool pointer=false){
                    if(stack.Count==0)throw new Skip();
                    var top=stack[stack.Count-1];
                    if(top.pointer!=pointer)throw new Skip();
                    stack.RemoveAt(stack.Count-1);
                    return top.slot;
                }
                void Merge(int target){
                    if(!incoming.TryGetValue(target,out var state))incoming[target]=stack.ToArray();
                    else if(!stack.SequenceEqual(state))throw new Skip();
                }
                void Jump(int target,E condition=null){
                    Merge(target);
                    E go=E.Goto(targets[target]);
                    if(pos>=target){loops=true;go=E.Block(Context("Tick"),go);}
                    if(condition==null)stack=null;
                    sequence.Add(condition==null?go:E.IfThen(condition,go));
                }
                E Pair(string code){
                    E b=Pop(),a=Pop();
                    if(a.Type!=b.Type)throw new Skip();
                    bool unsigned=code.EndsWith(".un",StringComparison.Ordinal);
                    if(unsigned){
                        // Unordered floating-point comparisons include NaN.
                        if(a.Type==typeof(float)||a.Type==typeof(double))
                            return code switch{
                                "ble.un"=>E.Not(E.GreaterThan(a,b)),
                                "bge.un"=>E.Not(E.LessThan(a,b)),
                                "blt.un" or "clt.un"=>E.Not(E.GreaterThanOrEqual(a,b)),
                                "bgt.un" or "cgt.un"=>E.Not(E.LessThanOrEqual(a,b)),
                                "bne.un"=>E.NotEqual(a,b),_=>throw new Skip()
                            };
                        if(a.Type!=typeof(int))throw new Skip();
                        a=E.Convert(a,typeof(uint));b=E.Convert(b,typeof(uint));code=code.Substring(0,code.Length-3);
                    }
                    return code switch{
                        "add"=>E.Add(a,b),"sub"=>E.Subtract(a,b),"mul"=>E.Multiply(a,b),
                        "div"=>E.Divide(a,b),"rem"=>E.Modulo(a,b),"and"=>E.And(a,b),"or"=>E.Or(a,b),
                        "xor"=>E.ExclusiveOr(a,b),"shl"=>E.LeftShift(a,b),"shr"=>E.RightShift(a,b),
                        "beq" or "ceq"=>E.Equal(a,b),"bne"=>E.NotEqual(a,b),"ble"=>E.LessThanOrEqual(a,b),
                        "bge"=>E.GreaterThanOrEqual(a,b),"blt" or "clt"=>E.LessThan(a,b),
                        "bgt" or "cgt"=>E.GreaterThan(a,b),_=>throw new Skip()
                    };
                }
                foreach(var op in il){
                    if(op.opcode.FlowControl is System.Reflection.Emit.FlowControl.Branch or System.Reflection.Emit.FlowControl.Cond_Branch){
                        if(op.operand is not int branch)throw new Skip();
                        targets[branch]=E.Label();
                    }
                }
                var parms=method.GetParameters();
                foreach(var step in il){
                    pos=step.offset;
                    if(targets.TryGetValue(pos,out var block)){
                        if(stack==null)stack=incoming.TryGetValue(pos,out var state)?new List<Cell>(state):new List<Cell>();
                        Merge(pos);
                        sequence.Add(E.Label(block));
                    }
                    if(stack==null)throw new Skip();
                    var code=step.code;
                    int Index()=>step.operand is int n?n:code[code.Length-1]-'0';
                    switch(code){
                        case "nop":break;
                        case "ldc.i4.m1":Push(E.Constant(-1));break;
                        case "ldc.i4.0":case "ldc.i4.1":case "ldc.i4.2":case "ldc.i4.3":case "ldc.i4.4":
                        case "ldc.i4.5":case "ldc.i4.6":case "ldc.i4.7":case "ldc.i4.8":Push(E.Constant(Index()));break;
                        case "ldc.i4":case "ldc.r4":case "ldc.r8":case "ldstr":Push(E.Constant(step.operand));break;
                        case "ldloc.0":case "ldloc.1":case "ldloc.2":case "ldloc.3":case "ldloc":Push(locals[Index()]);break;
                        case "ldloca":stack.Add(new Cell(locals[Index()],true));break;
                        case "stloc.0":case "stloc.1":case "stloc.2":case "stloc.3":case "stloc":{
                            var slot=locals[Index()];
                            sequence.Add(E.Assign(slot,As(Pop(),slot.Type)));break;
                        }
                        case "ldarg.0":case "ldarg.1":case "ldarg.2":case "ldarg.3":case "ldarg":{
                            var arg=args[Index()];
                            if(parms[Index()].ParameterType.IsByRef)stack.Add(new Cell((Local)arg,true));
                            else Push(arg);
                            break;
                        }
                        case "ldind.i4":case "ldind.r4":Push(Pop(true));break;
                        case "stind.i4":case "stind.r4":{
                            var item=Pop();
                            var local=Pop(true);sequence.Add(E.Assign(local,As(item,local.Type)));break;
                        }
                        case "dup":Push(stack[stack.Count-1].pointer?throw new Skip():stack[stack.Count-1].slot);break;
                        case "pop":Pop();break;
                        case "conv.r4":Push(As(Pop(),typeof(float)));break;
                        case "conv.r8":Push(As(Pop(),typeof(double)));break;
                        case "conv.i4":Push(As(Pop(),typeof(int)));break;
                        case "neg":Push(E.Negate(Pop()));break;
                        case "not":Push(E.Not(Pop()));break;
                        case "ldlen":Push(E.ArrayLength(Pop()));break;
                        case "newarr":
                            if((Type)step.operand!=typeof(float))throw new Skip();
                            Push(Context("Allocate",Pop()));break;
                        case "ldelem.r4":{var i=Pop();Push(E.ArrayAccess(Pop(),i));break;}
                        case "stelem.r4":{
                            var v=Pop();var i=Pop();
                            sequence.Add(E.Assign(E.ArrayAccess(Pop(),i),As(v,typeof(float))));break;
                        }
                        case "br":Jump(Index());break;
                        case "brfalse":case "brtrue":{
                            var condition=As(Pop(),typeof(bool));
                            Jump(Index(),code=="brtrue"?condition:E.Not(condition));break;
                        }
                        case "call":case "callvirt":case "newobj":{
                            var fn=(MethodBase)step.operand;
                            var ps=fn.GetParameters();
                            int self=fn.IsStatic||code=="newobj"?0:1;
                            var call=new E[ps.Length+self];
                            for(int j=ps.Length-1;j>=0;j--){
                                var t=ps[j].ParameterType;
                                call[j+self]=t.IsByRef?Pop(true):As(Pop(),Scalar(t));
                                if(t.IsByRef&&call[j+self].Type!=Scalar(t.GetElementType()))throw new Skip();
                            }
                            if(self!=0)call[0]=Pop();
                            Push(Invoke(fn,call,depth));
                            break;
                        }
                        case "ret":
                            sequence.Add(done.Type==typeof(void)?E.Return(done):E.Return(done,As(Pop(),done.Type)));
                            if(stack.Count!=0)throw new Skip();
                            stack=null;break;
                        default:
                            if(step.opcode.FlowControl==System.Reflection.Emit.FlowControl.Cond_Branch)Jump(Index(),Pair(code));
                            else Push(Pair(code));
                            break;
                    }
                }
                if(stack!=null||targets.Keys.Except(il.Select(i=>i.offset)).Any())throw new Skip();
                sequence.Add(done.Type==typeof(void)?E.Label(done):E.Label(done,E.Default(done.Type)));
                return E.Block(fields,sequence);
            }

            internal Func<SampleBudget,BakedClip,BakedClip> Compile(MethodInfo m,bool takesSource)
            {
                entry=m.DeclaringType;
                var expression=Lower(m,takesSource?new E[]{source}:Array.Empty<E>(),0);
                if(!creates||!loops)throw new Skip();
                return E.Lambda<Func<SampleBudget,BakedClip,BakedClip>>(expression,budget,source).Compile();
            }
        }
        internal void PrepareAudio(JObject config,AssetCompiler assets,BuildReport report)
        {
            long available=6*1024*1024;
            var prepared=new JObject();
            var clips=(JArray)config["clips"];
            int passes=0;
            for(int id=0;id<methods.Count&&available>0&&passes<64;id++){
                if(methods[id] is not MethodInfo fn||fn.ReturnType!=typeof(AudioClip)||!fn.IsStatic||
                    !scripts.Contains(fn.DeclaringType.Assembly))continue;
                var ps=fn.GetParameters();
                if(ps.Length>1||ps.Length==1&&ps[0].ParameterType!=typeof(AudioClip))continue;
                Func<SampleBudget,BakedClip,BakedClip> make;
                try{make=new ScalarFactory(this).Compile(fn,ps.Length==1);}
                catch(Exception e) when(UnsupportedFold(e)){continue;}
                for(int j=ps.Length==0?-1:0;j<(ps.Length==0?0:clips.Count)&&passes<64;j++){
                    try{
                        BakedClip source=null;
                        byte[] bytes=null;
                        if(j>=0){
                            var raw=clips[j];
                            if((bool?)raw["raw"]!=true||!assets.sounds.TryGetValue((string)raw["track"],out bytes))continue;
                            source=new BakedClip{input=true,name=(string)raw["name"],channels=(int)raw["channels"],
                                samples=(int)raw["samples"],frequency=(int)raw["frequency"],data=new float[bytes.Length/4]};
                            Buffer.BlockCopy(bytes,0,source.data,0,bytes.Length);
                        }
                        ++passes;
                        var clip=make(new SampleBudget(),source);
                        if(clip==null||clip.input||clip.data.Any(v=>!float.IsFinite(v)))continue;
                        var pcm=new byte[checked(clip.data.Length*4)];
                        Buffer.BlockCopy(clip.data,0,pcm,0,pcm.Length);
                        int start=0,end=pcm.Length;
                        // Preserve PCM exactly. A transform can retain most
                        // of a large source track, including a truncated tail.
                        if(bytes!=null&&bytes.Length>=end){
                            while(start<end&&bytes[start]==pcm[start])start++;
                            while(end>start&&bytes[end-1]==pcm[end-1])end--;
                        }
                        if(end-start>available)continue;
                        var row=new JObject{{"samples",clip.samples},{"name",clip.name},{"frequency",clip.frequency},
                            {"channels",clip.channels},{"start",start}};
                        if(start<end){
                            var patch=new byte[end-start];
                            Buffer.BlockCopy(pcm,start,patch,0,patch.Length);
                            string key=Format.Hash(patch).Substring(0,20);
                            if(!assets.sounds.ContainsKey(key)){
                                assets.sounds.Add(key,patch);
                                report.assets["audio/prepared/"+key]=patch.Length;
                                available-=patch.Length;
                            }
                            assets.sampleTracks.Add(key);
                            row["track"]=key;
                        }
                        prepared[id.ToString()]??=new JObject();
                        if(fn.DeclaringType.TypeInitializer!=null)
                            prepared[id.ToString()]["initialize"]=Format.TypeKey(fn.DeclaringType);
                        prepared[id.ToString()][j.ToString()]=row;
                    }
                    catch(Exception e) when(UnsupportedFold(e)){}
                }
            }
            if(prepared.Count!=0)config["prepared"]=prepared;
        }
        static bool UnsupportedFold(Exception e)=>e is Skip or ArgumentException or InvalidOperationException or
            ArithmeticException or IndexOutOfRangeException or NullReferenceException or NotSupportedException or
            InvalidCastException or InvalidProgramException;
    }
}
