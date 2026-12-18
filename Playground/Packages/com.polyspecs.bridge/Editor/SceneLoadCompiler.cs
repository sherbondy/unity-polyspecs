using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Only a chain of statically known managed calls can suspend. Host
        // calls, indirect calls, protected regions and pointer lifetimes
        // finish synchronously. The same table runs outside loading, where
        // run() consumes the iterator without advancing the game clock.
        internal bool SliceSceneLoads;
        internal readonly JArray loadSteps=new JArray();
        sealed class LoadRoutine
        {
            internal int start;
            internal readonly List<int> loops=new List<int>();
            internal readonly List<(int start,int end,int target)> calls=new List<(int,int,int)>();
            internal void Call(StringBuilder body,int begin,string code)
            {
                if(!code.StartsWith("R.run(",StringComparison.Ordinal)||!code.EndsWith(")",StringComparison.Ordinal))return;
                int comma=code.IndexOf(',');
                if(comma<=6||!int.TryParse(code.Substring(6,comma-6),NumberStyles.None,CultureInfo.InvariantCulture,out int target))return;
                // Search only the operation we just emitted. Quoted source
                // strings and identically named user fields are not code.
                int position=body.ToString(begin,body.Length-begin).IndexOf(code,StringComparison.Ordinal);
                if(position>=0)calls.Add((begin+position,begin+position+code.Length,target));
            }
        }
        readonly Dictionary<int,LoadRoutine> loadRoutines=new Dictionary<int,LoadRoutine>();
        StringBuilder LinkSceneLoads(StringBuilder input)
        {
            if(!SliceSceneLoads||loadRoutines.Count==0)return input;
            // Intersect reachability from activation with reachability to
            // a loop. Arithmetic leaves remain ordinary fast functions.
            var callers=new Dictionary<int,List<int>>();
            var reachable=new HashSet<int>();
            var pending=new Queue<int>(loadRoutines.Keys.Where(i=>methods[i].Name=="Awake"||methods[i].Name=="OnEnable"));
            while(pending.Count>0){
                int source=pending.Dequeue();
                if(!reachable.Add(source))continue;
                foreach(var edge in loadRoutines[source].calls){
                    if(!loadRoutines.ContainsKey(edge.target))continue;
                    if(!callers.TryGetValue(edge.target,out var list))callers[edge.target]=list=new List<int>();
                    list.Add(source);pending.Enqueue(edge.target);
                }
            }
            foreach(int i in reachable)if(loadRoutines[i].loops.Count!=0)pending.Enqueue(i);
            var selected=new HashSet<int>();
            while(pending.Count>0){
                int i=pending.Dequeue();
                if(!selected.Add(i)||!callers.TryGetValue(i,out var list))continue;
                foreach(int source in list)pending.Enqueue(source);
            }
            if(selected.Count==0)return input;
            var edits=new List<(int offset,int count,string text)>();
            foreach(int i in selected.OrderBy(i=>i)){
                var row=loadRoutines[i];
                loadSteps.Add(i);
                edits.Add((row.start+8,0,"*"));
                foreach(int loop in row.loops)edits.Add((row.start+loop,0,"if(R.sliceDue())yield;"));
                foreach(var call in row.calls)if(selected.Contains(call.target)){
                    edits.Add((row.start+call.start,5,"(yield* R.loadCall"));
                    edits.Add((row.start+call.end,0,")"));
                }
            }
            // Retain offsets used by the exception filter linker. A method
            // with a try/catch/finally never has edits inside its body.
            var result=new StringBuilder(input.Length);
            int cursor=0,region=0;
            foreach(var edit in edits.OrderBy(e=>e.offset)){
                while(region<protectedMethods.Count&&protectedMethods[region].start<edit.offset){
                    var method=protectedMethods[region++];
                    method.start+=result.Length-cursor;
                    method.firstCase+=result.Length-cursor;
                }
                result.Append(input,cursor,edit.offset-cursor).Append(edit.text);
                cursor=edit.offset+edit.count;
            }
            while(region<protectedMethods.Count){
                var method=protectedMethods[region++];
                method.start+=result.Length-cursor;
                method.firstCase+=result.Length-cursor;
            }
            return result.Append(input,cursor,input.Length-cursor);
        }
    }
}
