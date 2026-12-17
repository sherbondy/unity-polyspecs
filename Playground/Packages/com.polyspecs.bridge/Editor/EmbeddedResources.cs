using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Resources;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesManagedResources {get;private set;}
        bool readResources;

        string ManagedResourceCall(MethodBase method,Type type,string name,string self,string args)
        {
            bool app=type==typeof(AppContext);
            if(app){
                if(name!="SetSwitch"&&name!="TryGetSwitch"&&name!="GetData"&&
                    name!="get_BaseDirectory"&&name!="get_TargetFrameworkName")return null;
            }
            else if(type==typeof(ResourceManager)){
                if(name==".ctor"&&method.GetParameters().Length!=1&&method.GetParameters().Length!=2||
                    name!=".ctor"&&name!="GetString"&&name!="GetObject"&&name!="get_BaseName"&&
                    name!="get_IgnoreCase"&&name!="set_IgnoreCase"&&name!="ReleaseAllResources"&&
                    name!="GetResourceSet")return null;
            }
            else if(type==typeof(ResourceSet)){
                if(name!="GetString"&&name!="GetObject"&&name!="Close"&&name!="Dispose")return null;
            }else return null;
            UsesManagedResources=true;
            if(!app){readResources=true;UsesValueContracts=true;}
            return "R.managedResources("+Quote(app?"AppContext":type.Name)+","+Quote(name)+","+
                (method.IsStatic||method.IsConstructor?"null":self)+","+args+")";
        }

        // ResourceReader.GetResourceData returns raw payloads. Never read
        // IDictionaryEnumerator.Value, which may deserialize user objects.
        JToken ResourceValue(ResourceReader reader,string key)
        {
            reader.GetResourceData(key,out string kind,out byte[] bytes);
            if(!kind.StartsWith("ResourceTypeCode.",StringComparison.Ordinal))return new JArray("Unsupported",kind);
            using var r=new BinaryReader(new MemoryStream(bytes,false));
            var type=kind.Substring("ResourceTypeCode.".Length);
            switch(type){
                case "Null":return JValue.CreateNull();
                case "String":return new JValue(r.ReadString());
                case "Boolean":return new JArray(type,r.ReadBoolean());
                case "Char":case "UInt16":return new JArray(type,r.ReadUInt16());
                case "Byte":return new JArray(type,r.ReadByte());
                case "SByte":return new JArray(type,r.ReadSByte());
                case "Int16":return new JArray(type,r.ReadInt16());
                case "Int32":return new JArray(type,r.ReadInt32());
                case "UInt32":return new JArray(type,r.ReadUInt32());
                case "Int64":case "UInt64":
                    UsesInt64=true;
                    return new JArray(type,r.ReadUInt32(),r.ReadInt32());
                case "Single":return new JArray(type,r.ReadSingle().ToString("R",CultureInfo.InvariantCulture));
                case "Double":return new JArray(type,r.ReadDouble().ToString("R",CultureInfo.InvariantCulture));
                case "ByteArray":
                    int n=r.ReadInt32();
                    if(n!=bytes.Length-4)throw new InvalidDataException("Invalid resource byte count");
                    return new JArray(type,Convert.ToBase64String(bytes,4,n));
                default:return new JArray("Unsupported",kind);
            }
        }

        internal JObject EmbeddedResources()
        {
            var data=new JObject();
            if(!readResources)return data;
            var catalog=new JObject();
            var owners=new JObject();
            var assemblies=new HashSet<Assembly>(methods.Select(m=>Player(m.DeclaringType.Assembly)).Where(scripts.Contains));
            foreach(var t in typeLiterals.Select(PlayerType).Where(t=>scripts.Contains(t.Assembly))){
                owners[RuntimeKey(t)]=new JArray(ModuleName(t.Assembly),PublicName(t.FullName));
                assemblies.Add(t.Assembly);
            }
            foreach(var asm in assemblies.OrderBy(x=>PublicName(x.FullName),StringComparer.Ordinal)){
                string owner=ModuleName(asm);
                foreach(string file in asm.GetManifestResourceNames().Where(x=>x.EndsWith(".resources",StringComparison.Ordinal)).OrderBy(x=>x,StringComparer.Ordinal)){
                    using var stream=asm.GetManifestResourceStream(file);
                    if(stream==null||stream.Length>16*1024*1024)
                        throw new InvalidDataException("Missing or oversized resource "+owner+"/"+file);
                    using var reader=new ResourceReader(stream);
                    var values=new JObject();
                    var rows=reader.GetEnumerator();
                    while(rows.MoveNext()){
                        var key=(string)rows.Key;
                        values[key]=ResourceValue(reader,key);
                    }
                    catalog[owner+"/"+file.Substring(0,file.Length-".resources".Length)]=values;
                }
            }
            data["owners"]=owners;
            data["catalog"]=catalog;
            return data;
        }
    }
}
