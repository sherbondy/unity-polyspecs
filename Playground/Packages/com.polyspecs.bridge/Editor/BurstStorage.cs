using System;
using System.Globalization;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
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
            if(type!="Unity.Burst.SharedStatic`1"&&type!="Unity.Burst.BurstRuntime"&&type!="Unity.Burst.BurstCompiler")
                return null;
            var module=EditorType(owner).Assembly.GetName().Name;
            if(module!="Unity.Burst"&&module!="UnityEngine.BurstModule")return null;
            // No Burst compiler or loadable Burst-generated library is
            // present on the Lens. A feature probe selects normal C# code.
            if(type=="Unity.Burst.BurstCompiler"){
                if(name is "get_IsEnabled" or "IsLoadAdditionalLibrarySupported")return "0";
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
                return "R.shared.hash("+value+(narrow?",true)":")");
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
            var layout=RawLayout(element);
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
