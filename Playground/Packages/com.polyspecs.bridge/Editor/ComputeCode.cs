using System;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        bool arrayStorage;
        internal bool UsesReadback {get;private set;}
        internal bool UsesTextureReadback {get;private set;}
        static bool ComputeCommands(string type)=>type is
            "Rendering.CommandBuffer" or "Rendering.IBaseCommandBuffer" or
            "Rendering.RasterCommandBuffer" or "Rendering.IRasterCommandBuffer" or
            "Rendering.ComputeCommandBuffer" or "Rendering.IComputeCommandBuffer" or
            "Rendering.UnsafeCommandBuffer" or "Rendering.IUnsafeCommandBuffer";

        static bool ReadbackAPI(string type,string name)
        {
            return type=="Rendering.AsyncGPUReadback"||type=="Rendering.AsyncGPUReadbackRequest"||
                ComputeCommands(type)&&(name.StartsWith("RequestAsyncReadback",StringComparison.Ordinal)||
                name=="WaitAllAsyncReadbackRequests");
        }

        string ReadbackOverload(MethodBase method,string type,ParameterInfo[] pars)
        {
            UsesReadback=UsesScheduling=true;
            string name=method.Name;
            bool awaitable=name.EndsWith("Async",StringComparison.Ordinal);
            if(awaitable)UsesAwaitables=true;
            if(name!="GetData"&&!name.StartsWith("Request",StringComparison.Ordinal))return "";
            var options=new JObject();
            if(method.IsGenericMethod)
                options["layout"]=JToken.Parse(StorageLayout(method.GetGenericArguments()[0]));
            if(name!="GetData"){
                if(name.Contains("IntoNative"))options["into"]=true;
                if(awaitable)options["async"]=true;
                if(pars.Any(p=>p.ParameterType==typeof(Texture))){
                    UsesTransfers=UsesTextureReadback=UsesPixels=UsesTargets=true;
                    options["texture"]=true;
                    if(pars.Any(p=>p.ParameterType==typeof(TextureFormat)))options["format"]="t";
                    if(pars.Any(p=>p.ParameterType==typeof(UnityEngine.Experimental.Rendering.GraphicsFormat)))options["format"]="g";
                }
            }
            return ","+options.ToString(Newtonsoft.Json.Formatting.None);
        }

        static bool ComputeAPI(string type,string name)
        {
            return ReadbackAPI(type,name)||type=="ComputeBuffer"||type=="GraphicsBuffer"||type=="ComputeShader"||
                (type=="Graphics"||ComputeCommands(type))&&name=="CopyBuffer"||
                type=="GraphicsBufferHandle"||type=="Texture3D"||type=="Texture2DArray"||
                (type=="Material"||type=="MaterialPropertyBlock"||type=="Shader")&&
                    (name.EndsWith("Buffer",StringComparison.Ordinal)||name.EndsWith("BufferProperty",StringComparison.Ordinal))||
                ComputeCommands(type)&&(name.StartsWith("SetCompute",StringComparison.Ordinal)||
                    name=="DispatchCompute"||name=="SetBufferData"||name=="SetBufferCounterValue"||
                    name=="CopyCounterValue"||name=="SetGlobalBuffer"||name=="SetGlobalConstantBuffer");
        }

        string ComputeOverload(MethodBase method,string type,ParameterInfo[] pars)
        {
            var name=method.Name;
            UsesCompute=UsesValues=UsesBuffers=true;
            if(ReadbackAPI(type,name))return ReadbackOverload(method,type,pars);
            if(type=="ComputeShader"||type=="Texture3D"||type=="Texture2DArray"||
                ComputeCommands(type)&&name.Contains("Compute"))UsesPixels=UsesTargets=true;
            if(method.IsGenericMethod)return ","+StorageLayout(method.GetGenericArguments()[0]);
            if(pars.Any(p=>p.ParameterType==typeof(Array)))arrayStorage=true;
            if(name==".ctor"&&pars.Any(p=>p.ParameterType==typeof(IntPtr)))
                throw new NotSupportedException("A native texture pointer belongs to the Unity process. Use texture data instead.");
            if(name==".ctor"&&(type=="Texture3D"||type=="Texture2DArray"))
                return ","+Quote(string.Join("/",pars.Select(p=>p.ParameterType.Name)));
            return "";
        }

        // Non-generic Array overloads erase the element type at the call.
        // Resolve its ABI from the actual array object when it is passed.
        void ArrayLayouts()
        {
            if(!arrayStorage)return;
            var entries=new JObject();
            foreach(var t in runtimeSources.Where(t=>t.IsArray).OrderBy(RuntimeKey,StringComparer.Ordinal)){
                Type element=t.GetElementType();
                if(!element.IsValueType||element.IsByRefLike||element.ContainsGenericParameters)continue;
                try{entries[RuntimeKey(t)]=JToken.Parse(StorageLayout(element));}
                catch(NotSupportedException){/* Managed-only elements are rejected if passed to a native buffer. */}
            }
            types["$storage"]=entries;
        }
    }
}
