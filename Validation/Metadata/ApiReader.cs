// Compiled with the Unity installation's compiler and Unity.Cecil. Reads
// references and public declarations, never loads or writes a player DLL.
// Output stays in the private lab. Publish only the aggregate counters.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Mono.Cecil;

static class ApiReader
{
    static bool Public(TypeDefinition t)
    {
        return (t.IsNested ? t.IsNestedPublic && Public(t.DeclaringType) : t.IsPublic) && Current(t);
    }
    static bool Current(ICustomAttributeProvider m)
    {
        if(!m.HasCustomAttributes)return true;
        foreach(var a in m.CustomAttributes){
            if(a.AttributeType.FullName!="System.ObsoleteAttribute")continue;
            if(a.ConstructorArguments.Count<2||!(bool)a.ConstructorArguments[1].Value)continue;
            // Older C# compilers do not understand ref-like values. The
            // compatibility marker on ref structs does not remove their
            // public surface from a compiler which supports them.
            if(m is TypeDefinition && m.CustomAttributes.Any(marker=>
                marker.AttributeType.FullName=="System.Runtime.CompilerServices.IsByRefLikeAttribute") &&
                a.ConstructorArguments[0].Value as string=="Types with embedded references are not supported in this version of your compiler.")
                continue;
            return false;
        }
        return true;
    }
    static string Name(TypeReference t)
    {
        var param=t as GenericParameter;
        if(param!=null)return (param.Type==GenericParameterType.Method?"!!":"!")+param.Position;
        var args=t as GenericInstanceType;
        if(args!=null)return Name(args.ElementType)+"<"+string.Join(",",args.GenericArguments.Select(Name))+">";
        var array=t as ArrayType;
        if(array!=null)return Name(array.ElementType)+"["+new string(',',array.Rank-1)+"]";
        var spec=t as TypeSpecification;
        if(spec!=null)return Name(spec.ElementType)+(spec.IsByReference?"&":spec.IsPointer?"*":"");
        return t.FullName.Replace('/','+');
    }
    static string Key(MethodReference m)
    {
        m=m.GetElementMethod();
        var args=m.HasGenericParameters?"#"+m.GenericParameters.Count:"";
        return m.Name+args+"("+string.Join(",",m.Parameters.Select(p=>Name(p.ParameterType)))+")"+
            (m.Name==".ctor"?"":"->"+Name(m.ReturnType));
    }
    static void Dependencies(TypeDefinition t,HashSet<string> refs)
    {
        foreach(var method in t.Methods){
            if(!method.HasBody)continue;
            foreach(var ins in method.Body.Instructions){
                var member=ins.Operand as MemberReference;
                if(member==null||member.DeclaringType==null||member.DeclaringType.IsArray)continue;
                var m=member as MethodReference;
                if(m==null&&!(member is FieldReference))continue;
                string owner=Name(member.DeclaringType.GetElementType());
                var signature=m==null?"@"+member.Name:Key(m);
                refs.Add(owner+"::"+signature);
            }
        }
    }
    static void Row(StreamWriter stream,params string[] cols)
    {
        if(cols.Any(c=>c.IndexOfAny(new[]{'\t','\n','\r'})!=-1))throw new InvalidDataException("Invalid metadata name.");
        stream.WriteLine(string.Join("\t",cols));
    }
    static void Main()
    {
        using(var output=File.CreateText("inventory.tsv"))
        foreach(var path in File.ReadLines("inputs.txt")){
            using(var module=ModuleDefinition.ReadModule(path)){
                var assembly=module.Assembly.Name.Name;
                Row(output,"A",assembly,module.Mvid.ToString("N"));
                // References are grouped by namespace, including privately
                // declared implementation classes, lambdas and async state.
                var refs=new Dictionary<string,HashSet<string>>();
                foreach(var t in module.GetTypes()){
                    var root=t;
                    while(root.IsNested)root=root.DeclaringType;
                    string ns=root.Namespace??"";
                    if(ns!=""&&ns!="System"&&!ns.StartsWith("System.",StringComparison.Ordinal)&&
                        !assembly.StartsWith("UnityEngine.",StringComparison.Ordinal)){
                        HashSet<string> set;
                        if(!refs.TryGetValue(ns,out set))refs.Add(ns,set=new HashSet<string>(StringComparer.Ordinal));
                        Dependencies(t,set);
                    }
                    if(!Public(t))continue;
                    string type=Name(t);
                    foreach(var m in t.Methods)
                        if(m.IsPublic && Current(m))Row(output,"M",assembly,ns,type,Key(m));
                    foreach(var f in t.Fields)
                        if(f.IsPublic&&!f.IsSpecialName&&!f.IsLiteral&&Current(f))Row(output,"F",assembly,ns,type,"@"+f.Name);
                }
                foreach(var p in refs)
                    foreach(var item in p.Value.OrderBy(s=>s,StringComparer.Ordinal))Row(output,"R",assembly,p.Key,item);
            }
        }
    }
}
