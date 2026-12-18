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
        // A procedural AudioClip can be filled without retaining the full
        // decoded PCM of unrelated imported music. Trace only a single
        // basic block. Any merge, by-reference local, field, parameter or
        // unrecognized producer keeps the original sample-access policy.
        static bool GeneratedClip(List<Instruction> code,int index,HashSet<int> targets,MethodBase method)
        {
            if(method.IsStatic||method.DeclaringType?.FullName!="UnityEngine.AudioClip"||
               !(method.Name is "GetData" or "SetData"))return false;
            int slot=code[index].height-method.GetParameters().Length-1,local=-1;
            if(slot<0)return false;
            int Variable(Instruction i)=>i.operand!=null?Convert.ToInt32(i.operand,CultureInfo.InvariantCulture):
                int.Parse(i.code.Substring(i.code.Length-1),CultureInfo.InvariantCulture);
            for(int k=index-1;k>=0;k--){
                var i=code[k];
                var next=code[k+1];
                if(targets.Contains(next.offset)||i.height<0||
                   i.opcode.FlowControl==FlowControl.Branch||i.opcode.FlowControl==FlowControl.Cond_Branch||
                   i.opcode.FlowControl==FlowControl.Throw||i.opcode.FlowControl==FlowControl.Return)return false;
                if(local>=0){
                    if(i.code.StartsWith("stloc",StringComparison.Ordinal)&&Variable(i)==local){
                        slot=i.height-1;
                        if(slot<0)return false;
                        local=-1;
                    }
                    continue;
                }
                if(slot>=next.height)return false;
                if(slot<next.height-1)continue;
                if(i.code=="dup"){
                    slot=i.height-1;
                    if(slot<0)return false;
                    continue;
                }
                if(i.code.StartsWith("ldloc",StringComparison.Ordinal)&&i.code!="ldloca"){
                    local=Variable(i);
                    if(code.Any(a=>a.code=="ldloca"&&Variable(a)==local))return false;
                    continue;
                }
                if(i.code=="call"||i.code=="callvirt"){
                    if(!(i.operand is MethodInfo called)||called.ReturnType==typeof(void))continue;
                    return called.IsStatic&&called.DeclaringType==method.DeclaringType&&
                        called.Name=="Create"&&called.ReturnType==method.DeclaringType;
                }
                if(i.opcode.StackBehaviourPush!=StackBehaviour.Push0)return false;
            }
            return false;
        }
    }
}
