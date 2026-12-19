using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEngine;
using UnityEngine.Scripting.APIUpdating;

namespace PolySpecs.Editor
{
    /// <summary>Resolve legacy scene-local MonoScript records against declared type moves.
    /// Only explicit copies are written. Source assets, build lists and prefabs stay intact.</summary>
    public static class SceneScriptMigration
    {
        internal readonly struct Binding
        {
            internal readonly string Assembly,Space,Name,Guid,Current;
            internal readonly long File;
            internal readonly bool RequireWitness;
            internal Binding(string assembly,string space,string name,string guid,long file,string current,bool requireWitness=false)
            {
                Assembly=assembly;Space=space;Name=name;Guid=guid;File=file;Current=current;RequireWitness=requireWitness;
            }
        }

        static readonly Regex Header=new Regex(@"^--- !u!(\d+) &(-?[0-9]+)$");
        static readonly Regex Script=new Regex(@"^  m_Script: \{fileID: (-?[0-9]+)\}$");
        static readonly Regex Identifier=new Regex(@"^[A-Za-z_][A-Za-z_0-9]*$");
        static readonly Regex AssemblyName=new Regex(@"^[A-Za-z0-9_.\-]+$");
        static readonly Regex GuidText=new Regex(@"^[0-9a-f]{32}$");
        static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);

        // Read the public constructor arguments. The internal attribute data
        // layout differs across Unity versions. Never infer a move by short name.
        static IEnumerable<Binding> Installed()
        {
            var scripts=MonoImporter.GetAllRuntimeMonoScripts().Where(s=>s&&s.GetClass()!=null)
                .GroupBy(s=>s.GetClass()).ToDictionary(g=>g.Key,g=>g.Distinct().ToArray());
            foreach(var type in TypeCache.GetTypesWithAttribute<MovedFromAttribute>())
            {
                if(type.IsAbstract||type.ContainsGenericParameters||type.IsNested||
                    !typeof(MonoBehaviour).IsAssignableFrom(type)||
                    !scripts.TryGetValue(type,out var sources)||sources.Length!=1)continue;
                if(!AssetDatabase.TryGetGUIDAndLocalFileIdentifier(sources[0],out var guid,out long file)||
                    file==0||!GuidText.IsMatch(guid))continue;
                foreach(var attribute in type.GetCustomAttributesData())
                {
                    if(attribute.AttributeType!=typeof(MovedFromAttribute))continue;
                    var args=attribute.ConstructorArguments;
                    string oldNamespace,oldAssembly,oldClass;
                    if(args.Count==1&&args[0].ArgumentType==typeof(string)){
                        oldNamespace=(string)args[0].Value;
                        oldAssembly=null;oldClass=type.Name;
                    }else if(args.Count==4&&args[0].ArgumentType==typeof(bool)){
                        oldNamespace=(string)args[1].Value??type.Namespace;
                        oldAssembly=(string)args[2].Value;
                        oldClass=(string)args[3].Value??type.Name;
                    }else continue;
                    // The namespace-only overload does not attest to a source
                    // assembly. Require the old assembly to be the namespace
                    // root assembly and a second, valid binding to the exact
                    // destination script in this scene, or an unchanged assembly.
                    var dest=type.Assembly.GetName().Name;
                    var names=oldAssembly==null?new[]{dest,oldNamespace}.Distinct():new[]{oldAssembly};
                    foreach(var from in names)
                    {
                        if(string.IsNullOrEmpty(from))continue;
                        var full=string.IsNullOrEmpty(oldNamespace)?oldClass:oldNamespace+"."+oldClass;
                        if(from==dest&&full==type.FullName)continue;
                        if(scripts.Keys.Any(t=>t.FullName==full&&t.Assembly.GetName().Name==from))continue;
                        yield return new Binding(from,oldNamespace??"",oldClass,guid,file,type.FullName,oldAssembly==null&&from!=dest);
                    }
                }
            }
        }

