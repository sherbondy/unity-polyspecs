using System;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesGenerators {get;private set;}
        internal void GeneratorSupport()
        {
            UsesVoices=UsesGenerators=UsesSpans=UsesInt64=UsesValueContracts=true;
        }

        // No native Burst function pointers are carried across the build.
        // Resolve closed control and render implementations by interface,
        // including explicit implementations and inherited callbacks.
        static bool AudioRecord(Type t) =>
            t!=null&&t.Assembly==typeof(UnityEngine.AudioSource).Assembly&&t.FullName is
                "UnityEngine.Audio.GeneratorInstance+Setup" or "UnityEngine.Audio.GeneratorInstance+Configuration" or
                "UnityEngine.Audio.GeneratorInstance+Result" or "UnityEngine.Audio.GeneratorInstance+Properties" or
                "UnityEngine.Audio.GeneratorInstance+CreationParameters" or "UnityEngine.Audio.GeneratorInstance+Arguments" or
                "UnityEngine.Audio.ProcessorInstance+CreationParameters";

        static bool AudioProcessorAPI(string type)=>type is "Audio.IAudioGenerator" or
            "Audio.ControlContext" or "Audio.ControlContext+Manual" or "Audio.RealtimeContext" or
            "Audio.ChannelBuffer" or "Audio.AudioFormat" or "Audio.GeneratorInstance" or
            "Audio.GeneratorInstance+ICapabilities" or "Audio.ProcessorInstance" or
            "Audio.ProcessorInstance+Pipe" or "Audio.ProcessorInstance+Message" or
            "Audio.ProcessorInstance+AvailableData" or "Audio.ProcessorInstance+AvailableData+Element";

        int AudioSlot(Type t,string contract,string name,bool optional=false)
        {
            var face=t.GetInterfaces().SingleOrDefault(i=>TypeKey(i)==contract);
            if(face!=null){
                var map=t.GetInterfaceMap(face);
                foreach(int i in Enumerable.Range(0,map.InterfaceMethods.Length)){
                    var method=map.InterfaceMethods[i];
                    if(method.Name!=name)continue;
                    if(name=="CreateInstance"&&TypeKey(method.GetParameters().Last().ParameterType)!="Audio.GeneratorInstance+CreationParameters")continue;
                    var implementation=map.TargetMethods[i];
                    if(!implementation.DeclaringType.IsInterface&&Compiles(implementation.DeclaringType))
                        return Id(implementation);
                }
            }
            if(optional)return -1;
            throw new NotSupportedException("A concrete player implementation of "+contract+"."+name+" is required on "+TypeKey(t)+".");
        }

        void GeneratorType(Type t)
        {
            GeneratorSupport();
            var catalog=(JObject)(types["$generators"]??(types["$generators"]=new JObject()));
            var key=TypeKey(t);
            if(catalog[key]!=null)return;
            catalog[key]=new JObject{
                {"create",AudioSlot(t,"Audio.IAudioGenerator","CreateInstance")},
                {"finite",AudioSlot(t,"Audio.GeneratorInstance+ICapabilities","get_isFinite")},
                {"realtime",AudioSlot(t,"Audio.GeneratorInstance+ICapabilities","get_isRealtime")},
                {"length",AudioSlot(t,"Audio.GeneratorInstance+ICapabilities","get_length")}
            };
        }
        string AudioPlan(MethodBase method)
        {
            if(!method.IsGenericMethod)return Quote("");
            var args=method.GetGenericArguments();
            if((method.Name is "IsGenerator" or "IsEffect" or "IsRootOutput")&&args.Length==2)
                return new JArray(RuntimeKey(args[0]),RuntimeKey(args[1])).ToString(Newtonsoft.Json.Formatting.None);
            if(method.Name!="AllocateGenerator")
                return Quote(args.Length==0?"":RuntimeKey(args.Last()));
            if(args.Length!=2||args.Any(t=>t.ContainsGenericParameters||!t.IsValueType||!Compiles(t)))
                throw new NotSupportedException("Use a generator with concrete player control and realtime structs.");
            var r=args[0];var c=args[1];
            Observe(r);Observe(c);
            var plan=new JObject{
                {"pair",new JArray(RuntimeKey(r),RuntimeKey(c))},
                {"configure",AudioSlot(c,"Audio.GeneratorInstance+IControl`1","Configure")},
                {"control",AudioSlot(c,"Audio.ProcessorInstance+IControl`1","Update")},
                {"message",AudioSlot(c,"Audio.ProcessorInstance+IControl`1","OnMessage")},
                {"dispose",AudioSlot(c,"Audio.ProcessorInstance+IControl`1","Dispose")},
                {"render",AudioSlot(r,"Audio.GeneratorInstance+IRealtime","Process")},
                {"update",AudioSlot(r,"Audio.ProcessorInstance+IRealtime","Update")},
                {"receive",AudioSlot(r,"Audio.ProcessorInstance+IRealtime","OnMessage",true)},
                {"finite",AudioSlot(r,"Audio.GeneratorInstance+ICapabilities","get_isFinite")},
                {"realtime",AudioSlot(r,"Audio.GeneratorInstance+ICapabilities","get_isRealtime")},
                {"length",AudioSlot(r,"Audio.GeneratorInstance+ICapabilities","get_length")}
            };
            return plan.ToString(Newtonsoft.Json.Formatting.None);
        }
    }
}
