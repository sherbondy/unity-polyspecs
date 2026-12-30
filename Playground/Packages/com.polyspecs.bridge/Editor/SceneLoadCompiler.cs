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
        // Keep arithmetic and ordinary gameplay as plain JS functions.
        // Only direct managed call chains leading to a suspension point
        // need to retain their IL stack. Never retain an unsafe pointer.
        internal bool SliceSceneLoads;
        internal readonly JArray loadSteps=new JArray(),renderSteps=new JArray();
        sealed class LoadRoutine
        {
            internal int start;
            internal bool guarded;
            internal readonly List<int> loops=new List<int>();
            internal readonly List<(int start,int end,int target)> calls=new List<(int,int,int)>();
            internal readonly List<(int start,int end)> reads=new List<(int,int)>();
            internal void Call(StringBuilder body,int begin,string code)
            {
                if(!code.EndsWith(")",StringComparison.Ordinal))return;
                bool pixels=code.StartsWith("R.call(\"Texture2D\",\"ReadPixels\",",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"ScreenCapture\",\"CaptureScreenshotAsTexture\",",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"ScreenCapture\",\"CaptureScreenshotIntoRenderTexture\",",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"Graphics\",\"CopyTexture\",",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"Graphics\",\"ExecuteCommandBuffer\",",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"RenderTexture\",\"ConvertToEquirect\",",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"RenderTexture\",\"GenerateMips\",",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"Rendering.AsyncGPUReadback\",\"Request",StringComparison.Ordinal)||
                    code.StartsWith("R.call(\"Graphics\",\"Blit\",",StringComparison.Ordinal);
                int target=-1;
                if(!pixels){
                    if(!code.StartsWith("R.run(",StringComparison.Ordinal))return;
                    int comma=code.IndexOf(',');
                    if(comma<=6||!int.TryParse(code.Substring(6,comma-6),NumberStyles.None,CultureInfo.InvariantCulture,out target))return;
                }
                // Search only the operation emitted for this instruction.
                // Neither quoted user strings nor metadata are code.
                int offset=body.ToString(begin,body.Length-begin).IndexOf(code,StringComparison.Ordinal);
                if(offset<0)return;
                int position=begin+offset;
                if(pixels)reads.Add((position,position+code.Length));
                else calls.Add((position,position+code.Length,target));
            }
        }
        readonly Dictionary<int,LoadRoutine> loadRoutines=new Dictionary<int,LoadRoutine>();
        StringBuilder LinkSceneLoads(StringBuilder input)
        {
            if(!needsFrames&&(loadRoutines.Count==0||!SliceSceneLoads&&!loadRoutines.Values.Any(r=>r.reads.Count!=0)))return input;
            var callers=new Dictionary<int,List<int>>();
            foreach(var pair in loadRoutines){
                foreach(var edge in pair.Value.calls){
                    if(!loadRoutines.ContainsKey(edge.target))continue;
                    if(!callers.TryGetValue(edge.target,out var list))callers[edge.target]=list=new List<int>();
                    list.Add(pair.Key);
                }
            }
            HashSet<int> Trace(IEnumerable<int> ends,HashSet<int> allowed=null)
            {
                var pending=new Queue<int>(ends);
                var result=new HashSet<int>();
                while(pending.Count>0){
                    int i=pending.Dequeue();
                    if(allowed!=null&&!allowed.Contains(i)||!result.Add(i)||!callers.TryGetValue(i,out var list))continue;
                    foreach(int source in list)pending.Enqueue(source);
                }
                return result;
            }
            // Only suspend loading at safe back edges outside try blocks.
            var reachable=new HashSet<int>();
            if(SliceSceneLoads){
                var queue=new Queue<int>(loadRoutines.Keys.Where(i=>methods[i].Name=="Awake"||methods[i].Name=="OnEnable"));
                while(queue.Count>0){
                    int i=queue.Dequeue();
                    if(!loadRoutines.TryGetValue(i,out var method)||method.guarded||!reachable.Add(i))continue;
                    foreach(var edge in method.calls)queue.Enqueue(edge.target);
                }
            }
            var loading=Trace(reachable.Where(i=>loadRoutines[i].loops.Count!=0),reachable);
            var drawing=Trace(loadRoutines.Keys.Where(i=>loadRoutines[i].reads.Count!=0));
            var selected=new HashSet<int>(loading);
            selected.UnionWith(drawing);
            if(selected.Count==0&&!needsFrames)return input;
            var edits=new List<(int offset,int count,string text)>();
            if(needsFrames)foreach(var site in frameSites)edits.Add((site.offset,0,"R.frames.at("+site.pc+");"));
            foreach(int i in selected.OrderBy(i=>i)){
                var row=loadRoutines[i];
                if(loading.Contains(i))loadSteps.Add(i);
                if(drawing.Contains(i))renderSteps.Add(i);
                edits.Add((row.start+8,0,"*"));
                if(loading.Contains(i))
                    foreach(int loop in row.loops)edits.Add((row.start+loop,0,"if(R.sliceDue())yield;"));
                foreach(var call in row.calls)if(selected.Contains(call.target)){
                    edits.Add((row.start+call.start,5,"(yield* R.loadCall"));
                    edits.Add((row.start+call.end,0,")"));
                }
                foreach(var read in row.reads){
                    edits.Add((row.start+read.start,6,"(yield* R.pixelCall"));
                    edits.Add((row.start+read.end,0,")"));
                }
            }
            // Preserve the full body and the switch boundaries used when
            // linking C# exception filters, including edits inside a catch.
            var result=new StringBuilder(input.Length);
            var locations=new List<int>();
            var changes=new List<int>();
            int cursor=0;
            foreach(var edit in edits.OrderBy(e=>e.offset)){
                result.Append(input,cursor,edit.offset-cursor).Append(edit.text);
                cursor=edit.offset+edit.count;
                locations.Add(edit.offset);
                changes.Add(result.Length-cursor);
            }
            int Relocate(int position){
                int index=locations.BinarySearch(position);
                if(index<0)index=~index;
                else while(index>0&&locations[index-1]==position)index--;
                return index==0?position:position+changes[index-1];
            }
            foreach(var method in protectedMethods){
                int end=Relocate(method.start+method.length);
                int last=Relocate(method.firstCase+method.caseLength);
                method.start=Relocate(method.start);
                method.firstCase=Relocate(method.firstCase);
                method.length=end-method.start;
                method.caseLength=last-method.firstCase;
                method.stepped=result.Length>method.start+8&&result[method.start+8]=='*';
            }
            return result.Append(input,cursor,input.Length-cursor);
        }
    }
}
