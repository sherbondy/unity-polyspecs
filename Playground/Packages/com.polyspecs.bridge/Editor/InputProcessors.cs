using System;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine.InputSystem;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesInputProcessors { get; private set; }

        // Keep the player's own processor and constructor, including inherited
        // implementations and parameters. Registration names and ordering are
        // decided at runtime by the game's initialization code.
        void InputProcessorType(Type type)
        {
            if(!typeof(InputProcessor).IsAssignableFrom(type)||type.ContainsGenericParameters||
                type.IsAbstract||!scripts.Contains(type.Assembly))return;
            type=PlayerType(type);
            var key=TypeKey(type);
            if(types["$processors"]?[key]!=null)return;
            Type current=type;
            while(current!=null&&(!current.IsGenericType||current.GetGenericTypeDefinition()!=typeof(InputProcessor<>)))
                current=current.BaseType;
            if(current==null)return;
            Type value=current.GetGenericArguments()[0];
            var process=type.GetMethod("Process",BindingFlags.Public|BindingFlags.Instance,null,new[]{value,typeof(InputControl)},null);
            var ctor=type.GetConstructor(Type.EmptyTypes);
            if(ctor==null||process==null||process.IsAbstract||!scripts.Contains(process.DeclaringType.Assembly))
                throw new NotSupportedException(type.Name+" must have a public parameterless constructor and a compiled Process implementation.");
            UsesInputProcessors=UsesInput=true;
            var fields=new JObject();
            for(var owner=type;owner!=current;owner=owner.BaseType)
                foreach(var field in owner.GetFields(BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.DeclaredOnly)){
                    if(field.IsInitOnly||(!field.FieldType.IsPrimitive&&!field.FieldType.IsEnum))continue;
                    string name=field.Name.ToLowerInvariant();
                    if(fields[name]!=null)continue;
                    var spec=new JArray(field.Name,TypeKey(field.FieldType.IsEnum?Enum.GetUnderlyingType(field.FieldType):field.FieldType));
                    if(field.IsPublic&&field.FieldType.IsEnum){
                        var values=new JArray();
                        foreach(var member in Enum.GetValues(field.FieldType))values.Add(Enum.Format(field.FieldType,member,"D"));
                        spec.Add(values);
                    }
                    fields[name]=spec;
                }
            types["$processors"]??=new JObject();
            var row=new JObject{{"value",TypeKey(value)},{"name",type.Name},{"parameters",fields}};
            types["$processors"][key]=row;
            Observe(type);
            row["ctor"]=Id(ctor);
            row["process"]=Id(process);
            var policy=type.GetProperty("cachingPolicy")?.GetMethod;
            if(policy!=null&&scripts.Contains(policy.DeclaringType.Assembly))row["policy"]=Id(policy);
        }
    }
}
