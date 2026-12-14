// Export the public surface loaded by Unity, including partial classes.
// Run from Playground via the Unity Pipeline scripting context.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Globalization;
using UnityEngine;
using Newtonsoft.Json;

string TypeName(Type t)
{
    if(t.IsArray)return TypeName(t.GetElementType())+"["+new string(',',t.GetArrayRank()-1)+"]";
    if(t.IsByRef)return TypeName(t.GetElementType());
    if(t.IsGenericType)return t.Name.Split('`')[0]+"<"+string.Join(", ",t.GetGenericArguments().Select(TypeName))+">";
    return t.FullName switch {
        "System.Void"=>"void","System.Boolean"=>"bool","System.String"=>"string","System.Char"=>"char",
        "System.Single"=>"float","System.Double"=>"double","System.Int32"=>"int","System.UInt32"=>"uint",
        "System.Int64"=>"long","System.UInt64"=>"ulong","System.Object"=>"object","System.Byte"=>"byte",
        _=>t.Name
    };
}
string Literal(object value,Type t)
{
    if(value==null)return t.IsValueType?"default":"null";
    if(t.IsEnum)return t.Name+"."+value;
    if(value is bool b)return b?"true":"false";
    if(value is string str)return JsonConvert.SerializeObject(str);
    return Convert.ToString(value,CultureInfo.InvariantCulture)+(value is float?"f":"");
}
string Arguments(MethodBase m)=>"("+string.Join(", ",m.GetParameters().Select(p=>
    (p.IsOut?"out ":p.ParameterType.IsByRef?"ref ":p.GetCustomAttribute<ParamArrayAttribute>()!=null?"params ":"")+
    TypeName(p.ParameterType)+" "+p.Name+(p.HasDefaultValue?" = "+Literal(p.DefaultValue,p.ParameterType):"")))+")";
string Prefix(MethodBase m)=>m.IsStatic?"static ":m.IsVirtual&&m is MethodInfo i&&i.GetBaseDefinition()!=m?"override ":"";
const BindingFlags flags=BindingFlags.DeclaredOnly|BindingFlags.Public|BindingFlags.Instance|BindingFlags.Static;
var data=new List<object>();
int count=0;
string[] own={"PolySpecs","PolySpecs.Editor","PolySpecs.XR","PolySpecs.XR.Editor","PolySpecs.XR.Visuals","PolySpecs.Arcade","PolySpecs.Arcade.Editor"};
foreach(var assembly in own){
    var a=Assembly.Load(assembly);
    foreach(var t in a.GetExportedTypes().OrderBy(x=>x.FullName,StringComparer.Ordinal)){
        var members=new List<object>();
        foreach(var item in t.GetMembers(flags).OrderBy(x=>x.Name,StringComparer.Ordinal).ThenBy(m=>m.ToString(),StringComparer.Ordinal)){
            var name=item.Name;
            var tip=item.GetCustomAttribute<TooltipAttribute>()?.tooltip;
            string kind=null,signature=null;
            switch(item){
                case ConstructorInfo c when c.GetParameters().Length>0:
                    kind="Constructor";name=t.Name;signature=t.Name+Arguments(c);break;
                case MethodInfo m when !m.IsSpecialName:
                    kind="Method";signature=Prefix(m)+TypeName(m.ReturnType)+" "+name+Arguments(m);break;
                case EventInfo e:
                    kind="Event";signature=Prefix(e.AddMethod)+"event "+TypeName(e.EventHandlerType)+" "+name;break;
                case PropertyInfo p:
                    kind="Property";signature=Prefix(p.GetMethod??p.SetMethod)+TypeName(p.PropertyType)+" "+name+" { "+
                        (p.GetMethod?.IsPublic==true?"get; ":"")+(p.SetMethod?.IsPublic==true?"set; ":"")+"}";break;
                case FieldInfo f when !f.IsSpecialName:
                    kind=t.IsEnum?"Value":f.IsLiteral?"Constant":"Field";
                    signature=t.IsEnum?name+" = "+f.GetRawConstantValue():(f.IsLiteral?"const ":f.IsStatic?"static ":"")+
                        (f.IsInitOnly?"readonly ":"")+TypeName(f.FieldType)+" "+name+(f.IsLiteral?" = "+Literal(f.GetRawConstantValue(),f.FieldType):"");break;
                default:continue;
            }
            members.Add(new{name,kind,signature,tip});count++;
        }
        var family=t.IsEnum?"enum":t.IsValueType?"struct":t.IsInterface?"interface":t.IsAbstract&&t.IsSealed?"static class":"class";
        data.Add(new{assembly,ns=t.Namespace,name=t.Name,declaringType=t.DeclaringType?.Name,family,baseType=t.BaseType==null||t.IsValueType||t.BaseType==typeof(object)?null:TypeName(t.BaseType),
            interfaces=t.GetInterfaces().Except(t.BaseType?.GetInterfaces()??Array.Empty<Type>()).Select(TypeName).OrderBy(x=>x).ToArray(),members});
    }
}
var dir=Path.GetFullPath("../docs");
Directory.CreateDirectory(dir);
File.WriteAllText(Path.Combine(dir,"api.json"),JsonConvert.SerializeObject(new{unity=Application.unityVersion,types=data},Formatting.Indented,
    new JsonSerializerSettings{NullValueHandling=NullValueHandling.Ignore})+"\n");
return new{types=data.Count,members=count};
