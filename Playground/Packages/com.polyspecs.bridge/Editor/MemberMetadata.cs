using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Retain CLR descriptors, never a dictionary of arbitrary JavaScript
        // property names supplied by the running game. Custom attributes are
        // built from their metadata by the translated constructors on demand.
        readonly HashSet<Type> memberTypes=new HashSet<Type>();
        readonly HashSet<Type> memberRoots=new HashSet<Type>();
        const BindingFlags AllMembers=BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public|
            BindingFlags.NonPublic|BindingFlags.FlattenHierarchy;
        bool reflectFields,reflectAttributes,constructAttributes,reflectConstructors,constructArguments;
        bool retainAllAttributes,constructNonPublic;
        int memberRevision;
        // A known lookup can retain a single property across possible
        // concrete receivers. An enumeration or a computed name needs all
        // matching accessors. Use the same MethodInfo records for both paths.
        readonly HashSet<string> propertyQueries=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        bool reflectProperties,enumerateProperties,readProperties,writeProperties;
        void PropertyQuery(List<Instruction> body,Instruction call,MethodBase method)
        {
            dynamicTypeLookup=true;
            if(method.Name=="GetProperties"){enumerateProperties=true;return;}
            var pars=method.GetParameters();
            int index=body.IndexOf(call)-1;
            if(pars.Length==2&&pars[1].ParameterType==typeof(BindingFlags)&&index>=0&&
                body[index].code.StartsWith("ldc.i4",StringComparison.Ordinal))index--;
            else if(pars.Length!=1){enumerateProperties=true;return;}
            if(index>=0&&body[index].code=="ldstr"&&body[index].operand is string key)
                propertyQueries.Add(key);
            else enumerateProperties=true;
        }

        bool PropertyAccessor(MethodInfo method)
        {
            if(!method.IsSpecialName||!reflectProperties)return false;
            var name=method.Name;
            if(!(readProperties&&name.StartsWith("get_",StringComparison.Ordinal)||
                writeProperties&&name.StartsWith("set_",StringComparison.Ordinal)))return false;
            return enumerateProperties||propertyQueries.Contains(name.Substring(4));
        }

        void PropertyFacts(Type type,JObject row)
        {
            var entries=new JArray();
            foreach(var p in type.GetProperties(AllMembers)){
                var t=p.PropertyType;
                var index=p.GetIndexParameters();
                if(t.ContainsGenericParameters||t.IsByRefLike||t.IsByRef||t.IsPointer||
                    index.Any(a=>a.ParameterType.IsPointer||a.ParameterType.IsByRef||a.ParameterType.IsByRefLike))continue;
                var read=p.GetGetMethod(true);
                var write=p.GetSetMethod(true);
                if(read==null&&write==null)continue;
                var owner=PlayerType(p.DeclaringType);
                var info=new JObject{
                    {"owner",Descriptor(owner)},{"name",p.Name},{"token",p.MetadataToken},
                    {"attributes",(int)p.Attributes},{"flags",(read?.IsPublic==true||write?.IsPublic==true?16:32)|
                        ((read??write).IsStatic?8:4)},
                    {"propertyType",Descriptor(t)},{"index",new JArray(index.Select(a=>Descriptor(a.ParameterType)))}
                };
                memberRoots.Add(t);
                foreach(var a in index)memberRoots.Add(a.ParameterType);
                foreach(var pair in new[]{("get",read),("set",write)}){
                    var m=pair.Item2;
                    if(m==null)continue;
                    var slot=new JObject{{"token",m.MetadataToken},{"public",m.IsPublic}};
                    if(m.IsVirtual)slot["virtual"]=true;
                    info[pair.Item1]=slot;
                }
                AttributeFacts(p,info);
                entries.Add(info);
            }
            if(entries.Count!=0)row["properties"]=entries;
        }

        void MemberRequest(MethodBase method)
        {
            var owner=method.DeclaringType;
            var name=method.Name;
            bool fields=owner==typeof(FieldInfo)||owner==typeof(Type)&&(name=="GetFields"||name=="GetField");
            bool attributes=(owner==typeof(Type)||typeof(MemberInfo).IsAssignableFrom(owner)||
                owner==typeof(Attribute)||owner==typeof(CustomAttributeExtensions))&&
                (name=="GetCustomAttributes"||name=="GetCustomAttribute"||name=="IsDefined");
            bool control=owner==typeof(UnityEngine.GUIUtility)&&name=="GetStateObject";
            bool activate=control||owner==typeof(Activator)&&!method.IsGenericMethod&&name=="CreateInstance";
            bool member=owner==typeof(MemberInfo)&&(name=="get_MetadataToken"||
                name=="get_ReflectedType"||name=="get_MemberType");
            if(owner==typeof(PropertyInfo)||owner==typeof(Type)&&(name=="GetProperties"||name=="GetProperty")){
                var args=method.GetParameters();
                if(args.Any(p=>p.ParameterType==typeof(Binder)||p.ParameterType==typeof(ParameterModifier[])))
                    throw new NotSupportedException("Use the default CLR property binder and exact index types.");
                reflectProperties=true;
                readProperties|=name is "GetValue" or "get_GetMethod" or "GetGetMethod" or "GetAccessors";
                writeProperties|=name is "SetValue" or "get_SetMethod" or "GetSetMethod" or "GetAccessors";
            }else if(!fields&&!attributes&&!activate&&!member)return;
            if(owner==typeof(Attribute)||owner==typeof(CustomAttributeExtensions)){
                var args=method.GetParameters();
                if(args.Length==0||!typeof(MemberInfo).IsAssignableFrom(args[0].ParameterType))
                    throw new NotSupportedException("Attribute lookup requires a type or retained member.");
            }
            if(activate&&!control){
                var pars=method.GetParameters().Select(p=>p.ParameterType).ToArray();
                if(pars.Length==0||pars[0]!=typeof(Type)||pars.Length>2||
                    pars.Length==2&&pars[1]!=typeof(bool)&&pars[1]!=typeof(object[]))
                    throw new NotSupportedException("Use a retained type, arguments or nonPublic with Activator.CreateInstance.");
                constructArguments|=pars.Length==2&&pars[1]==typeof(object[]);
                constructNonPublic|=pars.Length==2&&pars[1]==typeof(bool);
            }
            if(attributes&&method.IsGenericMethod)typeLiterals.Add(method.GetGenericArguments()[0]);
            if(attributes&&name!="IsDefined"&&!method.IsGenericMethod&&!method.GetParameters().Any(p=>p.ParameterType==typeof(Type)))
                retainAllAttributes=true;
            reflectFields|=fields;
            reflectAttributes|=attributes;
            constructAttributes|=attributes&&name!="IsDefined";
            reflectConstructors|=activate;
            typeRequests.Add("$members");
            typeRequests.Add("get_BaseType");
            UsesValueContracts=true;
        }

        JToken ConstantMetadata(object value)
        {
            if(value==null)return JValue.CreateNull();
            if(value is Type type){
                typeLiterals.Add(type);
                return Descriptor(type);
            }
            if(value is IEnumerable<CustomAttributeTypedArgument> sequence)
                return new JArray(sequence.Select(item=>ConstantMetadata(item.Value)));
            if(value is CustomAttributeTypedArgument arg)return ConstantMetadata(arg.Value);
            if(value is char c)return (int)c;
            if(value is bool b)return b?1:0;
            if(value is long||value is ulong){
                UsesInt64=true;
                ulong bits=value is long n?unchecked((ulong)n):(ulong)value;
                return new JObject{{"bits",new JArray(unchecked((uint)bits),unchecked((int)(bits>>32)))}};
            }
            if(value is float f&&!float.IsFinite(f)||value is double d&&!double.IsFinite(d))
                return new JObject{{"special",value.ToString()}};
            return new JValue(value);
        }

        void AttributeFacts(MemberInfo member,JObject row)
        {
            if(!reflectAttributes)return;
            var attrs=new JArray();
            foreach(var a in CustomAttributeData.GetCustomAttributes(member)){
                var attribute=PlayerType(a.AttributeType);
                if(attribute.ContainsGenericParameters)continue;
                var parents=new List<string>();
                for(var p=attribute;p!=null&&p!=typeof(object);p=p.BaseType)parents.Add(Descriptor(p));
                var spec=new JObject{{"type",Descriptor(attribute)},{"parents",new JArray(parents)}};
                attrs.Add(spec);
                for(var b=attribute;b!=null&&b!=typeof(Attribute);b=b.BaseType){
                    var usage=CustomAttributeData.GetCustomAttributes(b).FirstOrDefault(d=>d.AttributeType==typeof(AttributeUsageAttribute));
                    if(usage==null)continue;
                    foreach(var nv in usage.NamedArguments)
                        if(nv.MemberName=="Inherited"||nv.MemberName=="AllowMultiple")spec[nv.MemberName]=(bool)nv.TypedValue.Value;
                    break;
                }
                if(!constructAttributes||!retainAllAttributes&&!typeLiterals.Any(t=>typeof(Attribute).IsAssignableFrom(t)&&
                    parents.Contains(Descriptor(t))))continue;
                // Never instantiate an attribute in the editor to harvest
                // values. Named setters and constructor side effects belong
                // to the player, just like any other managed method.
                var ctor=a.Constructor;
                if(ManagedBody(ctor)==null)continue;
                Observe(attribute);
                runtimeSources.Add(attribute);
                EnsureInitializer(attribute);
                spec["ctor"]=Id(ctor);
                spec["args"]=new JArray(a.ConstructorArguments.Select(p=>ConstantMetadata(p.Value)));
                if(a.NamedArguments.Count!=0){
                    var init=new JArray();
                    foreach(var nv in a.NamedArguments){
                        var set=new JObject{{"name",nv.MemberName},{"value",ConstantMetadata(nv.TypedValue.Value)}};
                        if(nv.MemberInfo is PropertyInfo prop){
                            var setter=prop.GetSetMethod(true);
                            if(setter==null)throw new NotSupportedException("Missing attribute setter "+prop.Name);
                            set["setter"]=Id(setter);
                        }
                        init.Add(set);
                    }
                    spec["init"]=init;
                }
            }
            if(attrs.Count!=0)row["custom"]=attrs;
        }

        void FieldFacts(Type type,JObject row)
        {
            var fields=new JArray();
            // Query the actual CLR to preserve metadata order and inherited
            // visibility rules. Private fields of a base belong to that type.
            foreach(var f in type.GetFields(AllMembers)){
                var t=f.FieldType;
                if(t.IsByRefLike||t.IsPointer||t.ContainsGenericParameters)continue;
                var owner=PlayerType(f.DeclaringType);
                var info=new JObject{
                    {"owner",Descriptor(owner)},{"name",f.Name},{"token",f.MetadataToken},
                    {"attributes",(int)f.Attributes},{"flags",(f.IsPublic?16:32)|(f.IsStatic?8:4)},
                    {"shape",ValueShape(t)},{"fieldType",Descriptor(t)},
                    {"security",(f.IsSecurityCritical?1:0)|(f.IsSecuritySafeCritical?2:0)|(f.IsSecurityTransparent?4:0)}
                };
                memberRoots.Add(t);
                if(f.IsLiteral){
                    info["constant"]=ConstantMetadata(f.GetRawConstantValue());
                    if(t.IsEnum)info["constantType"]=Descriptor(Enum.GetUnderlyingType(t));
                }else if(Compiles(owner)||!f.IsStatic&&owner.IsValueType&&f.IsPublic){
                    if(f.IsStatic)EnsureInitializer(owner);
                    info["slot"]=f.IsStatic?TypeKey(owner)+"."+f.Name:f.Name;
                }
                AttributeFacts(f,info);
                fields.Add(info);
            }
            row["fields"]=fields;
        }

        void ConstructorFacts(Type type,JObject row)
        {
            if(type.IsAbstract||type.ContainsGenericParameters||type.IsPointer||type.IsByRef||
                type.IsByRefLike||typeof(UnityEngine.Object).IsAssignableFrom(type)||typeof(Delegate).IsAssignableFrom(type))return;
            if(type.IsValueType){
                row["zero"]=ValueShape(type);
                if(type.IsPrimitive||type.IsEnum)row["scalar"]=true;
            }
            if(!Compiles(type)||type.IsArray)return;
            var ctors=new JArray();
            foreach(var ctor in type.GetConstructors(Instance)){
                var parameters=ctor.GetParameters();
                // CreateInstance(Type, object[]) only considers public
                // constructors. The Boolean overload can additionally reach
                // a nonpublic parameterless constructor, never private ones
                // with arguments. Apply the same rule here as at dispatch.
                if(!ctor.IsPublic&&(!constructNonPublic||parameters.Length!=0))continue;
                if(!constructArguments&&parameters.Length!=0||ManagedBody(ctor)==null||
                    parameters.Any(p=>p.ParameterType.IsByRef||p.ParameterType.IsPointer||p.ParameterType.IsByRefLike))continue;
                Observe(type);
                EnsureInitializer(type);
                ctors.Add(new JObject{{"id",Id(ctor)},{"public",ctor.IsPublic},
                    {"params",new JArray(parameters.Select(p=>ValueShape(p.ParameterType)))}});
            }
            if(ctors.Count!=0)row["ctors"]=ctors;
        }

        void LinkMemberFacts()
        {
            if(!typeRequests.Contains("$members"))return;
            types["$members"]??=new JObject();
            types["$reflection"]??=new JObject();
            var revision=(reflectFields?1:0)|(reflectAttributes?2:0)|(constructAttributes?4:0)|
                (reflectConstructors?8:0)|(constructArguments?16:0)|(retainAllAttributes?32:0)|(constructNonPublic?64:0)|(reflectProperties?128:0);
            if(memberRevision!=revision){memberTypes.Clear();memberRevision=revision;}
            int previous;
            do{
                previous=typeLiterals.Count;
                var inputs=typeLiterals.Concat(sceneTypes).Concat(receivers).Concat(reflectedTypes)
                    .Concat(runtimeSources.Where(t=>t.IsEnum)).Select(PlayerType).Distinct()
                    .Where(t=>!t.ContainsGenericParameters&&!t.IsPointer&&!t.IsByRef&&!t.IsByRefLike&&!t.IsArray)
                    .OrderBy(Descriptor,StringComparer.Ordinal).ToArray();
                foreach(var root in inputs){
                    for(var t=root;t!=null&&t!=typeof(object);t=t.BaseType){
                        if(!memberTypes.Add(t))continue;
                        var key=Descriptor(t);
                        var row=new JObject{{"token",t.MetadataToken},{"type",TypeKey(t)}};
                        if(t.DeclaringType!=null)row["owner"]=Descriptor(t.DeclaringType);
                        types["$members"][key]=row;
                        AttributeFacts(t,row);
                        if(reflectFields&&(Compiles(t)||t.IsEnum||typeLiterals.Contains(t)))FieldFacts(t,row);
                        if(reflectProperties&&(Compiles(t)||typeLiterals.Contains(t)))PropertyFacts(t,row);
                        if(reflectConstructors)ConstructorFacts(t,row);
                    }
                }
            }while(typeLiterals.Count!=previous);
        }
    }
}
