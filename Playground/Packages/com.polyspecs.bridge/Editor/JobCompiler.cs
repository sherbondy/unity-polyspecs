using System;
using System.Linq;
using System.Collections.Generic;
using System.Reflection;
using Unity.Jobs;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // The metadata belongs to the field, including private fields in
        // nested value types. Preserve it for ordinary and user-defined
        // producers without instantiating attributes from a game.
        void JobFields(Type type,string key)
        {
            if(type.IsByRefLike||type.IsPrimitive||type.IsEnum||!Compiles(type))return;
            Newtonsoft.Json.Linq.JObject entry=null;
            foreach(var field in type.GetFields(Instance|BindingFlags.DeclaredOnly)){
                foreach(var attribute in field.GetCustomAttributesData()){
                    string operation;
                    switch(attribute.AttributeType.FullName){
                        case "Unity.Collections.DeallocateOnJobCompletionAttribute":
                            operation=field.FieldType.IsGenericType&&
                                TypeKey(field.FieldType)=="Unity.Collections.NativeArray`1"?"release":"invalid";
                            if(operation=="release")UsesBuffers=true;
                            break;
                        case "Unity.Collections.LowLevel.Unsafe.NativeSetThreadIndexAttribute":
                            operation=field.FieldType==typeof(int)?"index":"invalid";
                            break;
                        default:continue;
                    }
                    entry??=new Newtonsoft.Json.Linq.JObject();
                    entry[ValueMember(field)]=operation;
                }
            }
            if(entry==null)return;
            types["$jobFields"]??=new Newtonsoft.Json.Linq.JObject();
            types["$jobFields"][key]=entry;
        }

        internal bool UsesJobProducers {get;private set;}
        string JobUtilityCall(MethodBase method,string self,string args)
        {
            UsesJobs=UsesJobProducers=true;
            var name=method.Name;
            if(name==".ctor"||name=="ScheduleParallelForDeferArraySize")EnableAddresses();
            string extra="";
            if(name=="CreateJobReflectionData"){
                int first=Array.FindIndex(method.GetParameters(),p=>p.ParameterType==typeof(object));
                if(first<1)throw new NotSupportedException("Unsupported producer signature.");
                extra=","+first;
            }
            if(name=="CheckReflectionDataCorrect")extra=","+Quote(RuntimeKey(method.GetGenericArguments()[0]));
            return "R.jobProducers.call("+Quote(name)+","+self+","+args+extra+")";
        }
        internal bool UsesJobs {get;private set;}
        internal bool UsesTransformJobs {get;private set;}
        internal bool UsesParticleJobs {get;private set;}

        internal static bool JobStorage(Type type)
        {
            if(type==typeof(JobHandle)||type==typeof(UnityEngine.Jobs.TransformAccessArray)||
               type==typeof(UnityEngine.Jobs.TransformAccess))return true;
            if(type.IsArray&&type.GetElementType()==typeof(JobHandle))return true;
            return type.IsValueType&&!type.IsPrimitive&&!type.IsEnum&&
                type.GetInterfaces().Any(t=>(t.Namespace is "Unity.Jobs" or "UnityEngine.Jobs" or "UnityEngine.ParticleSystemJobs")&&t.Name.StartsWith("IJob",StringComparison.Ordinal));
        }

        // Unity's player IL post-processor requests reflection data before
        // the first scene. Here there is no native worker lookup. Resolve the
        // producer at export and use the same closed slot for every schedule.
        // Merely registering an otherwise unused job must not run Execute
        // or retain its transitive dependencies in the Lens.
        readonly Dictionary<(Type job,Type contract),MethodInfo> jobProducers = new();
        MethodInfo JobProducer(Type job,Type contract)
        {
            if(contract==null||!job.IsValueType||job.ContainsGenericParameters||!Compiles(job))
                throw new NotSupportedException("Use concrete job structs from a compiled player assembly.");
            if(jobProducers.TryGetValue((job,contract),out var saved))return saved;
            var map=job.GetInterfaceMap(contract);
            var execute=Array.FindIndex(map.InterfaceMethods,t=>t.Name=="Execute");
            if(execute<0||!Compiles(map.TargetMethods[execute].DeclaringType))
                throw new NotSupportedException("The job must supply its own Execute method.");
            return jobProducers[(job,contract)]=map.TargetMethods[execute];
        }

        string JobCall(MethodBase m,string self,string args)
        {
            var owner=m.DeclaringType;
            if(owner.FullName=="Unity.Jobs.EarlyInitHelpers"){
                UsesJobs=true;
                return "R.jobs.init("+Quote(m.Name)+","+args+")";
            }
            bool particles=owner.Namespace=="UnityEngine.ParticleSystemJobs";
            UsesJobs=true;
            bool transforms=owner.Namespace=="UnityEngine.Jobs";
            if(transforms){
                UsesTransformJobs=true;
                if(owner==typeof(UnityEngine.Jobs.TransformAccessArray))
                    return "R.transformJobs.array("+Quote(m.Name)+","+self+","+args+")";
                if(owner==typeof(UnityEngine.Jobs.TransformAccess)){
                    if(m.Name=="get_worldToLocalMatrix"||m.Name=="get_localToWorldMatrix")UsesValues=true;
                    return "R.transformJobs.access("+Quote(m.Name)+","+self+","+args+")";
                }
            }
            if(particles){UsesParticleJobs=true;UsesBuffers=true;}
            if(owner==typeof(JobHandle)){
                if(m.GetParameters().Any(p=>IsBuffer(p.ParameterType)))UsesBuffers=true;
                return "R.jobs.handle("+Quote(m.Name)+","+self+","+args+")";
            }
            if(particles&&!m.IsGenericMethod)
                return "R.particleJobs.member("+Quote(TypeKey(owner))+","+Quote(m.Name)+",R.get("+self+"),"+args+")";
            if(!m.IsGenericMethod||!owner.Name.EndsWith("Extensions",StringComparison.Ordinal))
                throw new NotSupportedException("Use a main-thread job with a concrete project struct.");
            if(m.GetParameters().Any(p=>p.ParameterType.IsPointer))EnableAddresses();
            var job=m.GetGenericArguments()[0];
            var contract=((MethodInfo)m).GetGenericMethodDefinition().GetGenericArguments().First().GetGenericParameterConstraints()
                .FirstOrDefault(t=>t.IsInterface&&t.Name.StartsWith("IJob",StringComparison.Ordinal));
            var producer=JobProducer(job,contract);
            if(m.Name=="EarlyJobInit")return "void 0"; // Closed slot already resolved by JobProducer.
            Observe(job);
            string mode=contract.Name;
            if(mode is "IJobFilter" or "IJobParallelForDefer")UsesBuffers=true;
            if(mode is not ("IJob" or "IJobFor" or "IJobParallelFor" or "IJobParallelForBatch" or "IJobFilter" or
                "IJobParallelForDefer" or "IJobParallelForTransform" or "IJobParticleSystem" or
                "IJobParticleSystemParallelFor" or "IJobParticleSystemParallelForBatch"))
                throw new NotSupportedException("Unsupported job contract "+mode+".");
            return (transforms?"R.transformJobs":particles?"R.particleJobs":"R.jobs")+".run("+Quote(mode)+","+Quote(m.Name)+","+
                Id(producer)+","+args+")";
        }
    }
}
