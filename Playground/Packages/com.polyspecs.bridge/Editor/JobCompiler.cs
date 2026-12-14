using System;
using System.Linq;
using System.Reflection;
using Unity.Jobs;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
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

        string JobCall(MethodBase m,string self,string args)
        {
            var owner=m.DeclaringType;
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
                if(m.Name=="EarlyJobInit")return "void 0";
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
            var job=m.GetGenericArguments().Single();
            var contract=((MethodInfo)m).GetGenericMethodDefinition().GetGenericArguments().First().GetGenericParameterConstraints()
                .FirstOrDefault(t=>t.IsInterface&&t.Name.StartsWith("IJob",StringComparison.Ordinal));
            if(contract==null||!job.IsValueType||job.ContainsGenericParameters||!scripts.Contains(job.Assembly))
                throw new NotSupportedException("Only concrete job structs compiled from project scripts can run in the Lens.");
            var map=job.GetInterfaceMap(contract);
            var execute=Array.FindIndex(map.InterfaceMethods,t=>t.Name=="Execute");
            if(execute<0||!scripts.Contains(map.TargetMethods[execute].DeclaringType.Assembly))
                throw new NotSupportedException("The job must supply its own Execute method.");
            Observe(job);
            string mode=contract.Name;
            if(mode is not ("IJob" or "IJobFor" or "IJobParallelFor" or "IJobParallelForTransform" or "IJobParticleSystem" or
                "IJobParticleSystemParallelFor" or "IJobParticleSystemParallelForBatch"))
                throw new NotSupportedException("Unsupported job contract "+mode+".");
            return (transforms?"R.transformJobs":particles?"R.particleJobs":"R.jobs")+".run("+Quote(mode)+","+Quote(m.Name)+","+
                Id(map.TargetMethods[execute])+","+args+")";
        }
    }
}
