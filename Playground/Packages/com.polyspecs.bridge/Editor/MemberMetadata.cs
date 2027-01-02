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
                if(queryParameters)info["parameters"]=Parameters(index);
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
            bool signature=SignatureRequest(owner,name);
            if(owner==typeof(MethodBase)&&name is "GetMethodFromHandle" or "get_MethodHandle"){
                dynamicTypeLookup=UsesValueContracts=queryParameters=true;
                typeRequests.Add("$members");
            }
            if(owner==typeof(Type)&&name is "GetMethod" or "GetConstructor" or "GetProperty"){
                typeRequests.Add("IsAssignableFrom");
                signature=true;
            }
            bool fields=owner==typeof(FieldInfo)||owner==typeof(Type)&&(name=="GetFields"||name=="GetField");
            bool data=owner==typeof(CustomAttributeData)||name is "GetCustomAttributesData" or "get_CustomAttributes";
            if(owner==typeof(CustomAttributeData)){
                dataArguments|=name=="get_ConstructorArguments";
                dataConstructor|=name=="get_Constructor";
                dataNames|=name=="get_NamedArguments";
                if(name=="GetCustomAttributes"){
                    var target=method.GetParameters()[0].ParameterType;
                    assemblyAttributes|=target==typeof(Assembly)||target==typeof(Module);
                    queryParameters|=target==typeof(ParameterInfo);
                }
            }
            bool attributes=owner==typeof(CustomAttributeData)||(owner==typeof(Type)||typeof(MemberInfo).IsAssignableFrom(owner)||
                owner==typeof(Attribute)||owner==typeof(CustomAttributeExtensions)||owner==typeof(Assembly)||
                owner==typeof(ParameterInfo)||owner==typeof(Module)||owner==typeof(ICustomAttributeProvider))&&
                (data||name=="GetCustomAttributes"||name=="GetCustomAttribute"||name=="IsDefined");
            // A reflected property asks for attributes through Unity.Properties,
            // without a separate MemberInfo.GetCustomAttributes call in game IL.
            // Retain the requested types and construct them only in the player.
            if(owner.Namespace=="Unity.Properties"&&owner.Name is ("IProperty" or "Property`2")&&
                name is ("HasAttribute" or "GetAttribute" or "GetAttributes"))
                attributes=true;
            bool control=owner==typeof(UnityEngine.GUIUtility)&&name=="GetStateObject";
            bool activate=control||owner==typeof(Activator)&&!method.IsGenericMethod&&name=="CreateInstance";
            bool member=owner==typeof(MemberInfo)&&(name=="get_MetadataToken"||name=="HasSameMetadataDefinitionAs"||
                name=="get_ReflectedType"||name=="get_MemberType");
            if(owner==typeof(PropertyInfo)||owner==typeof(Type)&&(name=="GetProperties"||name=="GetProperty")){
                reflectProperties=true;
                readProperties|=name is "GetValue" or "get_GetMethod" or "GetGetMethod" or "GetAccessors";
                writeProperties|=name is "SetValue" or "get_SetMethod" or "GetSetMethod" or "GetAccessors";
            }else if(!fields&&!attributes&&!activate&&!member&&!signature)return;
            if(owner==typeof(Attribute)||owner==typeof(CustomAttributeExtensions)){
                var args=method.GetParameters();
                if(args.Length!=0&&(args[0].ParameterType==typeof(Assembly)||args[0].ParameterType==typeof(Module)))assemblyAttributes=true;
                if(args.Length!=0&&args[0].ParameterType==typeof(ParameterInfo))queryParameters=true;
                if(args.Length==0||!typeof(MemberInfo).IsAssignableFrom(args[0].ParameterType)&&
                    args[0].ParameterType!=typeof(ParameterInfo)&&args[0].ParameterType!=typeof(Assembly)&&args[0].ParameterType!=typeof(Module))
                    throw new NotSupportedException("Attribute lookup requires a type or retained member. "+method);
            }
            if(activate&&!control){
                var pars=method.GetParameters().Select(p=>p.ParameterType).ToArray();
                bool flags=(pars.Length==5||pars.Length==6)&&pars[1]==typeof(BindingFlags)&&
                    pars[2]==typeof(Binder)&&pars[3]==typeof(object[])&&pars[4]==typeof(System.Globalization.CultureInfo);
                if(pars.Length==0||pars[0]!=typeof(Type)||!flags&&pars.Length>2||
                    pars.Length==2&&pars[1]!=typeof(bool)&&pars[1]!=typeof(object[]))
                    throw new NotSupportedException("Create an instance from a retained type and arguments.");
                constructArguments|=flags||pars.Length==2&&pars[1]==typeof(object[]);
                constructNonPublic|=flags||pars.Length==2&&pars[1]==typeof(bool);
                typeRequests.Add("IsAssignableFrom");
            }
            if(attributes&&method.IsGenericMethod)typeLiterals.Add(method.GetGenericArguments()[0]);
            if(attributes&&!data&&name!="IsDefined"&&!method.IsGenericMethod&&!method.GetParameters().Any(p=>p.ParameterType==typeof(Type)))
                retainAllAttributes=true;
            if(attributes&&(owner==typeof(Assembly)||owner==typeof(Module)||owner==typeof(ICustomAttributeProvider)))assemblyAttributes=true;
            if(assemblyAttributes)dynamicTypeLookup=true;
            reflectFields|=fields;
            reflectAttributes|=attributes;
            constructAttributes|=attributes&&!data&&name!="IsDefined";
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

        static bool PropertyReadOnly(MemberInfo member)
        {
            var create=member.CustomAttributes.FirstOrDefault(a=>a.AttributeType.FullName=="Unity.Properties.CreatePropertyAttribute");
            return create!=null&&create.NamedArguments.Any(p=>p.MemberName=="ReadOnly"&&p.TypedValue.Value is true);
        }

        // Metadata-only queries must never run an attribute constructor or
        // a named setter. Keep its signature and constants separate from
        // the optional factory linked for GetCustomAttributes().
        bool dataArguments,dataConstructor,dataNames;
        JObject AttributeArgument(CustomAttributeTypedArgument arg)
        {
            var t=PlayerType(arg.ArgumentType);
            var fact=new JObject{{"type",Descriptor(t)}};
            if(arg.Value is IEnumerable<CustomAttributeTypedArgument> elements){
                fact["items"]=new JArray(elements.Select(AttributeArgument));
            }else{
                fact["value"]=ConstantMetadata(arg.Value);
                if(t.IsValueType)fact["shape"]=ValueShape(t.IsEnum?Enum.GetUnderlyingType(t):t);
            }
            return fact;
        }

        void AttributeDescription(CustomAttributeData data,JObject spec)
        {
            if(dataConstructor){
                var ctor=data.Constructor;
                var args=ctor.GetParameters();
                var info=new JObject{
                    {"token",ctor.MetadataToken},{"attributes",(int)ctor.Attributes},
                    {"convention",(int)ctor.CallingConvention},{"flags",ctor.IsPublic?20:36},
                    {"args",new JArray(args.Select(p=>Descriptor(p.ParameterType)))}
                };
                if(queryParameters)info["parameters"]=new JArray(args.Select(p=>new JObject{
                    {"name",p.Name},{"type",Descriptor(p.ParameterType)},{"position",p.Position},
                    {"attributes",(int)p.Attributes},{"token",p.MetadataToken}
                }));
                spec["constructor"]=info;
            }
            if(dataArguments&&data.ConstructorArguments.Count!=0)
                spec["arguments"]=new JArray(data.ConstructorArguments.Select(AttributeArgument));
            if(!dataNames||data.NamedArguments.Count==0)return;
            var pairs=new JArray();
            foreach(var nv in data.NamedArguments){
                var member=nv.MemberInfo;
                var entry=new JObject{{"owner",Descriptor(member.DeclaringType)},
                    {"token",member.MetadataToken},{"name",member.Name},{"flags",20}};
                if(member is FieldInfo field){
                    entry["fieldType"]=Descriptor(field.FieldType);
                    entry["attributes"]=(int)field.Attributes;
                    entry["slot"]=field.Name;
                    entry["shape"]=ValueShape(field.FieldType);
                }else if(member is PropertyInfo property){
                    entry["propertyType"]=Descriptor(property.PropertyType);
                    entry["attributes"]=(int)property.Attributes;
                    entry["index"]=new JArray();
                }
                pairs.Add(new JObject{{"member",entry},{"argument",AttributeArgument(nv.TypedValue)}});
            }
            spec["named"]=pairs;
        }

        void AttributeFacts(MemberInfo member,JObject row)
        {
            if(UsesPanelData&&member is (FieldInfo or PropertyInfo)&&PropertyReadOnly(member))
                row["propertyReadOnly"]=true;
            if(reflectAttributes)AttributeFacts(CustomAttributeData.GetCustomAttributes(member),row);
        }

        void AttributeFacts(IList<CustomAttributeData> data,JObject row)
        {
            if(!reflectAttributes)return;
            var attrs=new JArray();
            foreach(var a in data){
                var attribute=PlayerType(a.AttributeType);
                if(attribute.ContainsGenericParameters)continue;
                var parents=new List<string>();
                for(var p=attribute;p!=null&&p!=typeof(object);p=p.BaseType)parents.Add(Descriptor(p));
                var spec=new JObject{{"type",Descriptor(attribute)},{"parents",new JArray(parents)}};
                attrs.Add(spec);
                if(dataConstructor||dataArguments||dataNames)AttributeDescription(a,spec);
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
                    if(f.IsStatic&&f.IsDefined(typeof(ThreadStaticAttribute),false)){
                        info["threadStatic"]=true;
                        UsesScheduling=true;
                    }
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
            bool standardError=!Compiles(type)&&typeof(Exception).IsAssignableFrom(type)&&
                (type.Assembly==typeof(Exception).Assembly||type.Assembly==typeof(System.IO.InvalidDataException).Assembly)&&
                TypeKey(type).StartsWith("System.",StringComparison.Ordinal)&&type.Name.EndsWith("Exception",StringComparison.Ordinal);
            bool binding=CollectionFactory(type)||standardError;
            if(type.IsArray||!binding&&!Compiles(type))return;
            var ctors=new JArray();
            foreach(var ctor in type.GetConstructors(Instance)){
                var parameters=ctor.GetParameters();
                bool allowed=(ctor.IsPublic||constructNonPublic)&&(constructArguments||parameters.Length==0);
                if(!constructorLookup&&!allowed)continue;
                if(standardError&&(parameters.Length>2||parameters.Length>0&&parameters[0].ParameterType!=typeof(string)||
                    parameters.Length==2&&parameters[1].ParameterType!=typeof(Exception)))continue;
                if(binding&&(!ctor.IsPublic||parameters.Any(p=>p.ParameterType.Namespace=="System.Runtime.Serialization")))continue;
                bool executable=(allowed||invokeConstructor||methodLiterals.Contains(ctor))&&(binding||ManagedBody(ctor)!=null)&&
                    !parameters.Any(p=>p.ParameterType.IsPointer||p.ParameterType.IsByRefLike||
                        p.ParameterType.IsByRef&&(p.ParameterType.GetElementType().IsPointer||p.ParameterType.GetElementType().IsByRefLike));
                // Enumerating framework constructors does not acquire an
                // operating-system file handle. Keep the signature, mark
                // the platform boundary and refuse late invocation there.
                bool osHandle=type==typeof(System.IO.FileStream)&&
                    !FilePathConstructor(parameters.Select(p=>p.ParameterType).ToArray());
                if(!constructorLookup&&!executable)continue;
                var entry=new JObject{{"public",ctor.IsPublic}};
                if(constructorLookup||executable){
                    entry["token"]=ctor.MetadataToken;
                    entry["args"]=new JArray(parameters.Select(p=>RuntimeKey(p.ParameterType)));
                    SignatureFacts(ctor,entry);
                }
                if(executable){
                    if(binding){
                        entry["factory"]=true;
                        factoryBindings.Add(ctor);
                    }else{
                        Observe(type);
                        EnsureInitializer(type);
                    }
                    if(osHandle){
                        entry["platform"]="Operating system handles and file security descriptors are unavailable on the Lens.";
                        report.Warn("PS376","System.IO.FileStream","Reflection can list all constructors. Use a game path to open a file. Invoking a handle or security constructor throws PlatformNotSupportedException.");
                    }else entry["id"]=Id(ctor);
                    entry["params"]=new JArray(parameters.Select(p=>{
                        var shape=ValueShape(p.ParameterType);
                        if(p.ParameterType.IsByRef)shape.Add(p.IsOut?2:1);
                        return shape;
                    }));
                }
                ctors.Add(entry);
            }
            if(ctors.Count!=0)row["ctors"]=ctors;
        }

        // A constructor with a built-in binding has no C# body in the
        // player. Compile the same allocation expression used by newobj.
        // This preserves type tags, comparers and collection shapes for
        // constructors reached only through fields and parameter metadata.
        readonly HashSet<ConstructorInfo> factoryBindings=new HashSet<ConstructorInfo>();
        static bool CollectionFactory(Type type)
        {
            if(!type.IsGenericType||type.ContainsGenericParameters)return false;
            return CollectionFamily(type.GetGenericTypeDefinition());
        }
        static bool CollectionFamily(Type family)
        {
            return family==typeof(List<>)||family==typeof(Dictionary<,>)||family==typeof(HashSet<>)||
                family==typeof(Queue<>)||family==typeof(Stack<>);
        }
        string ForwardFactory(ConstructorInfo ctor)
        {
            var args=ctor.GetParameters().Select((p,i)=>"a["+i+"]").ToArray();
            return "function(R,a){R.step();return "+TranslateCall(ctor,true,"null",args)+";}";
        }

        readonly HashSet<Type> expandedMembers=new HashSet<Type>();
        void LinkMemberFacts()
        {
            if(!typeRequests.Contains("$members"))return;
            types["$members"]??=new JObject();
            types["$reflection"]??=new JObject();
            var revision=(reflectFields?1:0)|(reflectAttributes?2:0)|(constructAttributes?4:0)|
                (reflectConstructors?8:0)|(constructArguments?16:0)|(retainAllAttributes?32:0)|(constructNonPublic?64:0)|(reflectProperties?128:0)|
                (constructorLookup?256:0)|(invokeConstructor?512:0)|(queryParameters?1024:0)|(reflectEvents?2048:0)|(listMembers?4096:0);
            if(assemblyAttributes){
                var table=(JObject)(types["$assemblyAttributes"]??=new JObject());
                foreach(var assembly in initializedModules.OrderBy(ModuleName,StringComparer.Ordinal).ToArray()){
                    var key=ModuleName(assembly);
                    if(table[key]!=null&&memberRevision==revision)continue;
                    var meta=new JObject();
                    AttributeFacts(CustomAttributeData.GetCustomAttributes(assembly),meta);
                    var module=new JObject{{"name",assembly.ManifestModule.Name}};
                    AttributeFacts(CustomAttributeData.GetCustomAttributes(assembly.ManifestModule),module);
                    meta["module"]=module;
                    table[key]=meta;
                }
            }
            if(memberRevision!=revision){memberTypes.Clear();expandedMembers.Clear();memberRevision=revision;}
            int previous;
            do{
                previous=typeLiterals.Count+memberRoots.Count;
                var inputs=typeLiterals.Concat(sceneTypes).Concat(receivers).Concat(reflectedTypes)
                    .Concat(runtimeSources.Where(t=>t.IsEnum))
                    .Concat(memberRoots.Where(t=>reflectConstructors&&CollectionFactory(t)))
                    .Select(PlayerType).Distinct()
                    .Where(t=>!t.ContainsGenericParameters&&!t.IsPointer&&!t.IsByRef&&!t.IsByRefLike&&!t.IsArray)
                    .OrderBy(Descriptor,StringComparer.Ordinal).ToArray();
                foreach(var root in inputs){
                    for(var t=root;t!=null&&t!=typeof(object);t=t.BaseType){
                        var key=Descriptor(t);
                        var expand=typeLiterals.Contains(t)&&expandedMembers.Add(t);
                        if(!memberTypes.Add(t)){
                            // A closed binding may be discovered first as a ctor
                            // dependency, then as a reflected type in its own right.
                            if(!expand)continue;
                        }
                        var row=new JObject{{"token",t.MetadataToken},{"type",TypeKey(t)}};
                        if(t.DeclaringType!=null)row["owner"]=Descriptor(t.DeclaringType);
                        row["module"]=ModuleName(t.Assembly);
                        types["$members"][key]=row;
                        AttributeFacts(t,row);
                        if(reflectFields&&(Compiles(t)||t.IsEnum||typeLiterals.Contains(t)))FieldFacts(t,row);
                        if(reflectProperties&&(Compiles(t)||typeLiterals.Contains(t)))PropertyFacts(t,row);
                        if(reflectEvents&&(Compiles(t)||typeLiterals.Contains(t)))EventFacts(t,row);
                        if(reflectConstructors)ConstructorFacts(t,row);
                    }
                }
                LinkModuleDefinitions();
            }while(typeLiterals.Count+memberRoots.Count!=previous);
        }
    }
}
