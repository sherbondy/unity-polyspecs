using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // CLI "div", "rem", "add" and comparison opcodes are shared by integer
        // and floating point operations. A JS typeof check cannot distinguish e.g.
        // 7 / 2 from 7f / 2f. Walk the control-flow graph using CLI stack effects.
        enum NumberKind { Other, I4, I8, Float }
        static NumberKind Kind(Type t)
        {
            if(t==null||t.IsByRef)return NumberKind.Other;
            if(t.IsEnum)t=Enum.GetUnderlyingType(t);
            if(t==typeof(float)||t==typeof(double))return NumberKind.Float;
            if(t==typeof(long)||t==typeof(ulong))return NumberKind.I8;
            return t.IsPrimitive?NumberKind.I4:NumberKind.Other;
        }
        static int Slot(Instruction i)=>i.operand is int k?k:i.code[i.code.Length-1]-'0';
        static NumberKind Result(Instruction i,NumberKind input,MethodBase owner,MethodBody body)
        {
            string op=i.code;
            if(op=="ldlen"||op=="ceq"||op.StartsWith("clt")||op.StartsWith("cgt"))return NumberKind.I4;
            if(op=="ldloca"||op=="ldarga"||op=="ldsflda"||op=="ldflda"||op=="ldelema")return NumberKind.Other;
            if(op.StartsWith("ldloc"))return Kind(body.LocalVariables[Slot(i)].LocalType);
            if(op.StartsWith("ldarg"))
            {
                int slot=Slot(i)-(owner.IsStatic?0:1);
                return slot<0?NumberKind.Other:Kind(owner.GetParameters()[slot].ParameterType);
            }
            if(op=="ldfld"||op=="ldsfld")return Kind(((FieldInfo)i.operand).FieldType);
            if(op=="ldelem"||op=="ldobj"||op=="unbox.any")return Kind((Type)i.operand);
            if(op.StartsWith("ldc.")||op.StartsWith("ldind.")||op.StartsWith("ldelem.")||op.StartsWith("conv."))
            {
                if(op.EndsWith(".ref"))return NumberKind.Other;
                if(op.Contains(".r"))return NumberKind.Float;
                if(op.EndsWith(".i8")||op.EndsWith(".u8"))return NumberKind.I8;
                return NumberKind.I4;
            }
            if(op=="neg"||op=="not"||Binary.ContainsKey(op))return input;
            return NumberKind.Other;
        }
        static void TraceTypes(List<Instruction> code,MethodBase method,MethodBody body)
        {
            var indices=new Dictionary<int,int>();
            for(int i=0;i<code.Count;i++)indices[code[i].offset]=i;
            var visited=new HashSet<int>();
            var work=new Queue<(int,List<NumberKind>)>();
            work.Enqueue((0,new List<NumberKind>()));
            foreach(var c in body.ExceptionHandlingClauses)
                if(c.Flags==ExceptionHandlingClauseOptions.Clause)
                    work.Enqueue((indices[c.HandlerOffset],new List<NumberKind>{NumberKind.Other}));
                else if(c.Flags==ExceptionHandlingClauseOptions.Finally)
                    work.Enqueue((indices[c.HandlerOffset],new List<NumberKind>()));
            while(work.Count>0)
            {
                var (index,stack)=work.Dequeue();
                void Branch(int offset)=>work.Enqueue((indices[offset],new List<NumberKind>(stack)));
                for(;index<code.Count&&visited.Add(index);index++)
                {
                    var i=code[index];
                    i.height=stack.Count;
                    if(i.code=="ret"||i.code=="throw"||i.code=="endfinally"||i.code=="rethrow")break;
                    if(i.code=="leave"){stack.Clear();Branch((int)i.operand);break;}
                    if(i.code=="dup"){stack.Add(stack[stack.Count-1]);continue;}
                    var op=i.opcode;
                    if(op==OpCodes.Newobj||op==OpCodes.Call||op==OpCodes.Callvirt)
                    {
                        var target=(MethodBase)i.operand;
                        int args=target.GetParameters().Length+(op==OpCodes.Newobj||target.IsStatic?0:1);
                        stack.RemoveRange(stack.Count-args,args);
                        if(op==OpCodes.Newobj)stack.Add(NumberKind.Other);
                        else if(target is MethodInfo result&&result.ReturnType!=typeof(void))stack.Add(Kind(result.ReturnType));
                        continue;
                    }
                    var pops=op.StackBehaviourPop;
                    if(pops==StackBehaviour.Varpop)throw new NotSupportedException("Variable stack operation "+i.code);
                    int removed=pops==StackBehaviour.Pop0?0:pops.ToString().Split('_').Length;
                    if(removed>0){
                        i.input=stack[stack.Count-removed];
                        stack.RemoveRange(stack.Count-removed,removed);
                    }
                    if(op.StackBehaviourPush!=StackBehaviour.Push0)stack.Add(Result(i,i.input,method,body));
                    if(op.FlowControl==FlowControl.Branch||op.FlowControl==FlowControl.Cond_Branch){
                        if(i.operand is int[] targets){foreach(int target in targets)Branch(target);}
                        else Branch((int)i.operand);
                        if(op.FlowControl==FlowControl.Branch)break;
                    }
                }
            }
        }
        static string Expression(Instruction ins,string token)
        {
            string op=ins.code;
            if(ins.input==NumberKind.I4){
                if(op=="mul")return "Math.imul(x,y)";
                if(op=="add"||op=="sub")return "(x"+token+"y)|0";
                if(op=="div"||op=="div.un"||op=="rem"||op=="rem.un")
                    return "R.divide(x,y,"+(op.EndsWith(".un")?1:0)+","+(op.StartsWith("rem")?1:0)+")";
                if(op=="ceq"||op=="beq"||op=="bne.un")return "(x|0)"+token+"(y|0)";
                if(op.EndsWith(".un"))return "(x>>>0)"+token+"(y>>>0)";
            }
            if(ins.input==NumberKind.I8)
                return "R.i64.op(\""+op+"\",x,y)";
            if(ins.input==NumberKind.Float&&op.EndsWith(".un"))return "(Number.isNaN(x)||Number.isNaN(y)||x"+token+"y)";
            if(op=="cgt.un")return "(y==null?x!=null:x>y)";
            return "x"+token+"y";
        }
        // Roslyn emits a pointer to a compiler-generated RVA blob for literal
        // arrays. Read only the exact primitive array described by the adjacent IL.
        static string ArrayLiteral(List<Instruction> il,int index)
        {
            if(index<3||index+1>=il.Count||il[index-1].code!="dup"||il[index-2].code!="newarr"||
                !il[index-3].code.StartsWith("ldc.i4")||!(il[index].operand is FieldInfo data)||
                (data.Attributes&FieldAttributes.HasFieldRVA)==0||!(il[index+1].operand is MethodInfo call)||
                call.DeclaringType!=typeof(System.Runtime.CompilerServices.RuntimeHelpers)||call.Name!="InitializeArray")
                throw new NotSupportedException("Unsupported field token outside a primitive array literal.");
            Type element=(Type)il[index-2].operand;
            int count=Slot(il[index-3]);
            if(count<=0||count>262144||!element.IsPrimitive||element==typeof(IntPtr)||element==typeof(UIntPtr))
                throw new NotSupportedException("Use a primitive literal array with at most 262144 elements.");
            var values=Array.CreateInstance(element,count);
            System.Runtime.CompilerServices.RuntimeHelpers.InitializeArray(values,data.FieldHandle);
            return "["+string.Join(",",values.Cast<object>().Select(v=>v is bool b?(b?"1":"0"):v is char c?((int)c).ToString(CultureInfo.InvariantCulture):Constant(v)))+"]";
        }
    }
}
