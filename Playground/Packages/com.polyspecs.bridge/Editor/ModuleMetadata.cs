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
        void ModuleRequest(Type owner,string name)
        {
            if(owner!=typeof(Module)&&owner!=typeof(ModuleHandle))return;
            bool resolve=name.StartsWith("Resolve",StringComparison.Ordinal)||
                name.StartsWith("GetRuntime",StringComparison.Ordinal);
            if(!resolve&&name is not ("get_ModuleVersionId" or "get_MetadataToken" or "get_MDStreamVersion" or "get_ScopeName"))return;
            typeRequests.Add("get_Module");
            typeRequests.Add("$modules");
            UsesValueContracts=true;
            if(name=="get_ModuleVersionId")UsesGuid=true;
            if(!resolve)return;
            typeRequests.Add("$tokens");
            typeRequests.Add("GetGenericTypeDefinition");
            typeRequests.Add("get_BaseType");
            dynamicTypeLookup=true;
            if(name.Contains("Field")||name.Contains("Method")||name=="ResolveMember"){
                typeRequests.Add("$members");
                if(!name.Contains("Method"))reflectFields=true;
                if(!name.Contains("Field"))reflectConstructors=constructorLookup=true;
            }
        }

        // Resolve definitions in the module which owns the public player
        // image. The editor's shadow image has private names and may have
        // entirely different row numbers. No file paths or IL are exported.
        void ModuleFacts(IEnumerable<Type> retained)
        {
            var table=new JObject();
            foreach(var assembly in retained.Select(t=>Player(t.Assembly)).Concat(initializedModules.Select(Player))
                .Distinct().OrderBy(ModuleName,StringComparer.Ordinal)){
                var image=assembly.ManifestModule;
                var key=ModuleName(assembly);
                var scope=PublicName(image.ScopeName);
                var info=new JObject{
                    {"scope",scope},{"token",image.MetadataToken},
                    {"version",image.ModuleVersionId.ToString("D")}
                };
                try{info["stream"]=image.MDStreamVersion;}
                catch(NotSupportedException){}
                catch(NotImplementedException){}
                if(table[key]!=null&&!JToken.DeepEquals(table[key],info))
                    throw new NotSupportedException("Ambiguous player module identity: "+key);
                table[key]=info;
            }
            types["$modules"]=table;
        }

        // A FieldDef or MethodDef names the open declaring type, even if
        // the program got that token from a closed instantiation. Project
        // only definitions already retained for at least one construction.
        // Never introduce new executable roots just to resolve a handle.
        void LinkModuleDefinitions()
        {
            if(!typeRequests.Contains("$tokens"))return;
            var members=(JObject)types["$members"];
            var methods=(JObject)types["$reflection"];
            var instances=memberTypes.Where(t=>t.IsConstructedGenericType)
                .GroupBy(t=>t.GetGenericTypeDefinition()).OrderBy(g=>Descriptor(g.Key),StringComparer.Ordinal).ToArray();
            foreach(var family in instances){
                var open=family.Key;
                var key=Descriptor(open);
                var row=(JObject)(members[key]??=new JObject{
                    {"token",open.MetadataToken},{"type",TypeKey(open)},{"module",ModuleName(open.Assembly)}
                });
                if(open.DeclaringType!=null)row["owner"]=Descriptor(open.DeclaringType);
                var meta=(JObject)(methods[key]??=new JObject {
                    {"full",PublicName(open.FullName)},{"name",open.Name},{"ns",open.Namespace},
                    {"assembly",ModuleName(open.Assembly)},{"methods",new JArray()}});
                if(open.IsVisible)meta["visible"]=true;
                foreach(var kind in new[]{"fields","ctors","methods"}){
                    var table=kind=="methods"?methods:members;
                    var output=kind=="methods"?meta:row;
                    var tokens=new HashSet<int>();
                    foreach(var t in family)
                        if(table[Descriptor(t)]?[kind] is JArray list)
                            foreach(var x in list)
                                if(x["token"]!=null&&(x["owner"]==null||(string)x["owner"]==Descriptor(t)))
                                    tokens.Add((int)x["token"]);
                    if(tokens.Count==0)continue;
                    var dest=(JArray)(output[kind]??=new JArray());
                    foreach(var x in dest)tokens.Remove((int)x["token"]);
                    if(tokens.Count==0)continue;
                    var flags=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.DeclaredOnly|BindingFlags.Instance|BindingFlags.Static;
                    if(kind=="fields"){
                        foreach(var f in open.GetFields(flags).Where(f=>tokens.Contains(f.MetadataToken))){
                            var fact=new JObject{
                                {"name",f.Name},{"token",f.MetadataToken},{"owner",key},{"open",true},
                                {"fieldType",Descriptor(f.FieldType)},{"attributes",(int)f.Attributes},
                                {"flags",(f.IsPublic?16:32)|(f.IsStatic?8:4)},
                                {"security",(f.IsSecurityCritical?1:0)|(f.IsSecuritySafeCritical?2:0)|(f.IsSecurityTransparent?4:0)}
                            };
                            memberRoots.Add(f.FieldType);
                            if(f.IsLiteral)fact["constant"]=ConstantMetadata(f.GetRawConstantValue());
                            AttributeFacts(f,fact);
                            dest.Add(fact);
                        }
                    }else if(kind=="ctors"){
                        foreach(var ctor in open.GetConstructors(flags).Where(c=>tokens.Contains(c.MetadataToken))){
                            var parameters=ctor.GetParameters();
                            var fact=new JObject{{"token",ctor.MetadataToken},{"public",ctor.IsPublic},
                                {"args",new JArray(parameters.Select(p=>Descriptor(p.ParameterType)))}};
                            foreach(var p in parameters)memberRoots.Add(p.ParameterType);
                            SignatureFacts(ctor,fact);
                            dest.Add(fact);
                        }
                    }else{
                        foreach(var method in open.GetMethods(flags).Where(m=>tokens.Contains(m.MetadataToken)))
                            dest.Add(MethodDescriptor(method,false));
                    }
                }
            }
        }
    }
}
