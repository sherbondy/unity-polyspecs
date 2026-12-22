using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // We discover filters while linking. A filter on a caller must run
        // before the callee's finally. Retain IL switch boundaries until
        // reachability closes, so previously emitted callees participate too.
        // Programs without a filter keep their ordinary one-pass catch code.
        sealed class ProtectedMethod
        {
            internal int start,length,firstCase,caseLength,slots;
            internal bool stepped;
            internal string preamble,locals;
            internal List<ExceptionHandlingClause> regions;
        }
        readonly List<ProtectedMethod> protectedMethods=new List<ProtectedMethod>();
        internal bool UsesExceptionFilters {get;private set;}
        static string ProtectsPC(ExceptionHandlingClause c)=>
            "p>="+c.TryOffset+"&&p<"+(c.TryOffset+c.TryLength);
        static string MatchesError(ExceptionHandlingClause c)=>
            c.CatchType==typeof(object)||c.CatchType==typeof(Exception)?"":"&&R.catches(e,"+Quote(TypeKey(c.CatchType))+")";

        string LinkExceptionFilters(StringBuilder program)
        {
            if(!UsesExceptionFilters)return program.ToString();
            // Copy the IL once, preserving method ids, call sites and the
            // optimizer's array split. Predicates share arguments and locals
            // but receive their own evaluation stack and program counter.
            var result=new StringBuilder(program.Length);
            int cursor=0;
            foreach(var method in protectedMethods){
                result.Append(program,cursor,method.start-cursor);
                result.Append(method.stepped?"function*(R,a){":"function(R,a){").Append(method.preamble);
                if(method.locals.Length!=0)result.Append("var ").Append(method.locals).Append(';');
                result.Append("var H=R.$exceptions||(R.$exceptions=polyExceptionFilters(R));return ")
                    .Append(method.stepped?"yield* H.steps(body);function*":"H.run(body);function")
                    .Append(" body(p,r0,f){var x,y,z");
                for(int i=1;i<method.slots;i++)result.Append(",r").Append(i);
                foreach(var c in method.regions)result.Append(",h").Append(c.HandlerOffset);
                result.Append(";if(f)f.search=function(e){");
                // The CLI table order breaks ties for sibling catches.
                var regions=method.regions.OrderBy(c=>c.TryLength).ToList();
                foreach(var c in regions){
                    if(c.Flags!=ExceptionHandlingClauseOptions.Clause&&c.Flags!=ExceptionHandlingClauseOptions.Filter)continue;
                    result.Append("if(").Append(ProtectsPC(c))
                        .Append(c.Flags==ExceptionHandlingClauseOptions.Filter
                            ?(method.stepped?"&&H.predicate(body,":"&&H.test(body,")+c.FilterOffset+",e)":MatchesError(c))
                        .Append(")return ").Append(c.HandlerOffset).Append(';');
                }
                result.Append("return -1;};for(;;){R.step();try{switch(p){")
                    .Append(program,method.firstCase,method.caseLength)
                    .Append("}catch(e){if(!f)throw e;var t=H.search(f,e);");
                foreach(var c in regions){
                    int h=c.HandlerOffset;
                    if(c.Flags==ExceptionHandlingClauseOptions.Clause||c.Flags==ExceptionHandlingClauseOptions.Filter)
                        result.Append("if(t.owner===f&&t.handler===").Append(h).Append("){r0=h").Append(h).Append("=t.error;");
                    else
                        result.Append("if(").Append(ProtectsPC(c)).Append("){h").Append(h).Append("=t;");
                    result.Append("p=").Append(h).Append(";continue;}");
                }
                result.Append("H.propagate(t);}}}}");
                cursor=method.start+method.length;
            }
            return result.Append(program,cursor,program.Length-cursor).ToString();
        }
    }
}
