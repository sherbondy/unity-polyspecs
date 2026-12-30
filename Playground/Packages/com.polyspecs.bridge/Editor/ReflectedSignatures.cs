using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        bool constructorLookup,invokeConstructor,queryParameters,listMembers,reflectEvents,accessEvents;
        bool assemblyAttributes,lookupLinkedMethods;
        bool SignatureRequest(Type owner,string name)
        {
            bool all=owner==typeof(Type)&&name is "GetMembers" or "GetMember";
            lookupLinkedMethods|=all||owner==typeof(Type)&&name is "GetMethods" or "GetMethod";
            bool ctors=owner==typeof(ConstructorInfo)||owner==typeof(Type)&&name is "GetConstructor" or "GetConstructors";
            bool parameters=owner==typeof(ParameterInfo)||owner==typeof(MethodBase)&&(name=="GetParameters"||
                name.StartsWith("get_",StringComparison.Ordinal)&&name is not ("get_IsStatic" or "get_IsPublic"))||
                owner==typeof(PropertyInfo)&&name=="GetIndexParameters"||owner==typeof(MethodInfo)&&name=="get_ReturnParameter";
            bool events=owner==typeof(EventInfo)||owner==typeof(Type)&&name is "GetEvent" or "GetEvents";
            if(!all&&!ctors&&!parameters&&!events&&!(owner==typeof(Type)&&name=="GetMethods"))return false;
            listMembers|=all||owner==typeof(Type)&&name=="GetMethods";
            reflectEvents|=events||all;
            accessEvents|=owner==typeof(EventInfo)&&
                name is "AddEventHandler" or "RemoveEventHandler" or "GetAddMethod" or "GetRemoveMethod" or
                    "GetRaiseMethod" or "get_AddMethod" or "get_RemoveMethod" or "get_RaiseMethod";
            reflectFields|=all;
            reflectProperties|=all;
            enumerateProperties|=all;
            queryParameters|=parameters;
            reflectConstructors|=ctors||all;
            constructorLookup|=ctors||all;
            invokeConstructor|=owner==typeof(ConstructorInfo)&&name=="Invoke";
            dynamicTypeLookup=true;
            return true;
        }

        void ParameterFacts(ParameterInfo p,JObject fact)
        {
            fact["name"]=p.Name;
            fact["type"]=Descriptor(p.ParameterType);
            fact["position"]=p.Position;
            fact["attributes"]=(int)p.Attributes;
            fact["token"]=p.MetadataToken;
            if(p.HasDefaultValue&&p.RawDefaultValue!=DBNull.Value&&p.RawDefaultValue!=Missing.Value)
            {
                fact["value"]=ConstantMetadata(p.RawDefaultValue);
                fact["shape"]=ValueShape(p.ParameterType);
            }
            if(reflectAttributes)AttributeFacts(CustomAttributeData.GetCustomAttributes(p),fact);
        }

        JArray Parameters(ParameterInfo[] parameters)
        {
            var list=new JArray();
            foreach(var p in parameters){
                var fact=new JObject();
                ParameterFacts(p,fact);
                list.Add(fact);
            }
            return list;
        }

        void SignatureFacts(MethodBase method,JObject fact)
        {
            fact["attributes"]=(int)method.Attributes;
            if(queryParameters){
                fact["parameters"]=Parameters(method.GetParameters());
                if(method is MethodInfo m){
                    var result=new JObject();
                    ParameterFacts(m.ReturnParameter,result);
                    fact["returnParameter"]=result;
                }
            }
            AttributeFacts(method,fact);
        }

        bool EventAccessor(MethodInfo method)
        {
            if(!accessEvents||!method.IsSpecialName)return false;
            return method.Name.StartsWith("add_",StringComparison.Ordinal)||
                   method.Name.StartsWith("remove_",StringComparison.Ordinal)||
                   method.Name.StartsWith("raise_",StringComparison.Ordinal);
        }

        void EventFacts(Type type,JObject row)
        {
            var events=new JArray();
            foreach(var ev in type.GetEvents(AllMembers).OrderBy(e=>e.MetadataToken)){
                if(ev.EventHandlerType==null||ev.EventHandlerType.ContainsGenericParameters)continue;
                var add=ev.GetAddMethod(true);
                var remove=ev.GetRemoveMethod(true);
                var raise=ev.GetRaiseMethod(true);
                var primary=add??remove??raise;
                if(primary==null)continue;
                var record=new JObject{
                    {"name",ev.Name},{"token",ev.MetadataToken},{"owner",RuntimeKey(ev.DeclaringType)},
                    {"handler",RuntimeKey(ev.EventHandlerType)},{"multicast",typeof(MulticastDelegate).IsAssignableFrom(ev.EventHandlerType)},{"attributes",(int)ev.Attributes},
                    {"flags",(primary.IsPublic?16:32)|(primary.IsStatic?8:4)}
                };
                if(add!=null)record["add"]=add.MetadataToken;
                if(remove!=null)record["remove"]=remove.MetadataToken;
                if(raise!=null)record["raise"]=raise.MetadataToken;
                AttributeFacts(ev,record);
                events.Add(record);
            }
            if(events.Count>0)row["events"]=events;
        }
    }
}
