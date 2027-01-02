using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Burst's direct-call postprocessor emits a forwarding method,
        // a native dispatch thunk and an ordinary managed implementation.
        // Standalone has no Burst code loader. Follow the player assembly's
        // managed path before following the native thunk to an indirect call.
        // Replace only an attributed forwarding call with an exact signature.
        // Arbitrary function pointers and unrelated calli still fail analysis.
        static void SelectManagedBurst(MethodBase owner,List<Instruction> il)
        {
            if(!owner.IsStatic||owner is not MethodInfo method||method.IsGenericMethod||il.Count<2||
                il[il.Count-1].code!="ret"||il[il.Count-2].code!="call"||
                il[il.Count-2].operand is not MethodInfo thunk||thunk.Name!="Invoke"||!thunk.IsStatic||
                thunk.DeclaringType.DeclaringType!=method.DeclaringType||
                !thunk.DeclaringType.Name.EndsWith("$BurstDirectCall",StringComparison.Ordinal)||
                !thunk.DeclaringType.Name.StartsWith(method.Name+"_",StringComparison.Ordinal))return;
            bool Compiled(MethodInfo m)=>m.CustomAttributes.Any(a=>
                a.AttributeType.FullName=="Unity.Burst.BurstCompileAttribute"&&
                ModuleName(a.AttributeType.Assembly) is "Unity.Burst" or "UnityEngine.BurstModule");
            if(!Compiled(method))return;
            var parameters=method.GetParameters();
            bool Matches(MethodInfo candidate)
            {
                if(!candidate.IsStatic||candidate.IsGenericMethod||candidate.ReturnType!=method.ReturnType)return false;
                var other=candidate.GetParameters();
                if(parameters.Length!=other.Length)return false;
                for(int i=0;i<parameters.Length;i++)if(parameters[i].ParameterType!=other[i].ParameterType)return false;
                return true;
            }
            if(!Matches(thunk))return;
            var target=method.DeclaringType.GetMethods(BindingFlags.Public|BindingFlags.NonPublic|
                BindingFlags.Static|BindingFlags.DeclaredOnly).SingleOrDefault(candidate=>
                    candidate.Name==method.Name+"$BurstManaged"&&Matches(candidate)&&Compiled(candidate));
            if(ManagedBody(target)==null)throw new NotSupportedException("Missing managed Burst body for "+method);
            il[il.Count-2].operand=target;
        }

        // Unity 6.7 ships Burst in an engine module. Earlier projects may
        // carry the managed package. Ask the installed runtime for each
        // type hash, using the original rather than the temporary player
        // assembly name. No assembly names are reconstructed on the Lens.
        MethodInfo burstHash32,burstHash64;
        bool dynamicBurstTypes;
        void BurstKeys(Type owner)
        {
            if(burstHash64!=null)return;
            var runtime=EditorType(owner).Assembly.GetType("Unity.Burst.BurstRuntime",false);
            var signature=new[]{typeof(Type)};
            burstHash32=runtime?.GetMethod("GetHashCode32",signature);
            burstHash64=runtime?.GetMethod("GetHashCode64",signature);
            if(burstHash32==null||burstHash64==null)
                throw new NotSupportedException("The installed Burst module does not expose runtime type hashes.");
        }
        long BurstKey(Type type)=> (long)burstHash64.Invoke(null,new object[]{EditorType(type)});
        int BurstKey32(Type type)=> (int)burstHash32.Invoke(null,new object[]{EditorType(type)});
        string HashLiteral(Type context)
        {
            long bits=BurstKey(context);
            UsesInt64=true;
            return "R.i64.make("+unchecked((uint)bits).ToString(CultureInfo.InvariantCulture)+","+
                (bits>>32).ToString(CultureInfo.InvariantCulture)+")";
        }
        void RetainBurstType(Type type,string key)
        {
            if(!dynamicBurstTypes||type.IsGenericParameter||type.AssemblyQualifiedName==null)return;
            long bits=BurstKey(type);
            var table=(JObject)types["$shared"];
            var hash=new JArray(unchecked((uint)bits),(int)(bits>>32),BurstKey32(type));
            if(table[key]!=null&&!JToken.DeepEquals(table[key],hash))
                throw new NotSupportedException("Two Burst context types share the same exported name: "+key);
            table[key]=hash;
        }
        string BurstCall(MethodBase method,Type owner,string name,string self,string[] args)
        {
            var type=TypeKey(owner);
            if(type=="Unity.Burst.CompilerServices.Hint"&&args.Length==1){
                if(name is "Likely" or "Unlikely")return args[0];
                if(name=="Assume")return "void ("+args[0]+")";
            }
            if(type!="Unity.Burst.SharedStatic`1"&&type!="Unity.Burst.BurstRuntime"&&type!="Unity.Burst.BurstCompiler"&&
               type!="Unity.Burst.BurstCompilerOptions")
                return null;
            var module=EditorType(owner).Assembly.GetName().Name;
            if(module!="Unity.Burst"&&module!="UnityEngine.BurstModule")return null;
            // No Burst compiler or loadable Burst-generated library is
            // present on the Lens. A feature probe selects normal C# code.
            if(type=="Unity.Burst.BurstCompiler"){
                if(name is "get_IsEnabled" or "IsLoadAdditionalLibrarySupported")return "0";
                return null;
            }
            if(type=="Unity.Burst.BurstCompilerOptions"){
                if(name is "get_IsEnabled" or "get_EnableBurstCompilation" or "get_DisableOptimizations")return "0";
                if(name=="get_EnableFastMath")return "1";
                if(name is "set_EnableBurstCompilation" or "set_DisableOptimizations" or "set_EnableFastMath")return "void ("+args[0]+")";
                if(name.Length<=4)return null;
                var option=name.Substring(4);
                if(option is not ("EnableBurstCompileSynchronously" or "EnableBurstSafetyChecks" or
                    "ForceEnableBurstSafetyChecks" or "EnableBurstDebug"))return null;
                if(name.StartsWith("get_",StringComparison.Ordinal))return "(("+self+")."+option+"||0)";
                if(name.StartsWith("set_",StringComparison.Ordinal))return "(("+self+")."+option+"=+!!("+args[0]+"))";
                return null;
            }
            if(type=="Unity.Burst.BurstRuntime"&&name=="LoadAdditionalLibrary")return "0";
            BurstKeys(owner);
            var parameters=method.GetGenericArguments();
            string Dynamic(string value,bool narrow=false)
            {
                dynamicBurstTypes=UsesValueContracts=true;
                typeRequests.Add("$burst");
                types["$shared"]??=new JObject();
                if(!narrow)UsesInt64=true;
                return "R.shared.hash(R.boxes.typeKey("+value+")"+(narrow?",true)":")");
            }
            if(type=="Unity.Burst.BurstRuntime"){
                if(name is not ("GetHashCode64" or "GetHashCode32"))return null;
                bool small=name=="GetHashCode32";
                if(parameters.Length==1)return small?
                    BurstKey32(parameters[0]).ToString(CultureInfo.InvariantCulture):HashLiteral(parameters[0]);
                if(args.Length==1)return Dynamic(args[0],small);
                return null;
            }
            EnableAddresses();
            types["$shared"]??=new JObject();
            var element=owner.GetGenericArguments()[0];
            var layout=element==typeof(IntPtr)||element==typeof(UIntPtr)?Quote("Handle"):RawLayout(element);
            if(name=="get_Data")return "R.shared.data(R.get("+self+"),"+layout+")";
            if(name=="get_UnsafeDataPointer")return "R.shared.pointer(R.get("+self+"))";
            string first,second="0",align=args.Length==0?"0":args[0];
            switch(name){
                case "GetOrCreate" when parameters.Length is 1 or 2:
                    first=HashLiteral(parameters[0]);
                    if(parameters.Length==2)second=HashLiteral(parameters[1]);
                    break;
                case "GetOrCreate" when args.Length is 2 or 3:
                    first=Dynamic(args[0]);
                    if(args.Length==3)second=Dynamic(args[1]);
                    align=args[args.Length-1];
                    break;
                case "GetOrCreateUnsafe" when args.Length==3:
                    first=args[1];second=args[2];break;
                case "GetOrCreatePartiallyUnsafeWithHashCode" when parameters.Length==1&&args.Length==2:
                    first=args[1];second=HashLiteral(parameters[0]);break;
                case "GetOrCreatePartiallyUnsafeWithSubHashCode" when parameters.Length==1&&args.Length==2:
                    first=HashLiteral(parameters[0]);second=args[1];break;
                default:throw new NotSupportedException("Unsupported shared storage operation "+method);
            }
            return "R.shared.acquire("+layout+","+align+","+first+","+second+")";
        }
    }
}