        // Match whole Unity records, keeping line endings, object IDs, field
        // payloads, other scripts and the original text encoding byte-for-byte.
        internal static string Rewrite(string source,Func<IEnumerable<Binding>> installed,List<string> changes)
        {
            if(!source.StartsWith("%YAML 1.1\n",StringComparison.Ordinal)&&
                !source.StartsWith("%YAML 1.1\r\n",StringComparison.Ordinal))return source;
            var records=new Dictionary<string,Dictionary<string,string>>();
            var uses=new List<(int start,int length,string id,string owner)>();
            var seen=new HashSet<string>();
            var direct=new HashSet<string>();
            int start=0,line=0;
            string kind=null,id=null;
            Dictionary<string,string> fields=null;
            while(start<source.Length)
            {
                int end=source.IndexOf('\n',start);
                if(end<0)end=source.Length;
                int size=end-start;
                if(size>0&&source[end-1]=='\r')size--;
                int at=start;start=end+1;
                if(size<1)continue;
                bool header=source[at]=='-';
                if(!header&&kind==null)continue;
                // Long serialized blobs need no allocation.
                if(size>4096){
                    if(header||kind=="115"||line==0)throw new InvalidDataException("Malformed script record.");
                    continue;
                }
                var text=source.Substring(at,size);
                if(header&&text.StartsWith("--- ",StringComparison.Ordinal))
                {
                    kind=null;fields=null;line=0;
                    var headerMatch=Header.Match(text);
                    if(!headerMatch.Success)continue; // e.g. stripped prefab objects
                    id=headerMatch.Groups[2].Value;
                    if(id=="0"||!seen.Add(id))throw new InvalidDataException("Invalid scene object ID.");
                    kind=headerMatch.Groups[1].Value;
                    if(kind!="114"&&kind!="115")kind=null;
                    continue;
                }
                if(kind==null)continue;
                if(line++==0)
                {
                    if(text!=(kind=="115"?"MonoScript:":"MonoBehaviour:")){kind=null;continue;}
                    fields=new Dictionary<string,string>();
                    if(kind=="115")records.Add(id,fields);
                    continue;
                }
                if(kind=="114")
                {
                    if(!text.StartsWith("  m_Script:",StringComparison.Ordinal))continue;
                    if(fields.Count>0)throw new InvalidDataException("Duplicate component script reference.");
                    fields.Add("script",text);
                    var script=Script.Match(text);
                    if(script.Success)uses.Add((at,size,script.Groups[1].Value,id));
                    else direct.Add(text);
                    continue;
                }
                foreach(var key in new[]{"m_ClassName","m_Namespace","m_AssemblyName"})
                {
                    if(!text.StartsWith("  "+key+":",StringComparison.Ordinal))continue;
                    if(fields.ContainsKey(key))throw new InvalidDataException("Duplicate script identity.");
                    fields.Add(key,text.Substring(3+key.Length).Trim());
                }
            }
            if(!uses.Any(u=>records.ContainsKey(u.id)))return source;
            var targets=installed().ToLookup(x=>(x.Assembly,x.Space,x.Name));
            var output=new StringBuilder(source.Length);
            int last=0;
            foreach(var use in uses)
            {
                if(!records.TryGetValue(use.id,out var row)||
                    !row.TryGetValue("m_ClassName",out var name)||!Identifier.IsMatch(name)||
                    !row.TryGetValue("m_Namespace",out var space)||
                    space!=""&&!space.Split('.').All(s=>Identifier.IsMatch(s))||
                    !row.TryGetValue("m_AssemblyName",out var assembly))continue;
                if(assembly.EndsWith(".dll",StringComparison.OrdinalIgnoreCase))assembly=assembly.Substring(0,assembly.Length-4);
                if(!AssemblyName.IsMatch(assembly))continue;
                var options=targets[(assembly,space,name)].Distinct().ToArray();
                if(options.Length!=1)continue;
                var b=options[0];
                if(b.File==0||!GuidText.IsMatch(b.Guid)||b.Guid.All(ch=>ch=='0'))continue;
                var reference="  m_Script: {fileID: "+b.File+", guid: "+b.Guid+", type: 3}";
                if(b.RequireWitness&&!direct.Contains(reference))continue;
                output.Append(source,last,use.start-last);
                output.Append(reference);
                last=use.start+use.length;
                changes.Add("Component "+use.owner+" | "+assembly+" | "+space+"."+name+" → "+b.Current);
            }
            return output.Append(source,last,source.Length-last).ToString();
        }

