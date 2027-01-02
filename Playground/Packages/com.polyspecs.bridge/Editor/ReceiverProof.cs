using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // One unguarded reference, including ldvirtftn and synthetic
        // callbacks, is enough to require a real implementation.
        MethodInfo guardedVirtual;
        readonly HashSet<MethodInfo> requiresReceiver = new HashSet<MethodInfo>();

        static bool StackEffect(Instruction step,out int pop,out int push)
        {
            if(step.code is "newobj" or "call" or "callvirt"){
                var target=(MethodBase)step.operand;
                pop=target.GetParameters().Length+(step.code=="newobj"||target.IsStatic?0:1);
                push=step.code=="newobj"||target is MethodInfo result&&result.ReturnType!=typeof(void)?1:0;
                return true;
            }
            var p=step.opcode.StackBehaviourPop;
            var q=step.opcode.StackBehaviourPush;
            pop=p==StackBehaviour.Pop0?step.consumed:p.ToString().Split('_').Length;
            push=q==StackBehaviour.Push0?0:1;
            return p!=StackBehaviour.Varpop&&q is not (StackBehaviour.Varpush or StackBehaviour.Push1_push1);
        }

        // Prove a null test on the actual receiver of each callvirt. This is
        // evidence for a vacant dispatch slot, never a reason to remove a
        // branch, elide argument evaluation or replace a managed method.
        //
        // A positive number identifies a location. Its negative represents
        // a test for null. A separate fact set contains the locations tested
        // non-null on every incoming edge. Zero is unknown. A value already
        // loaded on the stack keeps its proof across calls and stores even
        // when we can no longer reuse the location which produced it.
        sealed class ReceiverProof
        {
            const int Null=-1, Held=1;
            const int Members=262144;
            readonly Dictionary<(int,FieldInfo),int> paths=new Dictionary<(int,FieldInfo),int>();
            readonly Dictionary<int,int> index=new Dictionary<int,int>();
            readonly HashSet<int> proven=new HashSet<int>();
            readonly HashSet<int> escaped=new HashSet<int>();
            readonly Queue<int> queue=new Queue<int>();
            readonly int[][] inputs;
            readonly HashSet<int>[] facts;
            readonly int[] values;
            readonly bool[] queued;
            readonly int locals;
            readonly bool[] duplicated;
            readonly IList<Instruction> il;
            bool valid=true;
            static int Local(int slot)=>2+2*slot;
            static int Arg(int slot)=>3+2*slot;

            ReceiverProof(IList<Instruction> code,MethodBody body)
            {
                il=code;locals=body.LocalVariables.Count;
                values=new int[locals+body.MaxStackSize];
                inputs=new int[code.Count][];
                facts=new HashSet<int>[code.Count];
                queued=new bool[code.Count];
                duplicated=new bool[code.Count];
                for(int i=0;i<code.Count;i++){
                    var op=code[i];
                    index.Add(op.offset,i);
                    if(op.code=="ldloca")escaped.Add(Local(Slot(op)));
                    if(op.code=="ldarga")escaped.Add(Arg(Slot(op)));
                }
            }

            // Expressions with unresolved aliases do not carry a proof.
            // In particular a property getter is not the same as a field.
            int Member(int parent,FieldInfo field)
            {
                if(parent<=Held)return 0;
                if(!paths.TryGetValue((parent,field),out int id)){
                    if(paths.Count>=2048)return 0;
                    id=Members+paths.Count;
                    paths.Add((parent,field),id);
                }
                return id;
            }

            void Edge(int dest,int top,int nonNull=0,bool duplicate=false)
            {
                if((uint)dest>=il.Count||top!=locals+il[dest].height){valid=false;return;}
                bool add=nonNull>Held&&proven.Add(nonNull);
                if(inputs[dest]==null){
                    duplicated[dest]=duplicate;
                    inputs[dest]=new int[top];
                    Array.Copy(values,inputs[dest],top);
                    facts[dest]=new HashSet<int>(proven);
                }else{
                    var prior=facts[dest];
                    int count=prior.Count;
                    prior.IntersectWith(proven);
                    bool changed=prior.Count!=count||duplicated[dest]&&!duplicate;
                    duplicated[dest]&=duplicate;
                    var row=inputs[dest];
                    for(int i=0;i<top;i++){
                        if(row[i]==0||row[i]==values[i])continue;
                        row[i]=0;changed=true;
                    }
                    if(!changed){
                        if(add)proven.Remove(nonNull);
                        return;
                    }
                }
                if(add)proven.Remove(nonNull);
                if(queued[dest])return;
                queued[dest]=true;
                queue.Enqueue(dest);
            }

            void Target(int offset,int top,int tested=0)
            {
                if(index.TryGetValue(offset,out int dest))Edge(dest,top,tested);
                else valid=false;
            }

            // An unmodelled write, callback, pointer operation or call may
            // mutate fields or addresses that escaped. Ordinary locals
            // and argument values remain independent of those changes.
            // Reassigning one ordinary local only invalidates that local
            // and its dependent field paths.
            void Forget(int top,int slot=0)
            {
                bool Drop(int p)=>p>=Members||p==slot||slot==0&&escaped.Contains(p);
                for(int i=0;i<top;i++){
                    int key=values[i];
                    if(Math.Abs(key)>Held&&Drop(Math.Abs(key)))
                        values[i]=proven.Contains(key)?Held:0;
                }
                proven.RemoveWhere(Drop);
            }

            public static HashSet<int> Find(List<Instruction> code,MethodBody body)
            {
                if(code.Count==0||(long)code.Count*(body.MaxStackSize+body.LocalVariables.Count+1)>262144||
                   !code.Any(x=>x.height>=0&&x.opcode.FlowControl==FlowControl.Cond_Branch)||
                   !code.Any(x=>x.height>=0&&x.code=="callvirt"&&x.operand is MethodInfo target&&target.IsVirtual&&target.DeclaringType.IsAbstract))
                    return null;
                return new ReceiverProof(code,body).Run(body);
            }

            HashSet<int> Run(MethodBody body)
            {
                Edge(0,locals);
                foreach(var region in body.ExceptionHandlingClauses){
                    bool filter=region.Flags==ExceptionHandlingClauseOptions.Filter;
                    if(filter)Target(region.FilterOffset,locals+1);
                    Target(region.HandlerOffset,locals+(filter||region.Flags==ExceptionHandlingClauseOptions.Clause?1:0));
                }
                int budget=1048576;
                while(queue.Count>0){
                    if(!valid||(budget-=values.Length+1)<0)return null;
                    int i=queue.Dequeue();
                    queued[i]=false;
                    var step=il[i];
                    int top=inputs[i].Length;
                    if(top>values.Length||facts[i].Count>64)return null;
                    Array.Copy(inputs[i],values,top);
                    proven.Clear();proven.UnionWith(facts[i]);
                    string op=step.code;
                    if(op is "throw" or "rethrow" or "ret" or "endfinally" or "endfilter")continue;
                    if(op=="leave"){
                        Array.Clear(values,0,locals);proven.Clear();
                        Target((int)step.operand,locals);continue;
                    }
                    if(op=="br"){Target((int)step.operand,top);continue;}
                    if(op=="dup"){
                        if(top<locals+1||top>=values.Length)return null;
                        values[top]=values[top-1];Edge(i+1,top+1,duplicate:true);continue;
                    }
                    if(!StackEffect(step,out int pop,out int push)||top-pop<locals||top-pop+push>values.Length)return null;
                    top-=pop;
                    int x=pop>0?values[top]:0,y=pop>1?values[top+1]:0;
                    if(step.opcode.FlowControl==FlowControl.Cond_Branch){
                        if(step.operand is int[] targets){
                            foreach(int at in targets)Target(at,top);
                            Edge(i+1,top);continue;
                        }
                        int other=x==Null?y:y==Null?x:0;
                        int test=op switch{
                            "brtrue"=>x,"brfalse"=>-x,
                            "beq"=>-other,"bne.un"=>other,_=>0
                        };
                        // A conditional access often checks a copy of a getter
                        // result (call, dup, brtrue). The surviving stack value
                        // is the same receiver on every incoming dup edge. A
                        // second evaluation of that getter has no such proof.
                        if(duplicated[i]&&top>locals&&x==0&&op is "brtrue" or "brfalse"){
                            if(op=="brtrue")values[top-1]=Held;
                            Target((int)step.operand,top);
                            values[top-1]=op=="brfalse"?Held:0;
                            Edge(i+1,top);
                            continue;
                        }
                        Target((int)step.operand,top,test);
                        Edge(i+1,top,-test);continue;
                    }
                    int value=0;
                    if(op=="ldnull"||SmallConstant(step)==0)value=Null;
                    else if(op=="ceq")value=x==Null?-y:y==Null?-x:0;
                    else if(op=="cgt.un"&&y==Null)value=x;
                    else if(op.StartsWith("ldarg",StringComparison.Ordinal))value=Arg(Slot(step));
                    else if(op.StartsWith("ldloc",StringComparison.Ordinal)){
                        int slot=Slot(step);
                        if((uint)slot>=locals)return null;
                        value=op!="ldloca"&&values[slot]!=0?values[slot]:Local(slot);
                    }else if(op.StartsWith("stloc",StringComparison.Ordinal)){
                        int slot=Slot(step);
                        if((uint)slot>=locals)return null;
                        var type=body.LocalVariables[slot].LocalType;
                        bool checkedCopy=x==Held||proven.Contains(x);
                        // Debug builds often spill a comparison to a bool.
                        // A copied reference has storage of its own.
                        bool predicate=type==typeof(bool)&&Math.Abs(x)>Held&&Math.Abs(x)!=Local(slot);
                        Forget(top,Local(slot));
                        values[slot]=predicate?x:0;
                        if(checkedCopy&&!type.IsValueType)proven.Add(Local(slot));
                    }else if(op=="starg")Forget(top,Arg(Slot(step)));
                    else if(op is "ldfld" or "ldflda")value=Member(x,(FieldInfo)step.operand);
                    else if(op is "ldsfld" or "ldsflda")value=Member(Members-1,(FieldInfo)step.operand);
                    else if(op is "call" or "newobj" or "callvirt" or "initobj" or "cpobj" or "cpblk" or "initblk" or "volatile."||
                        op.StartsWith("st",StringComparison.Ordinal))Forget(top);
                    if(push>0)values[top++]=value;
                    Edge(i+1,top);
                }
                if(!valid)return null;
                var calls=new HashSet<int>();
                for(int i=0;i<il.Count;i++){
                    var row=inputs[i];
                    if(row==null||il[i].code!="callvirt"||il[i].operand is not MethodInfo m||!m.IsVirtual||!m.DeclaringType.IsAbstract)continue;
                    int at=row.Length-m.GetParameters().Length-1;
                    if(at<locals)continue;
                    int receiver=row[at];
                    if(receiver==Held||facts[i].Contains(receiver))calls.Add(i);
                }
                return calls;
            }
        }
    }
}
