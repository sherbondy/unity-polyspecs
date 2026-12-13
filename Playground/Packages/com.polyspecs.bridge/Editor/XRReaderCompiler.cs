using System;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // XR is an optional package. Use its public properties so private
        // fields inherited from XRInputValueReader are not lost to reflection.
        internal JObject Reader(object value,string path)
        {
            var type=value.GetType();
            bool button=type.Name=="XRInputButtonReader";
            var record=new JObject{{"$type",TypeKey(type)},{"button",button},
                {"valueType",type.IsGenericType?TypeKey(type.GetGenericArguments()[0]):"System.Single"}};
            foreach(var key in button?new[]{"inputSourceMode","manualPerformed","manualValue","inputActionPerformed",
                "inputActionValue","inputActionReferencePerformed","inputActionReferenceValue"}:
                new[]{"inputSourceMode","manualValue","inputAction","inputActionReference"}){
                var item=type.GetProperty(key)?.GetValue(value);
                record[key]=Value(item,path+"."+key,1);
            }
            var source=type.GetMethod("GetObjectReference",BindingFlags.Public|BindingFlags.Instance,null,Type.EmptyTypes,null);
            if(source?.Invoke(value,null) is UnityEngine.Object obj&&obj)record["source"]=Reference(obj,path+".source");
            data["readers"]=true;
            return record;
        }
        static bool IsReader(Type type)=>type.Namespace=="UnityEngine.XR.Interaction.Toolkit.Inputs.Readers"&&
            (type.Name=="XRInputButtonReader"||type.Name=="XRInputValueReader`1");
    }
}
