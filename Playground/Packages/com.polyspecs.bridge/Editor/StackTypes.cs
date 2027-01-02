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
        enum NumberKind { Other, I4, I8, Single, Double, Address, NativeCell }
        // ldind.i / stind.i also serve IntPtr and UIntPtr byrefs. Preserve
        // their typed storage, including across dup and a local ref alias.
        // T* and ref T* still need a checked pointer load or store.
        static NumberKind AddressOfKind(Type element)=>element==typeof(IntPtr)||element==typeof(UIntPtr)
            ?NumberKind.NativeCell:NumberKind.Address;
        static bool Floating(NumberKind kind)=>kind is NumberKind.Single or NumberKind.Double;
        static NumberKind Kind(Type t)
        {
            if(t==null)return NumberKind.Other;
            if(t.IsByRef)return AddressOfKind(t.GetElementType());
            if(t.IsPointer)return NumberKind.Address;
            if(t.IsEnum)t=Enum.GetUnderlyingType(t);
            if(t==typeof(float))return NumberKind.Single;
            if(t==typeof(double))return NumberKind.Double;
            if(t==typeof(long)||t==typeof(ulong))return NumberKind.I8;
            return t.IsPrimitive?NumberKind.I4:NumberKind.Other;
        }
        static int Slot(Instruction i)=>i.operand is int k?k:i.code[i.code.Length-1]-'0';
        static NumberKind Result(Instruction i,NumberKind input,MethodBase owner,MethodBody body)
        {
            string op=i.code;
            if(op=="ldlen"||op=="ceq"||op.StartsWith("clt")||op.StartsWith("cgt"))return NumberKind.I4;
            if(op=="ldloca")return AddressOfKind(body.LocalVariables[Slot(i)].LocalType);
            if(op=="ldarga"){
                int index=Slot(i)-(owner.IsStatic?0:1);
                return index<0?NumberKind.Address:AddressOfKind(owner.GetParameters()[index].ParameterType);
            }
            if(op=="ldsflda"||op=="ldflda")return AddressOfKind(((FieldInfo)i.operand).FieldType);
            if(op=="ldelema")return AddressOfKind((Type)i.operand);
            if(op=="unbox"&&AddressOfKind((Type)i.operand)==NumberKind.NativeCell)return NumberKind.NativeCell;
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
                if(op.EndsWith(".r4"))return NumberKind.Single;
                if(op.EndsWith(".r8")||op=="conv.r.un")return NumberKind.Double;
                if(op.EndsWith(".i8")||op.EndsWith(".u8")||op.EndsWith(".i8.un")||op.EndsWith(".u8.un"))return NumberKind.I8;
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
            foreach(var c in body.ExceptionHandlingClauses){
                if(c.Flags==ExceptionHandlingClauseOptions.Filter)
                    work.Enqueue((indices[c.FilterOffset],new List<NumberKind>{NumberKind.Other}));
                if(c.Flags==ExceptionHandlingClauseOptions.Clause||c.Flags==ExceptionHandlingClauseOptions.Filter)
                    work.Enqueue((indices[c.HandlerOffset],new List<NumberKind>{NumberKind.Other}));
                else if(c.Flags==ExceptionHandlingClauseOptions.Finally||c.Flags==ExceptionHandlingClauseOptions.Fault)
                    work.Enqueue((indices[c.HandlerOffset],new List<NumberKind>()));
            }
            while(work.Count>0)
            {
                var (index,stack)=work.Dequeue();
                void Branch(int offset)=>work.Enqueue((indices[offset],new List<NumberKind>(stack)));
                for(;index<code.Count&&visited.Add(index);index++)
                {
                    var i=code[index];
                    i.height=stack.Count;
                    if(i.code=="ret"||i.code=="throw"||i.code=="endfinally"||i.code=="endfilter"||i.code=="rethrow")break;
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
                    int removed=pops==StackBehaviour.Pop0?i.consumed:pops.ToString().Split('_').Length;
                    if(removed>0){
                        i.input=stack[stack.Count-removed];
                        if(i.input==NumberKind.NativeCell&&i.code is not ("ldind.i" or "stind.i"))
                            i.input=NumberKind.Address;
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
        // IL carries Int32 and UInt32 (and narrower integral types) in
        // identical stack slots. Reapply the declared type on storage and
        // signed/unsigned loads instead of inferring it from a JS number.
        static string NumericSlot(string v,Type type)
        {
            // Mono keeps intermediate arithmetic on the evaluation stack in
            // extended precision. Storing a Single rounds it, which can change
            // loop termination and the topology of generated curves and meshes.
            if(type==typeof(float))return "f32("+v+")";
            if(type.IsEnum)type=Enum.GetUnderlyingType(type);
            if(type==typeof(int))return "("+v+"|0)";
            if(type==typeof(uint))return "("+v+">>>0)";
            if(type==typeof(byte))return "("+v+"&255)";
            if(type==typeof(sbyte))return "("+v+"<<24>>24)";
            if(type==typeof(short))return "("+v+"<<16>>16)";
            if(type==typeof(ushort))return "("+v+"&65535)";
            return v;
        }
        static string NumericLoad(string v,string opcode)
        {
            if(opcode.EndsWith(".r4"))return NumericSlot(v,typeof(float));
            if(opcode.EndsWith(".i4"))return NumericSlot(v,typeof(int));
            if(opcode.EndsWith(".u4"))return NumericSlot(v,typeof(uint));
            if(opcode.EndsWith(".i2"))return NumericSlot(v,typeof(short));
            if(opcode.EndsWith(".u2"))return NumericSlot(v,typeof(ushort));
            if(opcode.EndsWith(".i1"))return NumericSlot(v,typeof(sbyte));
            if(opcode.EndsWith(".u1"))return NumericSlot(v,typeof(byte));
            return v;
        }
        static string Expression(Instruction ins,string token,string x="x",string y="y",string round=null)
        {
            string op=ins.code;
            if(ins.input==NumberKind.I4){
                if(op.Contains(".ovf"))return "R.checked32("+Format.Quote(op.Substring(0,3))+","+x+","+y+","+(op.EndsWith(".un")?"true":"false")+")";
                if(op=="mul")return "Math.imul("+x+","+y+")";
                if(op=="add"||op=="sub")return "("+x+token+y+")|0";
                if(op=="div"||op=="div.un"||op=="rem"||op=="rem.un")
                    return "R.divide("+x+","+y+","+(op.EndsWith(".un")?1:0)+","+(op.StartsWith("rem")?1:0)+")";
                if(op=="ceq"||op=="beq"||op=="bne.un")return "("+x+"|0)"+token+"("+y+"|0)";
                if(op.EndsWith(".un"))return "("+x+">>>0)"+token+"("+y+">>>0)";
                if(op.StartsWith("c")||op.StartsWith("b"))return "("+x+"|0)"+token+"("+y+"|0)";
            }
            if(ins.input==NumberKind.I8)
                return "R.i64.op(\""+op+"\","+x+","+y+")";
            // Managed player code may keep extended intermediates on the
            // evaluation stack. Stores, calls and conv.r4 narrow separately.
            // Explicit single-precision kernels select operation rounding.
            if(round!=null&&ins.input==NumberKind.Single&&op is "add" or "sub" or "mul" or "div" or "rem")
                return round+"("+x+token+y+")";
            if(Floating(ins.input)&&op.EndsWith(".un"))return "(Number.isNaN("+x+")||Number.isNaN("+y+")||"+x+token+y+")";
            if(op=="cgt.un")return "("+y+"==null?"+x+"!=null:"+x+">"+y+")";
            return x+token+y;
        }
        // Roslyn emits a pointer to a compiler-generated RVA blob for literal
        // arrays. Read only the exact primitive array described by the adjacent IL.
        string ArrayLiteral(List<Instruction> il,int index)
        {
            if(index<3||index+1>=il.Count||il[index-1].code!="dup"||
                !(il[index].operand is FieldInfo data)||
                (data.Attributes&FieldAttributes.HasFieldRVA)==0||!(il[index+1].operand is MethodInfo call)||
                call.DeclaringType!=typeof(System.Runtime.CompilerServices.RuntimeHelpers)||call.Name!="InitializeArray")
                throw new NotSupportedException("Unsupported field token outside a primitive array literal.");
            var allocation=il[index-2];
            Type element;
            int rank;
            if(allocation.code=="newarr"&&allocation.operand is Type item){
                element=item;rank=1;
            }else if(allocation.code=="newobj"&&allocation.operand is ConstructorInfo ctor&&
                ctor.DeclaringType.IsArray&&ctor.DeclaringType.GetArrayRank()==ctor.GetParameters().Length){
                element=ctor.DeclaringType.GetElementType();rank=ctor.DeclaringType.GetArrayRank();
            }else throw new NotSupportedException("Use an adjacent literal array allocation.");
            int count=1;
            if(rank>8||index<rank+2)throw new NotSupportedException("Unsupported array rank.");
            for(int k=0;k<rank;k++){
                var size=il[index-3-k];
                if(!size.code.StartsWith("ldc.i4",StringComparison.Ordinal)||size.code=="ldc.i4.m1")
                    throw new NotSupportedException("Only constant dimensions are supported for array literals.");
                int length=Slot(size);
                if(length<=0||length>262144/count)throw new NotSupportedException("Array literal exceeds the element limit.");
                count*=length;
            }
            // A constant enum array uses the same RVA blob as the underlying
            // integer storage, including signed and non-Int32 element types.
            if(element.IsEnum)element=Enum.GetUnderlyingType(element);
            if(count<=0||count>262144||!element.IsPrimitive||element==typeof(IntPtr)||element==typeof(UIntPtr))
                throw new NotSupportedException("Use a primitive literal array with at most 262144 elements.");
            var values=Array.CreateInstance(element,count);
            System.Runtime.CompilerServices.RuntimeHelpers.InitializeArray(values,data.FieldHandle);
            // Emit the two 32-bit words directly. A decimal JS literal loses
            // the low bits of 64-bit lookup tables before the first read.
            if(element==typeof(ulong)||element==typeof(long)){
                UsesInt64=true;
                return "["+string.Join(",",values.Cast<object>().Select(item=>{
                    var bits=item is ulong u?unchecked((long)u):(long)item;
                    return "R.i64.make("+unchecked((uint)bits)+","+(bits>>32)+")";
                }))+"]";
            }
            return "["+string.Join(",",values.Cast<object>().Select(v=>v is bool b?(b?"1":"0"):v is char c?((int)c).ToString(CultureInfo.InvariantCulture):Constant(v)))+"]";
        }
    }
}
