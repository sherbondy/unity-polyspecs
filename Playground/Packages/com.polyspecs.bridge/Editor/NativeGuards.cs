using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Absolute host paths cannot be loaded by the Lens. Preserve the CLR
        // failure only for private calls with an explicit managed fallback.
        // Never reinterpret a missing basename, a bad ABI or a missing symbol
        // as a successful import. No path is copied into the Lens.
        static bool HostPathImport(MethodInfo method)
        {
            if(!method.IsStatic||!method.IsPrivate||method.IsGenericMethod||
                !NativeImport(method)||(method.CallingConvention&CallingConventions.VarArgs)!=0)return false;
            var spec=method.GetCustomAttribute<DllImportAttribute>();
            var path=spec?.Value;
            if(string.IsNullOrEmpty(path)||path.Length>1024||!spec.PreserveSig)return false;
            bool Drive(char c)=>c>='a'&&c<='z'||c>='A'&&c<='Z';
            return path.Length>1&&path[0]=='/'||
                path.Length>2&&path[0]=='\\'&&path[1]=='\\'||
                path.Length>3&&Drive(path[0])&&path[1]==':'&&(path[2]=='/'||path[2]=='\\');
        }

        // Capture every incoming reference, including address-takes and
        // entry points. Defer the decision until the reachability walk has
        // finished. A later caller can invalidate an earlier proof.
        internal sealed class NativeGuards
        {
            readonly HashSet<MethodBase> protectedCalls=new HashSet<MethodBase>();
            readonly HashSet<MethodBase> escapes=new HashSet<MethodBase>();
            readonly Dictionary<MethodBase,HashSet<MethodBase>> parents=new Dictionary<MethodBase,HashSet<MethodBase>>();

            internal void Observe(MethodBase target,MethodBase direct,MethodBase enclosing)
            {
                if(!target.IsStatic||!target.IsPrivate||target.IsConstructor)return;
                if(!Equals(target,direct)){escapes.Add(target);return;}
                if(!parents.TryGetValue(target,out var calls))parents.Add(target,calls=new HashSet<MethodBase>());
                if(enclosing!=null)calls.Add(enclosing);
                else protectedCalls.Add(target);
            }

            internal bool Covered(MethodBase target)
            {
                var visited=new HashSet<MethodBase>();
                var pending=new Stack<MethodBase>();
                pending.Push(target);
                while(pending.Count>0){
                    var next=pending.Pop();
                    if(!visited.Add(next))continue;
                    if(escapes.Contains(next)||!parents.TryGetValue(next,out var calls))return false;
                    foreach(var caller in calls)pending.Push(caller);
                }
                return visited.Overlaps(protectedCalls);
            }
        }

        readonly NativeGuards guardedImports=new NativeGuards();
        readonly HashSet<MethodInfo> hostImports=new HashSet<MethodInfo>();
        MethodBase directImportCall,importCaller;

        static bool HandlesMissingLibrary(IList<ExceptionHandlingClause> handlers,IList<Instruction> code,int offset)
        {
            bool handles=false;
            foreach(var region in handlers){
                if(offset<region.TryOffset||offset>=region.TryOffset+region.TryLength)continue;
                if(region.Flags==ExceptionHandlingClauseOptions.Filter)return false;
                if(region.Flags!=ExceptionHandlingClauseOptions.Clause||
                   !region.CatchType.IsAssignableFrom(typeof(DllNotFoundException)))continue;
                foreach(var op in code)
                    if(op.offset>=region.HandlerOffset&&op.offset<region.HandlerOffset+region.HandlerLength&&
                       (op.code=="throw"||op.code=="rethrow"))return false;
                handles=true;
            }
            return handles;
        }

        void ValidateHostImports()
        {
            foreach(var call in hostImports){
                string at=TypeKey(call.DeclaringType)+"."+call.Name;
                if(!guardedImports.Covered(call)){
                    NoteCall(call,"blocked");
                    report.Error("PS210",at,"An absolute host library cannot load on SPECS. Supply a portable native library or handle DllNotFoundException at every call site.");
                    continue;
                }
                NoteCall(call,"unavailable");
                report.Warn("PS521",at,"An absolute host library is unavailable on SPECS. This call throws DllNotFoundException. Test the managed fallback on the device.");
            }
        }
    }
}