        static void CheckAsset(string path)
        {
            if(string.IsNullOrEmpty(path)||!path.StartsWith("Assets/",StringComparison.Ordinal)||
                !path.EndsWith(".unity",StringComparison.Ordinal)||path.Contains("\\")||
                path.Split('/').Any(part=>part.Length==0||part=="."||part==".."||part.Contains(":")))
                throw new ArgumentException("Choose a .unity scene under Assets.");
            var file=new FileInfo(path);
            for(var dir=file.Directory;dir!=null;dir=dir.Parent)
            {
                if(!dir.Exists||(dir.Attributes&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("Use an existing project folder without links.");
                if(dir.FullName==new DirectoryInfo("Assets").FullName)break;
            }
            if(file.Exists&&(file.Attributes&FileAttributes.ReparsePoint)!=0)
                throw new IOException("Linked scenes are not supported.");
        }

        static byte[] Prepare(string path,List<string> changes)
        {
            CheckAsset(path);
            if(!AssetDatabase.LoadAssetAtPath<SceneAsset>(path))throw new ArgumentException("Select a saved scene.");
            var open=UnityEngine.SceneManagement.SceneManager.GetSceneByPath(path);
            if(open.IsValid()&&open.isDirty)
                throw new InvalidOperationException("Save the scene before checking its references.");
            var bytes=File.ReadAllBytes(path);
            bool bom=bytes.Length>=3&&bytes[0]==239&&bytes[1]==187&&bytes[2]==191;
            var skip=bom?3:0;
            if(bytes.Length==skip||bytes[skip]!='%')throw new InvalidDataException("Use a text-serialized scene.");
            var input=Utf8.GetString(bytes,skip,bytes.Length-skip);
            var result=Rewrite(input,Installed,changes);
            return Utf8.GetBytes(bom?"\uFEFF"+result:result);
        }

        /// <summary>List component file IDs and verified type moves in a saved text scene. Does not import or write assets.</summary>
        public static string[] Inspect(string scenePath)
        {
            var changes=new List<string>();
            Prepare(scenePath,changes);
            return changes.ToArray();
        }

        /// <summary>Create a separate text scene with resolved MonoScript links.
        /// The destination must be a new path in an existing Assets directory.</summary>
        public static string[] WriteCopy(string scenePath,string destination)
        {
            CheckAsset(destination);
            if(File.Exists(destination)||File.Exists(destination+".meta")||Directory.Exists(destination))
                throw new IOException("Choose a new scene name.");
            var changes=new List<string>();
            var bytes=Prepare(scenePath,changes);
            if(changes.Count==0)throw new InvalidOperationException("No unambiguous script moves found.");
            using(var file=new FileStream(destination,FileMode.CreateNew,FileAccess.Write,FileShare.None))
                file.Write(bytes,0,bytes.Length);
            AssetDatabase.ImportAsset(destination,ImportAssetOptions.ForceSynchronousImport);
            if(!AssetDatabase.LoadAssetAtPath<SceneAsset>(destination))throw new IOException("Review import errors for "+destination);
            return changes.ToArray();
        }

        const string Menu="Assets/PolySpecs/Resolve Moved Scripts in a Copy";
        [MenuItem(Menu,true)]
        static bool CanCopy()=>Selection.activeObject is SceneAsset&&!EditorApplication.isPlayingOrWillChangePlaymode;

        [MenuItem(Menu)]
        static void Copy()
        {
            var path=AssetDatabase.GetAssetPath(Selection.activeObject);
            var rows=Inspect(path);
            if(rows.Length==0){EditorUtility.DisplayDialog("Scene script references","No verified moves found.","Close");return;}
            var summary=string.Join("\n",rows.Take(8))+(rows.Length>8?"\n…":"");
            if(!EditorUtility.DisplayDialog("Resolve "+rows.Length+" script references in a new scene?",
                summary+"\n\nReview the copy in Unity before adding it to a build. Links to the original scene keep their original target.",
                "Choose destination","Cancel"))return;
            var dest=EditorUtility.SaveFilePanelInProject("New scene",Path.GetFileNameWithoutExtension(path)+" Migrated","unity",
                "Save a separate copy in Assets.");
            if(string.IsNullOrEmpty(dest))return;
            WriteCopy(path,dest);
            Selection.activeObject=AssetDatabase.LoadAssetAtPath<SceneAsset>(dest);
        }
    }
}
