using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Reflection.Emit;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Use Mono's managed sort and search algorithms with the Unicode
        // tables that ship in the same player profile as the game.
        static bool CollationRecord(Type t)=>t.Assembly==typeof(object).Assembly&&
            (t.FullName=="System.CultureAwareComparer"||t==typeof(CompareInfo)||t==typeof(SortKey)||t==typeof(SortVersion)||
                t.Namespace=="Mono.Globalization.Unicode"||t.FullName=="System.Globalization.ISimpleCollator");

        static bool? PlatformFlag(MethodBase m)
        {
            if(m.DeclaringType.Assembly!=typeof(object).Assembly||!m.IsStatic)return null;
            if(m.DeclaringType==typeof(CompareInfo)&&m.Name=="get_UseManagedCollation")return true;
            if(m.DeclaringType.FullName=="System.Globalization.GlobalizationMode"&&m.Name=="get_Invariant")return false;
            return null;
        }

        // Preserve IL offsets and exception boundaries. Only fold a
        // parameterless feature query immediately consumed by a branch.
        // Branches entering directly at the conditional still need its
        // stack operand, so leave that case intact.
        static void SelectBackend(List<Instruction> il,MethodBody body)
        {
            if(!il.Any(i=>i.code=="call"&&i.operand is MethodBase m&&PlatformFlag(m).HasValue))return;
            var targets=new HashSet<int>();
            foreach(var x in il){
                if(x.opcode.FlowControl is FlowControl.Branch or FlowControl.Cond_Branch){
                    if(x.operand is int loc)targets.Add(loc);
                    else if(x.operand is int[] offsets)targets.UnionWith(offsets);
                }
            }
            foreach(var c in body.ExceptionHandlingClauses){
                targets.Add(c.TryOffset);targets.Add(c.HandlerOffset);
                if(c.Flags==ExceptionHandlingClauseOptions.Filter)targets.Add(c.FilterOffset);
            }
            for(int i=1;i<il.Count;i++){
                var branch=il[i];
                var probe=il[i-1];
                if(branch.code!="brtrue"&&branch.code!="brfalse"||targets.Contains(branch.offset)||
                    probe.code!="call"||!(probe.operand is MethodBase m)||!(PlatformFlag(m) is bool flag))continue;
                probe.code="nop";probe.opcode=OpCodes.Nop;probe.operand=null;
                if(flag==(branch.code=="brtrue")){
                    branch.code="br";branch.opcode=OpCodes.Br;
                }else{
                    branch.code="nop";branch.opcode=OpCodes.Nop;branch.operand=null;
                }
            }
        }

        string UnicodeResources(string name)
        {
            EnableAddresses();
            if(types["$unicode"]==null){
                var index=new JObject();
                var assembly=typeof(CompareInfo).Assembly;
                foreach(var file in assembly.GetManifestResourceNames().Where(s=>s.StartsWith("collation.",StringComparison.Ordinal)&&
                    s.EndsWith(".bin",StringComparison.Ordinal)).OrderBy(s=>s,StringComparer.Ordinal)){
                    using var input=assembly.GetManifestResourceStream(file);
                    using var data=new MemoryStream();
                    input.CopyTo(data);
                    index[file]=constantBlobs.Count;
                    constantBlobs.Add(Convert.ToBase64String(data.ToArray()));
                }
                if(index["collation.core.bin"]==null||index["collation.tailoring.bin"]==null)
                    throw new NotSupportedException("The current runtime has no Mono collation resources.");
                types["$unicode"]=index;
            }
            return "R.pointers.constant(R.doc.types.$unicode["+name+"])";
        }

        bool usesTextInfo;
        static JObject TextProfile(CultureInfo culture)
        {
            var info=culture.TextInfo;
            var lower=new JObject();var upper=new JObject();
            for(int i=0;i<65536;i++){
                char ch=(char)i;
                if(info.ToLower(ch)!=char.ToLowerInvariant(ch))lower[i.ToString(CultureInfo.InvariantCulture)]=(int)info.ToLower(ch);
                if(info.ToUpper(ch)!=char.ToUpperInvariant(ch))upper[i.ToString(CultureInfo.InvariantCulture)]=(int)info.ToUpper(ch);
            }
            return new JObject{
                {"cultureName",info.CultureName},{"LCID",info.LCID},{"IsRightToLeft",info.IsRightToLeft},
                {"ANSICodePage",info.ANSICodePage},{"EBCDICCodePage",info.EBCDICCodePage},
                {"MacCodePage",info.MacCodePage},{"OEMCodePage",info.OEMCodePage},
                {"listSeparator",info.ListSeparator},{"lower",lower},{"upper",upper}
            };
        }

        // The player profile supplies the compare, equality and sort-key
        // code. Do not run the framework-wide StringComparer initializer
        // for ordinary ordinal callers. Only the requested culture factory
        // brings in Unicode collation and its data tables.
        string StringComparisonCall(MethodBase method,string name,string self,string[] args)
        {
            if(name is "get_OrdinalIgnoreCase" or "FromComparison")UsesManagedText=upper=true;
            if(name is "Compare" or "Equals" or "GetHashCode"){
                var p=method.GetParameters();
                if(p.Length>0&&p[0].ParameterType==typeof(object)&&method.GetMethodBody()!=null)
                    return "R.run("+Id(method)+",["+self+","+string.Join(",",args)+"])";
                return null;
            }
            if(name is not ("get_CurrentCulture" or "get_CurrentCultureIgnoreCase" or
                "get_InvariantCulture" or "get_InvariantCultureIgnoreCase" or "Create" or "FromComparison"))
                return null;
            UsesCollections=UsesComparisons=UsesValueContracts=true;
            var type=typeof(StringComparer).Assembly.GetType("System.CultureAwareComparer",true);
            var ctor=type.GetConstructor(BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public,null,
                new[]{typeof(CultureInfo),typeof(CompareOptions)},null)
                ?? throw new NotSupportedException("Missing player profile culture comparer.");
            var create="(culture,options)=>"+TranslateCall(ctor,true,"null",new[]{"culture","options"});
            if(name=="Create")
                return "R.comparisons.culture("+args[0]+","+args[1]+","+create+")";
            ClockCall(typeof(CultureInfo),"get_CurrentCulture");
            var mode=name=="FromComparison"?args[0]:name switch{
                "get_CurrentCulture"=>"0","get_CurrentCultureIgnoreCase"=>"1",
                "get_InvariantCulture"=>"2",_=>"3"
            };
            return "R.comparisons.from("+mode+","+create+")";
        }

        string CollationCall(MethodBase call,Type owner,string name,string self,string[] args)
        {
            if(owner==typeof(string)){
                if(name is "ReplaceCore" or "CheckStringComparison")
                    return "R.run("+Id(call)+",["+string.Join(",",call.IsStatic?args:new[]{self}.Concat(args))+"])";
                if(name=="EqualsHelper")return "+("+args[0]+"==="+args[1]+")";
                if(name=="CompareOrdinalHelper"){
                    UsesManagedText=true;
                    return "R.call('System.String','CompareOrdinalHelper',null,["+string.Join(",",args)+"])";
                }
                if(name=="GetRawStringData"){
                    EnableAddresses();
                    return "R.pointers.reference(R.pointers.array("+self+"),'UInt16')";
                }
            }
            if(owner.FullName=="System.SpanHelpers"&&owner.Assembly==typeof(object).Assembly&&
                name=="SequenceEqual"&&!call.IsGenericMethod&&call.GetParameters()[0].ParameterType==typeof(byte).MakeByRefType()){
                EnableAddresses();
                return "+(R.pointers.utility('MemCmp',[R.pointers.convert("+args[0]+"),R.pointers.convert("+args[1]+"),"+args[2]+"])===0)";
            }
            if(owner==typeof(string)&&name is "ToLower" or "ToUpper" or "ToLowerInvariant" or "ToUpperInvariant"
                or "Compare" or "CompareTo" or "StartsWith" or "EndsWith" or "Equals" or "GetHashCode" or
                "Contains" or "IndexOf" or "LastIndexOf" or "Replace"){
                var p=call.GetParameters();
                if(p.Any(v=>v.ParameterType==typeof(StringComparison)||v.ParameterType==typeof(CultureInfo))||
                    name is "ToLower" or "ToUpper" or "ToLowerInvariant" or "ToUpperInvariant" or "Compare" or "CompareTo" or "StartsWith" or "EndsWith"||
                    name is "IndexOf" or "LastIndexOf"&&p[0].ParameterType==typeof(string)){
                    var values=(call.IsStatic?Array.Empty<string>():new[]{self}).Concat(args);
                    return "R.run("+Id(call)+",["+string.Join(",",values)+"])";
                }
            }
            if(owner==typeof(StringComparer))return StringComparisonCall(call,name,self,args);
            if(owner.Assembly!=typeof(object).Assembly)return null;
            if(owner==typeof(string)&&name is "IndexOfUnchecked" or "IndexOfUncheckedIgnoreCase" or
                "LastIndexOfUnchecked" or "LastIndexOfUncheckedIgnoreCase"){
                EnableAddresses();
                return "R.run("+Id(call)+",["+self+","+string.Join(",",args)+"])";
            }
            if(owner==typeof(string)&&name==".ctor"&&call.GetParameters().FirstOrDefault()?.ParameterType==typeof(char).MakePointerType()){
                EnableAddresses();
                return "R.pointers.readString("+string.Join(",",args)+")";
            }
            if(owner==typeof(CharUnicodeInfo)&&name=="InternalGetUnicodeCategory"&&call.GetParameters()[0].ParameterType==typeof(string)){
                UsesManagedText=categories=supplementary=true;
                return "R.call('System.Char','InternalGetUnicodeCategory',null,["+string.Join(",",args)+"])";
            }
            if(owner==typeof(char)&&name=="CheckLetter")return "+("+args[0]+"<=4)";
            if(owner==typeof(TextInfo)||owner==typeof(CultureInfo)&&name=="get_TextInfo"){
                UsesManagedText=usesTextInfo=upper=lower=UsesValueContracts=true;
                ClockCall(typeof(CultureInfo),name);
                if(owner==typeof(TextInfo)&&name is "ToTitleCase" or "AddTitlecaseLetter" or
                        "IsLetterCategory" or "IsWordSeparator" or "AddNonLetter"){
                    var operands=(call.IsStatic?Array.Empty<string>():new[]{self}).Concat(args);
                    return "R.run("+Id(call)+",["+string.Join(",",operands)+"])";
                }
            }
            if(PlatformFlag(call) is bool flag)return flag?"1":"0";
            if(owner.FullName=="Mono.Globalization.Unicode.MSCompatUnicodeTable"&&name=="GetResource")
                return UnicodeResources(args[0]);
            if(owner==typeof(CultureInfo)&&name=="get_CompareInfo"){
                ClockCall(owner,name);
                var constructor=typeof(CompareInfo).GetConstructor(BindingFlags.NonPublic|BindingFlags.Instance,null,new[]{typeof(CultureInfo)},null)
                    ?? throw new NotSupportedException("Missing profile constructor for CompareInfo.");
                var source="R.get("+self+")";
                var create=TranslateCall(constructor,true,"null",new[]{source});
                return "("+source+".comparison||("+source+".comparison="+create+"))";
            }
            if(owner==typeof(CultureInfo)&&name is "get__name" or "get_SortName")
                return "R.get("+self+").culture."+(name=="get__name"?"name":"sortName");
            if(owner.FullName=="System.Globalization.CultureData"&&name=="IsCustomCultureId")
                return "+("+args[0]+"===4096||"+args[0]+"===3072)";
            return null;
        }
    }
}
