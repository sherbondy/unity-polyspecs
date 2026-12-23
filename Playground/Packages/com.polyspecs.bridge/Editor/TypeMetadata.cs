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
        readonly HashSet<string> typeRequests=new HashSet<string>();

        // Keep a per-member projection of the player's CLR type system.
        // Querying an enum or a generic argument never roots method bodies.
        void TypeRequest(Type owner,string member)
        {
            if(owner==typeof(Type)&&member=="MakeArrayType"){
                UsesRectArrays=UsesValueContracts=true;
                typeRequests.Add("$array");
            }
            if(owner==typeof(Type)&&member!="GetTypeFromHandle"&&member!="GetType"&&member!="GetMethod"&&
                member!="get_Assembly"&&member!="op_Equality"&&member!="op_Inequality"||
                owner==typeof(Nullable)&&member=="GetUnderlyingType"){
                typeRequests.Add(member);
                UsesValueContracts=true;
            }
        }

        static string Descriptor(Type t)
        {
            if(t==null)return null;
            if(t.IsGenericParameter){
                if(t.DeclaringMethod!=null)return "!!"+Descriptor(t.DeclaringType)+"#"+t.DeclaringMethod.MetadataToken+":"+t.GenericParameterPosition;
                return "!"+t.DeclaringType?.FullName+":"+t.GenericParameterPosition;
            }
            if(t.IsByRef||t.IsPointer)return Descriptor(t.GetElementType())+(t.IsByRef?"&":"*");
            if(t.ContainsGenericParameters&&t.IsGenericType&&!t.IsGenericTypeDefinition)
                return TypeKey(t.GetGenericTypeDefinition())+"<"+string.Join(",",t.GetGenericArguments().Select(Descriptor))+">";
            return RuntimeKey(t);
        }

        void EnumRequest(MethodBase method)
        {
            var owner=method.DeclaringType;
            var name=method.Name;
            if(owner==typeof(Enum)&&name!="HasFlag"||owner==typeof(Type)&&
                (name=="GetEnumNames"||name=="GetEnumValues"||name=="GetEnumName"||name=="IsEnumDefined")){
                UsesValueContracts=true;
                typeRequests.Add("$enums");
                if(method.IsGenericMethod)typeLiterals.Add(method.GetGenericArguments()[0]);
            }
        }

        JObject EnumInfo(Type t)
        {
            EnumTable(t);
            var scalar=Enum.GetUnderlyingType(t);
            var width=System.Runtime.InteropServices.Marshal.SizeOf(scalar)*8;
            if(width==64)UsesInt64=true;
            // A nested enum inherits its declaring type's generic
            // parameters. Mono cannot allocate an array of an open type,
            // but each literal's storage value is concrete and the order of
            // GetNames still matches the CLR's unsigned value ordering.
            var names=Enum.GetNames(t);
            var values=t.ContainsGenericParameters
                ?names.Select(n=>t.GetField(n,BindingFlags.Public|BindingFlags.Static).GetRawConstantValue()).ToArray()
                :Enum.GetValues(t).Cast<object>().ToArray();
            return new JObject{
                {"base",Descriptor(scalar)},{"code",(int)Type.GetTypeCode(scalar)},
                {"width",width},{"signed",scalar==typeof(sbyte)||scalar==typeof(short)||scalar==typeof(int)||scalar==typeof(long)},
                {"names",new JArray(names)},
                {"values",new JArray(values.Select(v=>Convert.ToDecimal(v).ToString(System.Globalization.CultureInfo.InvariantCulture)))},
                {"preferred",new JArray(values.Select(v=>Enum.GetName(t,v)))}
            };
        }

        void FinishTypeFacts()
        {
            if(typeRequests.Count==0)return;
            bool Has(string member)=>typeRequests.Contains(member);
            var pending=new HashSet<Type>(typeLiterals.Concat(runtimeSources).Concat(runtimeTargets)
                .Concat(sceneTypes).Concat(receivers).Concat(reflectedTypes).Concat(memberRoots).Concat(memberTypes)
                .Concat(new[]{typeof(bool),typeof(byte),typeof(sbyte),typeof(short),typeof(ushort),typeof(int),
                    typeof(uint),typeof(long),typeof(ulong),typeof(float),typeof(double),typeof(char),typeof(decimal),
                    typeof(string),typeof(object),typeof(Type),typeof(Array),typeof(void)}));
            bool generic=Has("GetGenericArguments")||Has("get_GenericTypeArguments")||Has("GetGenericTypeDefinition")||
                Has("GetUnderlyingType")||Has("MakeGenericType");
            bool assign=Has("IsAssignableFrom")||Has("IsInstanceOfType");
            bool interfaces=Has("GetInterfaces")||Has("GetInterface");
            if(Has("MakeArrayType"))pending.Add(typeof(Array));
            bool modifiers=Has("MakeByRefType")||Has("MakePointerType");
            var queue=new Queue<Type>(pending);
            void Keep(Type t){if(t!=null&&pending.Add(t))queue.Enqueue(t);}
            // Follow requested edges to a fixed point. Never instantiate
            // arbitrary generics or scan every type in a dependency.
            while(queue.Count>0){
                var t=queue.Dequeue();
                if(t.HasElementType)Keep(t.GetElementType());
                if(t.IsGenericParameter||t.IsNested)Keep(t.DeclaringType);
                if(generic&&t.IsGenericType){
                    Keep(t.GetGenericTypeDefinition());
                    foreach(var p in t.GetGenericArguments())Keep(p);
                }
                if(Has("GetGenericParameterConstraints")&&t.IsGenericParameter)
                    foreach(var p in t.GetGenericParameterConstraints())Keep(p);
                if(Has("get_BaseType")||Has("IsSubclassOf"))Keep(t.BaseType);
                if((Has("GetEnumUnderlyingType")||Has("$enums"))&&t.IsEnum)Keep(Enum.GetUnderlyingType(t));
                if(Has("$enums")&&t.IsEnum)TypeTag(t.MakeArrayType(),"null");
                if(interfaces)foreach(var p in t.GetInterfaces())Keep(p);
            }
            var lookups=typeRequests.Where(x=>x.StartsWith("get_",StringComparison.Ordinal))
                .OrderBy(x=>x,StringComparer.Ordinal)
                .Select(x=>typeof(Type).GetProperty(x.Substring(4)))
                .Where(p=>p!=null&&p.PropertyType==typeof(bool)).ToArray();
            var data=new JObject();
            // Query the player profile for modified primitive equivalence.
            // E.g. signed storage and its unsigned counterpart may compare
            // equal as pointers while the ordinary types remain distinct.
            if(modifiers&&assign){
                var primitives=new[]{typeof(bool),typeof(byte),typeof(sbyte),typeof(char),typeof(short),typeof(ushort),
                    typeof(int),typeof(uint),typeof(long),typeof(ulong),typeof(float),typeof(double),typeof(IntPtr),typeof(UIntPtr)};
                var table=new JObject();
                foreach(string symbol in new[]{"*","&"}){
                    Type Change(Type t)=>symbol=="*"?t.MakePointerType():t.MakeByRefType();
                    var sets=new JObject();
                    foreach(var source in primitives)
                        sets[Descriptor(source)]=new JArray(primitives.Where(dest=>Change(dest).IsAssignableFrom(Change(source))).Select(Descriptor));
                    table[symbol]=sets;
                }
                types["$modifiers"]=table;
            }
            var assignmentTargets=assign?ContractForms(pending):null;
            foreach(var t in pending.OrderBy(Descriptor,StringComparer.Ordinal)){
                var key=Descriptor(t);
                RetainBurstType(t,key);
                var row=new JObject();
                if(Has("$array")&&!t.IsByRef&&!t.IsByRefLike&&!t.IsPointer&&!t.ContainsGenericParameters&&t!=typeof(void)){
                    Type scalar=t.IsEnum?Enum.GetUnderlyingType(t):t;
                    row["storage"]=new JArray(ValueShape(t),t.IsPrimitive||t.IsEnum,
                        scalar==typeof(int)?1:scalar==typeof(uint)?2:0);
                }
                foreach(var p in lookups)
                    if((bool)p.GetValue(t))row[p.Name]=true;
                if(Has("get_FullName")||Has("GetInterface"))row["full"]=PublicName(t.FullName);
                if(Has("get_Namespace"))row["ns"]=t.Namespace;
                if(Has("get_AssemblyQualifiedName"))row["qualified"]=PublicName(t.AssemblyQualifiedName);
                if(t.DeclaringType!=null)row["owner"]=Descriptor(t.DeclaringType);
                if(modifiers&&!t.IsByRef){
                    if(assign&&t.IsValueType)row["valueElement"]=true;
                    if(assign&&t.IsEnum)row["number"]=Descriptor(Enum.GetUnderlyingType(t));
                    foreach(var symbol in new[]{"*","&"}){
                        if(symbol=="*"? !Has("MakePointerType"): !Has("MakeByRefType"))continue;
                        var changed=symbol=="*"?t.MakePointerType():t.MakeByRefType();
                        var flags=new JObject();
                        foreach(var p in lookups)if((bool)p.GetValue(changed))flags[p.Name]=true;
                        if(Has("get_Attributes"))flags["attributes"]=(int)changed.Attributes;
                        row[symbol]=flags;
                    }
                }
                if(Has("get_Attributes"))row["attributes"]=(int)t.Attributes;
                if(Has("GetTypeCode"))row["code"]=(int)Type.GetTypeCode(t);
                if(Has("get_BaseType")||Has("IsSubclassOf"))row["base"]=Descriptor(t.BaseType);
                if(t.HasElementType&&Has("GetElementType"))row["element"]=Descriptor(t.GetElementType());
                if(t.IsArray&&Has("GetArrayRank"))row["rank"]=t.GetArrayRank();
                if(generic&&t.IsGenericType){
                    row["definition"]=Descriptor(t.GetGenericTypeDefinition());
                    row["arguments"]=new JArray(t.GetGenericArguments().Select(Descriptor));
                    if(t.IsGenericTypeDefinition)row["open"]=true;
                }
                if(Has("GetUnderlyingType")&&Nullable.GetUnderlyingType(t) is Type value)
                    row["nullable"]=Descriptor(value);
                if(t.IsGenericParameter){
                    row["position"]=t.GenericParameterPosition;
                    if(Has("get_DeclaringMethod")&&t.DeclaringMethod is MethodBase method)
                        row["declaringMethod"]=new JArray(Descriptor(method.DeclaringType),method.MetadataToken);
                    if(Has("get_GenericParameterAttributes"))row["attributes"]=(int)t.GenericParameterAttributes;
                    if(Has("GetGenericParameterConstraints"))
                        row["constraints"]=new JArray(t.GetGenericParameterConstraints().Select(Descriptor));
                }
                if(Has("$uninitialized")&&!t.IsByRefLike&&!t.IsPointer&&!t.IsByRef&&!t.ContainsGenericParameters&&t!=typeof(void)){
                    // Only materialize retained player objects. Never wrap a
                    // native engine handle or create a raw pointer from a Type.
                    if(t.IsAbstract||typeof(Delegate).IsAssignableFrom(t))row["allocate"]=-1;
                    else if(t==typeof(string))row["allocate"]=1;
                    else if(t.IsArray&&t.GetArrayRank()==1)row["allocate"]=2;
                    else if(t.IsValueType){
                        row["allocate"]=3;
                        row["shape"]=ValueShape(t);
                    }else if((t==typeof(object)||Compiles(t))&&!typeof(UnityEngine.Object).IsAssignableFrom(t)){
                        row["allocate"]=4;
                        row["storage"]=TypeKey(t);
                    }
                }
                if(t.IsEnum&&Has("$enums"))row["enum"]=EnumInfo(t);
                if(Has("GetEnumUnderlyingType")&&t.IsEnum)row["number"]=Descriptor(Enum.GetUnderlyingType(t));
                if(interfaces){
                    var names=t.GetInterfaces().Select(Descriptor).ToList();
                    if(names.Count>0)row["interfaces"]=new JArray(names);
                }
                if(assign){
                    var targets=assignmentTargets.Where(target=>target!=t&&target.IsAssignableFrom(t)).Select(Descriptor)
                        .Where(n=>n!=key).Concat(data[key]?["assign"]?.Values<string>()??Enumerable.Empty<string>())
                        .Distinct().OrderBy(n=>n,StringComparer.Ordinal).ToArray();
                    if(targets.Length>0)row["assign"]=new JArray(targets);
                }
                if(Has("get_Module")||Has("MakeArrayType")||modifiers)row["assembly"]=ModuleName(t.Assembly);
                if(modifiers||Has("MakeArrayType")||Has("GetInterface")||t.IsGenericParameter||key.IndexOf('<')>=0||key.IndexOf('+')>=0)
                    row["name"]=t.Name;
                data[key]=row;
            }
            types["$reflection"]??=new JObject();
            types["$typeFacts"]=data;
        }
    }
}
