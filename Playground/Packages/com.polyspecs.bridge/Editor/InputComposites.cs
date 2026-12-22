using System;
using System.Collections.Generic;
using System.Reflection;
using Newtonsoft.Json.Linq;
using Unity.Collections.LowLevel.Unsafe;
using UnityEngine.InputSystem;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesInputComposites { get; private set; }

        // Preserve callable code and field metadata. Registration, instance
        // construction and part numbering belong to the player's action map.
        void InputCompositeType(Type type)
        {
            if(ResolveContract(type,typeof(InputBindingComposite))==null||type.ContainsGenericParameters||
                type.IsAbstract||!scripts.Contains(type.Assembly))return;
            type=PlayerType(type);
            var key=TypeKey(type);
            if(types["$composites"]?[key]!=null)return;
            var parent=type;
            while(parent!=null&&(!parent.IsGenericType||EditorType(parent.GetGenericTypeDefinition())!=typeof(InputBindingComposite<>)))
                parent=parent.BaseType;
            if(parent==null)throw new NotSupportedException("A custom binding composite must derive from InputBindingComposite<TValue>. Raw pointer callbacks cannot be exported.");
            var value=parent.GetGenericArguments()[0];
            var context=new[]{parent.Assembly.GetType(typeof(InputBindingCompositeContext).FullName,true).MakeByRefType()};
            MethodInfo Hook(string name)=>type.GetMethod(name,BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance,null,context,null);
            var read=Hook("ReadValue");
            var ctor=type.GetConstructor(Type.EmptyTypes);
            if(ctor==null||read==null||read.IsAbstract||!scripts.Contains(read.DeclaringType.Assembly))
                throw new NotSupportedException(type.Name+" requires a public parameterless constructor and a player ReadValue implementation.");
            UsesInputComposites=UsesInputProcessors=UsesInput=true;
            var parts=new JObject();
            var parameters=InputParameterFields(type,parent,parts);
            var row=new JObject{{"value",TypeKey(value)},{"size",UnsafeUtility.SizeOf(value)},
                {"name",type.Name},{"parameters",parameters},{"parts",parts}};
            types["$composites"]??=new JObject();
            types["$composites"][key]=row;
            Observe(type);
            row["ctor"]=Id(ctor);
            row["read"]=Id(read);
            foreach(var name in new[]{"EvaluateMagnitude","FinishSetup","ReadValueAsObject"}){
                var hook=Hook(name);
                if(hook!=null&&scripts.Contains(hook.DeclaringType.Assembly))row[name]=Id(hook);
            }
        }

        string CompositeReadSignature(MethodBase method)
        {
            if(!method.IsGenericMethod)
                throw new NotSupportedException("Use ReadValue<TValue> for typed composite values. The unsafe buffer overload is unavailable.");
            var args=method.GetGenericArguments();
            var pars=method.GetParameters();
            var signature=new JObject{{"value",TypeKey(args[0])},{"source",pars.Length>1&&pars[1].IsOut}};
            if(args.Length==2){
                var comparer=EditorType(args[1]);
                if(comparer==typeof(UnityEngine.InputSystem.Utilities.Vector2MagnitudeComparer)||
                   comparer==typeof(UnityEngine.InputSystem.Utilities.Vector3MagnitudeComparer)){
                    signature["magnitude"]=args[0]==typeof(UnityEngine.Vector2)?2:3;
                    return signature.ToString(Newtonsoft.Json.Formatting.None);
                }
                var contract=typeof(IComparer<>).MakeGenericType(args[0]);
                var compare=comparer.GetInterfaceMap(contract).TargetMethods[0];
                if(!scripts.Contains(compare.DeclaringType.Assembly))
                    throw new NotSupportedException("Use a player-defined IComparer<TValue> for a custom composite value comparison.");
                signature["comparer"]=Id(compare);
                signature["struct"]=comparer.IsValueType;
            }
            return signature.ToString(Newtonsoft.Json.Formatting.None);
        }
    }
}
