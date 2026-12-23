using System;
using System.Reflection;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine.InputSystem;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesInputProcessors { get; private set; }

        // Expression trees are data. Retain exact CLR signatures for the
        // delegate rather than treating all Func<T, TResult> types as equal.
        string LambdaSignature(MethodBase method)
        {
            if(!method.IsGenericMethod)
                throw new NotSupportedException("Use a concrete delegate type with Expression.Lambda<TDelegate>.");
            var target=method.GetGenericArguments()[0];
            var invoke=target.GetMethod("Invoke");
            if(invoke==null||invoke.GetParameters().Any(p=>p.ParameterType.IsByRef))
                throw new NotSupportedException("A closed delegate with value parameters is required.");
            var signature=new JObject{
                {"delegate",Descriptor(target)},
                {"result",Descriptor(invoke.ReturnType)},
                {"parameters",new JArray(invoke.GetParameters().Select(p=>Descriptor(p.ParameterType)))},
                {"signature",new JArray(method.GetParameters().Select(p=>TypeKey(p.ParameterType)))}
            };
            return signature.ToString(Newtonsoft.Json.Formatting.None);
        }

        string ParameterSignature(MethodBase method)
        {
            var args=method.GetGenericArguments();
            var source=args[0];
            var value=args[1];
            if(value.IsEnum)value=Enum.GetUnderlyingType(value);
            if(!value.IsPrimitive||value==typeof(IntPtr)||value==typeof(UIntPtr))
                throw new NotSupportedException("Input parameter values require a primitive or enum storage type.");
            // Processors can be registered or replaced by player code. Look
            // them up in the running registry when the expression is used.
            string kind="invalid",registration=null;
            if(ResolveContract(source,typeof(InputProcessor))!=null){
                kind="processor";
                UsesInputProcessors=true;
                InputProcessorType(source);
            }else if(ResolveContract(source,typeof(IInputInteraction))!=null){
                kind="interaction";
                foreach(var name in InputSystem.ListInteractions())
                    if(InputSystem.TryGetInteraction(name)==EditorType(source)){registration=name;break;}
            }else if(ResolveContract(source,typeof(InputBindingComposite))!=null){
                kind="composite";
                foreach(var name in new[]{"1DAxis","2DVector","3DVector","ButtonWithOneModifier",
                    "ButtonWithTwoModifiers","OneModifier","TwoModifiers"})
                    if(InputSystem.TryGetBindingComposite(name)==EditorType(source)){registration=name;break;}
            }
            if(kind=="interaction"&&scripts.Contains(source.Assembly)){
                InputInteractionType(source);
                kind="playerInteraction";
            }
            if(kind=="composite"&&scripts.Contains(source.Assembly)){
                InputCompositeType(source);
                registration=TypeKey(source);
                kind="playerComposite";
            }
            if(kind=="interaction"||kind=="composite")
                if(registration==null)throw new NotSupportedException("No exported "+kind+" registration for "+source.FullName);
            var signature=new JObject{
                {"source",TypeKey(source)},{"kind",kind},{"registration",registration},{"result",TypeKey(value)},
                {"selector",Id(typeof(LensLambda).GetMethod(nameof(LensLambda.FieldName)))}
            };
            return signature.ToString(Newtonsoft.Json.Formatting.None);
        }

        JObject InputParameterFields(Type type,Type current,JObject parts)
        {
            var fields=new JObject();
            for(var owner=type;owner!=current;owner=owner.BaseType)
                foreach(var field in owner.GetFields(BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.DeclaredOnly)){
                    if(field.IsInitOnly||(!field.FieldType.IsPrimitive&&!field.FieldType.IsEnum))continue;
                    string name=field.Name.ToLowerInvariant();
                    if(fields[name]!=null||parts?[name]!=null)continue;
                    var spec=new JArray(field.Name,TypeKey(field.FieldType.IsEnum?Enum.GetUnderlyingType(field.FieldType):field.FieldType));
                    if(field.IsPublic&&field.FieldType.IsEnum){
                        var values=new JArray();
                        foreach(var member in Enum.GetValues(field.FieldType))values.Add(Enum.Format(field.FieldType,member,"D"));
                        spec.Add(values);
                    }
                    if(parts!=null&&field.FieldType==typeof(int)){
                        var part=field.CustomAttributes.FirstOrDefault(a=>EditorType(a.AttributeType)==typeof(UnityEngine.InputSystem.Layouts.InputControlAttribute));
                        var layout=part?.NamedArguments.FirstOrDefault(a=>a.MemberName=="layout").TypedValue.Value as string;
                        parts[name]=new JArray(field.Name,field.IsPublic?layout:null);
                        if(part!=null)continue;
                    }
                    fields[name]=spec;
                }
            return fields;
        }

        // Keep the player's own processor and constructor, including inherited
        // implementations and parameters. Registration names and ordering are
        // decided at runtime by the game's initialization code.
        void InputProcessorType(Type type)
        {
            if(ResolveContract(type,typeof(InputProcessor))==null||type.ContainsGenericParameters||
                type.IsAbstract||!scripts.Contains(type.Assembly))return;
            type=PlayerType(type);
            var key=TypeKey(type);
            if(types["$processors"]?[key]!=null)return;
            Type current=type;
            while(current!=null&&(!current.IsGenericType||EditorType(current.GetGenericTypeDefinition())!=typeof(InputProcessor<>)))
                current=current.BaseType;
            if(current==null)return;
            Type value=current.GetGenericArguments()[0];
            var control=current.Assembly.GetType(typeof(InputControl).FullName,true);
            var process=type.GetMethod("Process",BindingFlags.Public|BindingFlags.Instance,null,new[]{value,control},null);
            var ctor=type.GetConstructor(Type.EmptyTypes);
            if(ctor==null||process==null||process.IsAbstract||!scripts.Contains(process.DeclaringType.Assembly))
                throw new NotSupportedException(type.Name+" must have a public parameterless constructor and a compiled Process implementation.");
            UsesInputProcessors=UsesInput=true;
            var fields=InputParameterFields(type,current,null);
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
