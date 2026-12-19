using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Scripting;

namespace PolySpecs.Editor
{
    // Sources of behaviour and data types that may never occur in the
    // startup scene. Read only project metadata, never load a prefab or
    // deserialize an AssetBundle to discover its scripts.
    internal static class BundleRoots
    {
        static readonly Regex Script=new Regex(
            @"^Script:\s*\{fileID:\s*(-?\d+),\s*guid:\s*([a-fA-F0-9]{32}),\s*type:\s*\d+\s*\}$",
            RegexOptions.CultureInvariant);

        static IEnumerable<string> Lines(string path)
        {
            var file=new FileInfo(path);
            if(!file.Exists||(file.Attributes&FileAttributes.ReparsePoint)!=0||file.Length>32*1024*1024)
                throw new InvalidDataException("Missing or invalid AssetBundle manifest "+file.Name+".");
            foreach(var line in File.ReadLines(path))yield return line.Trim();
        }

        internal static IEnumerable<string> Manifests(string path)
        {
            var full=Path.GetFullPath(path);
            var root=Path.GetDirectoryName(full);
            if(!full.EndsWith(".manifest",StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Choose the text .manifest file named after the bundle output folder.");
            var seen=new HashSet<string>(StringComparer.Ordinal);
            bool index=false;
            foreach(var line in Lines(full)){
                if(line=="AssetBundleManifest:"){index=true;continue;}
                if(!index||!line.StartsWith("Name: ",StringComparison.Ordinal))continue;
                var name=line.Substring(6).Trim().Replace('\\','/');
                if(name.Length==0||name.Length>4096||Path.IsPathRooted(name)||name.Contains(":")||
                   name.Split('/').Any(s=>s=="."||s==".."||s==""))
                    throw new InvalidDataException("Invalid AssetBundle name in "+Path.GetFileName(full)+".");
                var file=Path.Combine(root,name+".manifest");
                for(var dir=Path.GetDirectoryName(file);dir!=root;dir=Path.GetDirectoryName(dir)){
                    if(dir==null||!Directory.Exists(dir)||(File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)
                        throw new InvalidDataException("Invalid AssetBundle manifest directory.");
                }
                if(!seen.Add(file))throw new InvalidDataException("Duplicate AssetBundle name "+name+".");
                yield return file;
            }
            if(!index||seen.Count==0)
                throw new InvalidDataException("Use the top-level AssetBundle manifest and keep all per-bundle .manifest files beside it.");
        }

        internal static IEnumerable<Type> ManifestTypes(string path,IReadOnlyDictionary<string,Assembly> assemblies,Action<int> retainClass=null)
        {
            var visited=new HashSet<string>(StringComparer.Ordinal);
            foreach(var file in Manifests(path)){
                bool classes=false,scripts=false,reference=false;
                string module=null;
                foreach(var line in Lines(file)){
                    if(line=="ClassTypes:"||line=="ClassTypes: []"){classes=true;continue;}
                    if(line.StartsWith("Assets:",StringComparison.Ordinal))break;
                    if(line.StartsWith("SerializeReferenceClassIdentifiers:",StringComparison.Ordinal)){
                        reference=true;scripts=false;continue;
                    }
                    if(reference){
                        if(line.StartsWith("- AssemblyName: ",StringComparison.Ordinal))module=line.Substring(16).Trim();
                        else if(line.StartsWith("ClassName: ",StringComparison.Ordinal)&&module!=null){
                            if(assemblies.TryGetValue(module,out var asm)){
                                var type=asm.GetType(line.Substring(11).Trim().Replace('/','+'),false,false);
                                if(type!=null)yield return type;
                            }
                            module=null;
                        }
                        continue;
                    }
                    if(line.StartsWith("- Class: ",StringComparison.Ordinal)){
                        if(!classes||!int.TryParse(line.Substring(9),out var classId))
                            throw new InvalidDataException("Invalid class record in "+Path.GetFileName(file)+".");
                        retainClass?.Invoke(classId);
                        scripts=classId==114;
                        continue;
                    }
                    if(!scripts||!line.StartsWith("Script:",StringComparison.Ordinal))continue;
                    var match=Script.Match(line);
                    if(!match.Success||!long.TryParse(match.Groups[1].Value,out long id))
                        throw new InvalidDataException("Invalid script record in "+Path.GetFileName(file)+".");
                    var guid=match.Groups[2].Value;
                    if(!visited.Add(guid+":"+id))continue;
                    var source=AssetDatabase.GUIDToAssetPath(guid);
                    var script=string.IsNullOrEmpty(source)?null:AssetDatabase.LoadAllAssetsAtPath(source)
                        .OfType<MonoScript>().FirstOrDefault(s=>AssetDatabase.TryGetGUIDAndLocalFileIdentifier(s,out _,out long key)&&key==id);
                    var resolved=script?script.GetClass():null;
                    if(resolved==null)throw new InvalidDataException("Restore the project script for GUID "+guid+
                        " or rebuild "+Path.GetFileName(file)+" in this project.");
                    yield return resolved;
                }
                if(!classes)throw new InvalidDataException("Missing ClassTypes in "+Path.GetFileName(file)+".");
            }
        }

        // Type retention only. Arbitrary reflection over methods is
        // handled separately by the managed compiler.
        internal static IEnumerable<(string module,string name)> LinkTypes(string file)
        {
            var options=new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,
                MaxCharactersInDocument=8*1024*1024};
            XDocument document;
            using(var reader=XmlReader.Create(file,options))document=XDocument.Load(reader,LoadOptions.None);
            if(document.Root?.Name!="linker")yield break;
            foreach(var asm in document.Root.Elements("assembly")){
                var module=((string)asm.Attribute("fullname"))?.Split(',')[0].Trim();
                if(string.IsNullOrEmpty(module)||asm.Attribute("windowsruntime")?.Value=="true")continue;
                if(asm.Attribute("preserve")?.Value=="all"||
                    !asm.HasElements&&asm.Attribute("preserve")==null)yield return (module,"*");
                foreach(var type in asm.Elements("type")){
                    var name=((string)type.Attribute("fullname"))?.Replace('/','+');
                    if(!string.IsNullOrEmpty(name))yield return (module,name);
                }
            }
        }
    }

    internal sealed partial class ScriptCompiler
    {
        internal string BundleManifestPath;
        readonly HashSet<Type> bundleRoots=new HashSet<Type>();
        bool bundleRootsReady;
        readonly HashSet<int> bundleClasses=new HashSet<int>();
        internal bool BundleUsesClass(int id)=>bundleClasses.Contains(id);

        void DiscoverBundleTypes()
        {
            if(bundleRootsReady)return;
            bundleRootsReady=true;
            var assemblies=scripts.Select(Player).Distinct()
                .Where(a=>sourceNames.Contains(ModuleName(a))||precompiled.Contains(a))
                .GroupBy(ModuleName).ToDictionary(g=>g.Key,g=>g.First(),StringComparer.Ordinal);
            void Keep(Type type){
                type=PlayerType(type);
                if(scripts.Contains(type.Assembly)&&!type.IsAbstract&&!type.ContainsGenericParameters)
                    bundleRoots.Add(type);
            }
            foreach(var asm in assemblies.Values)foreach(var type in DispatchTypes(asm)){
                if(type.IsClass&&type.IsDefined(typeof(PreserveAttribute),false))Keep(type);
            }
            foreach(var file in AssetDatabase.FindAssets("link t:TextAsset",new[]{"Assets"})
                .Select(AssetDatabase.GUIDToAssetPath).Where(path=>Path.GetFileName(path)=="link.xml").OrderBy(s=>s,StringComparer.Ordinal)){
                try{
                    foreach(var (module,name) in BundleRoots.LinkTypes(file)){
                        if(!assemblies.TryGetValue(module,out var asm))continue;
                        if(name.EndsWith("*",StringComparison.Ordinal)){
                            var prefix=name.Substring(0,name.Length-1);
                            foreach(var t in DispatchTypes(asm))if(t.FullName?.StartsWith(prefix,StringComparison.Ordinal)==true)Keep(t);
                        }else{
                            var t=asm.GetType(name,false,false);
                            if(t!=null)Keep(t);
                        }
                    }
                }catch(Exception e)when(e is XmlException||e is IOException||e is UnauthorizedAccessException||e is ArgumentException){
                    report.Error("PS478",file,"Cannot read the project's linker type declarations. "+e.Message);
                }
            }
            if(string.IsNullOrWhiteSpace(BundleManifestPath))return;
            try{
                foreach(var type in BundleRoots.ManifestTypes(BundleManifestPath,assemblies,id=>bundleClasses.Add(id)))Keep(type);
            }catch(Exception e)when(e is IOException||e is InvalidDataException||e is UnauthorizedAccessException||
                                   e is ArgumentException||e is NotSupportedException){
                report.Error("PS478","AssetBundle manifest",e.Message);
            }
        }
    }
}
