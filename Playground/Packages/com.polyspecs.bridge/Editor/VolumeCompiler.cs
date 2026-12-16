using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        internal bool UsesVolumes {get;private set;}
        static bool VolumeRecord(Type type)=>type==typeof(Path)||type==typeof(EnumerationOptions)||
            type.Assembly==typeof(Path).Assembly&&(type.FullName=="System.IO.PathInternal"||type.DeclaringType==typeof(Path));

        static bool FileInfoBody(MethodBase m)=>m.DeclaringType==typeof(FileInfo)&&m.Name is
            "Open" or "OpenRead" or "OpenWrite" or "Create" or "OpenText" or "CreateText" or "AppendText";

        static bool VolumeHost(MethodBase m)=>m.DeclaringType==typeof(Path)&&
            m.Name is "GetRandomFileName" or "get_temp_path" or "InsecureGetFullPath" or "get_IsCaseSensitive";

        // Keep the profile's path parsing, span overloads, enumeration
        // options and FileInfo stream factories. Only the volume boundary
        // can reach Lens storage. No host filesystem paths are exposed.
        string VolumeCall(MethodBase m,Type t,string name,string self,string[] args)
        {
            if(t==typeof(Environment)&&name=="get_IsRunningOnWindows")return "0";
            if(t.FullName=="System.IO.MonoIO"&&t.Assembly==typeof(Path).Assembly){
                if(name is "get_DirectorySeparatorChar" or "get_VolumeSeparatorChar" or "get_AltDirectorySeparatorChar")return "47";
                if(name=="get_PathSeparator")return "58";
            }
            if(t==typeof(Path)){
                if(!VolumeHost(m))return null;
                if(name=="get_temp_path")return Quote("/cache");
                if(name=="get_IsCaseSensitive")return "1";
                if(name=="GetRandomFileName")UsesGuid=true;
            }else if(t==typeof(Environment)){
                if(name!="get_CurrentDirectory"&&name!="set_CurrentDirectory")return null;
                name=name.StartsWith("get_",StringComparison.Ordinal)?"GetCurrentDirectory":"SetCurrentDirectory";
                t=typeof(Directory);
            }else if(t==typeof(File)){
                if(!(name.StartsWith("Get",StringComparison.Ordinal)||name.StartsWith("Set",StringComparison.Ordinal)||
                    name is "Replace" or "Encrypt" or "Decrypt"))return null;
            }else if(t!=typeof(FileInfo)&&t!=typeof(DirectoryInfo)&&t!=typeof(FileSystemInfo)&&t!=typeof(Directory))return null;
            if(name is "Encrypt" or "Decrypt" or "GetObjectData"||m.GetParameters().Any(p=>
                p.ParameterType.Namespace=="System.Security.AccessControl"))
                throw new NotSupportedException("Game files do not expose OS encryption, access control or runtime serialization handles.");
            UsesVolumes=UsesInt64=true;
            if(name.Contains("Time"))UsesCivilTime=UsesScheduling=true;
            if(name.StartsWith("Enumerate",StringComparison.Ordinal))UsesCollections=true;
            Storage??=new JObject();
            if(FileInfoBody(m))
                return "R.run("+Id(m)+",["+self+(args.Length>0?",":"")+string.Join(",",args)+"])";
            return "R.volumes.call("+Quote(t.Name)+","+Quote(name)+","+self+",["+string.Join(",",args)+"])";
        }
    }
}
