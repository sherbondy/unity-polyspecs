using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;
using System.Text;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Build loops and labelled blocks from IL, before generating any
        // JavaScript. An edge either continues an enclosing loop or breaks
        // out to a later block. Fall-through in the layout costs no jump.
        // Keep the regular program counter for unsupported control flow.
        sealed class FlowPlan
        {
            sealed class Block
            {
                internal int offset, first, last, fall=-1;
                internal readonly List<int> edges=new List<int>();
                internal readonly List<int> incoming=new List<int>();
                internal readonly StringBuilder prefix=new StringBuilder();
                internal string suffix;
            }
            sealed class Group
            {
                internal Block head;
                internal List<Group> body;
            }

            readonly Dictionary<int,Block> graph=new Dictionary<int,Block>();
            readonly HashSet<int> headers=new HashSet<int>();
            readonly HashSet<int> exits=new HashSet<int>();
            readonly List<Instruction> il;
            readonly List<ExceptionHandlingClause> regions;
            internal readonly List<int> order=new List<int>();
            internal readonly string[] before,jumps;
            internal string tail;

            FlowPlan(List<Instruction> code,List<ExceptionHandlingClause> clauses)
            {
                il=code;
                regions=clauses;
                before=new string[il.Count];
                jumps=new string[il.Count];
            }

            // The CLI emits constrained IDisposable.Dispose in a finally for
            // foreach, including for List<T>.Enumerator. Elide only the exact
            // no-op in the installed BCL. Custom enumerators, other cleanup,
            // filters and usage-instrumented methods retain their handlers.
            static bool EmptyDispose(List<Instruction> code,MethodBody body,ExceptionHandlingClause c)
            {
                if(c.Flags!=ExceptionHandlingClauseOptions.Finally)return false;
                int at=code.FindIndex(i=>i.offset==c.HandlerOffset);
                if(at<0||at+3>=code.Count||code[at].code!="ldloca"||
                    code[at+1].code!="constrained."||!(code[at+1].operand is Type type)||
                    !type.IsGenericType||type.GetGenericTypeDefinition()!=typeof(List<>.Enumerator)||
                    body.LocalVariables[Convert.ToInt32(code[at].operand)].LocalType!=type||
                    code[at+2].code!="callvirt"||!(code[at+2].operand is MethodInfo method)||
                    method.DeclaringType!=typeof(IDisposable)||method.Name!="Dispose")return false;
                // Debug assemblies can keep a sequence point after the call.
                int end=at+3;
                while(end<code.Count&&code[end].code=="nop")end++;
                if(end==code.Count||code[end].code!="endfinally"||
                    code[end].offset+1!=c.HandlerOffset+c.HandlerLength)return false;
                var bytes=type.GetMethod("Dispose",Type.EmptyTypes)?.GetMethodBody()?.GetILAsByteArray();
                return bytes!=null&&bytes.Length>0&&bytes[bytes.Length-1]==OpCodes.Ret.Value&&
                    bytes.Take(bytes.Length-1).All(op=>op==OpCodes.Nop.Value);
            }

            internal static FlowPlan TryBuild(List<Instruction> il,MethodBody body,HashSet<int> targets,
                List<ExceptionHandlingClause> clauses,bool instrumented)
            {
                // Bound recursion on adversarial or machine-generated control
                // flow. Switch tables and pointer lifetimes take the usual path.
                if(targets.Count>128||il.Count>4096||clauses.Count>16||
                    il.Any(i=>i.code=="switch"||i.code=="jmp")||
                    clauses.Count!=0&&(instrumented||clauses.Any(c=>!EmptyDispose(il,body,c))))return null;
                var plan=new FlowPlan(il,clauses);
                if(!plan.Build(targets))return null;
                return plan;
            }

            static bool Branch(Instruction i)=>i.code is "br" or "leave"||
                i.opcode.FlowControl==FlowControl.Cond_Branch;

            bool Build(HashSet<int> targets)
            {
                Block last=null;
                bool terminal=false;
                for(int i=0;i<il.Count;i++){
                    var op=il[i];
                    if(op.height<0)continue;
                    if(targets.Contains(op.offset)){
                        if(last!=null&&!terminal)last.edges.Add(last.fall=op.offset);
                        last=new Block{offset=op.offset,first=i};
                        graph.Add(op.offset,last);
                        terminal=false;
                    }
                    if(last==null||terminal)return false;
                    last.last=i;
                    if(Branch(op)){
                        if(!(op.operand is int target))return false;
                        last.edges.Add(target);
                    }
                    terminal=op.code is "br" or "leave" or "ret" or "throw" or "endfinally";
                }
                if(!terminal||!graph.ContainsKey(0))return false;
                // The only handlers admitted above are side-effect-free. They
                // have no normal predecessor. Never fold a jump into a handler.
                var live=new HashSet<int>();
                var work=new Stack<int>();
                work.Push(0);
                while(work.Count>0){
                    int id=work.Pop();
                    if(!live.Add(id))continue;
                    if(!graph.TryGetValue(id,out var block)||
                        regions.Any(c=>id>=c.HandlerOffset&&id<c.HandlerOffset+c.HandlerLength))return false;
                    foreach(int edge in block.edges)work.Push(edge);
                }
                foreach(int id in live)foreach(int edge in graph[id].edges)graph[edge].incoming.Add(id);
                var root=Groups(live,0,0);
                if(root==null||root.Count==0||root[0].head.offset!=0)return false;
                var layout=new List<Block>();
                Render(root,null,-1,layout);
                if(exits.Count!=0)return false;
                var prefix=new StringBuilder();
                foreach(var block in layout){
                    prefix.Append(block.prefix);
                    before[block.first]=prefix.ToString();
                    prefix.Clear();
                    for(int i=block.first;i<=block.last;i++)if(il[i].height>=0)order.Add(i);
                    prefix.Append(block.suffix);
                }
                tail=prefix.ToString();
                return order.Count>0;
            }

            // Tarjan's algorithm returns components in reverse topological
            // order. A loop with a single entry can be opened at its header,
            // removing that node before discovering the nested loops.
            List<Group> Groups(HashSet<int> region,int first,int depth)
            {
                if(depth>24)return null;
                var stack=new Stack<int>();
                var active=new HashSet<int>();
                var seen=new Dictionary<int,int>();
                var parts=new List<HashSet<int>>();
                int Visit(int id){
                    int index=seen.Count,low=index;
                    seen.Add(id,index);
                    active.Add(id);
                    stack.Push(id);
                    foreach(int edge in graph[id].edges){
                        if(!region.Contains(edge))continue;
                        if(!seen.TryGetValue(edge,out int rank))low=Math.Min(low,Visit(edge));
                        else if(active.Contains(edge))low=Math.Min(low,rank);
                    }
                    if(low==index){
                        var part=new HashSet<int>();
                        int next;
                        do{
                            next=stack.Pop();
                            part.Add(next);
                            active.Remove(next);
                        }while(next!=id);
                        parts.Add(part);
                    }
                    return low;
                }
                if(region.Contains(first))Visit(first);
                foreach(int id in region.OrderBy(i=>i))if(!seen.ContainsKey(id))Visit(id);
                var groups=new List<Group>();
                parts.Reverse();
                foreach(var part in parts){
                    int id=part.First();
                    var group=new Group();
                    if(part.Count!=1||graph[id].edges.Contains(id)){
                        var entries=part.Where(n=>n==0||graph[n].incoming.Any(k=>!part.Contains(k))).ToList();
                        if(entries.Count!=1)return null;
                        id=entries[0];
                        part.Remove(id);
                        group.body=Groups(part,-1,depth+1);
                        if(group.body==null)return null;
                    }
                    group.head=graph[id];
                    groups.Add(group);
                }
                return groups;
            }

            string Jump(int target,int next)
            {
                if(target==next)return "";
                if(headers.Contains(target))return "continue L"+target+";";
                exits.Add(target);
                return "break B"+target+";";
            }

            void EmitBlock(Block block,int next,List<Block> layout)
            {
                layout.Add(block);
                for(int i=block.first;i<=block.last;i++){
                    var op=il[i];
                    if(op.height<0||!Branch(op))continue;
                    string check="";
                    if(regions.Count>0){
                        // Preserve the original charge for each taken branch
                        // and every trivial finally entered on a normal leave.
                        int cost=1;
                        if(op.code=="leave")foreach(var c in regions)
                            if(op.offset>=c.TryOffset&&op.offset<c.TryOffset+c.TryLength&&
                               ((int)op.operand<c.TryOffset||(int)op.operand>=c.TryOffset+c.TryLength))cost++;
                        check=cost==1?"R.step();":"R.step("+cost+");";
                    }
                    bool terminal=op.code is "br" or "leave";
                    jumps[i]=check+Jump((int)op.operand,terminal?next:-1);
                }
                if(block.fall>=0)block.suffix=Jump(block.fall,next);
            }

            void Render(List<Group> groups,Block header,int next,List<Block> layout)
            {
                int start=layout.Count;
                if(header!=null)EmitBlock(header,groups.Count==0?next:groups[0].head.offset,layout);
                for(int i=0;i<groups.Count;i++){
                    var g=groups[i];
                    int after=i+1<groups.Count?groups[i+1].head.offset:next;
                    if(g.body==null)EmitBlock(g.head,after,layout);
                    else{
                        int id=g.head.offset;
                        headers.Add(id);
                        Render(g.body,g.head,id,layout);
                        // Keep breaks between siblings inside this loop.
                        g.head.prefix.Insert(0,"L"+id+":for(;;){");
                        layout[layout.Count-1].suffix+="}";
                        headers.Remove(id);
                    }
                }
                // Each forward jump exits a labelled region ending immediately
                // before its destination. Labels outside this region remain for
                // the caller, including breaks out of multiple nested loops.
                foreach(var group in groups){
                    int id=group.head.offset;
                    if(!exits.Remove(id))continue;
                    group.head.prefix.Insert(0,"}");
                    layout[start].prefix.Insert(0,"B"+id+":{");
                }
            }
        }
    }
}
