using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.Build.Player;

namespace PolySpecs.Editor
{
    // Game objects in a saved scene belong to the Editor domain. Their
    // standalone methods must come from a player compilation. Never edit a
    // source file or define UNITY_EDITOR in a translated player method.
    internal sealed partial class ScriptCompiler
    {
        readonly Dictionary<Assembly,Assembly> playerCopies = new Dictionary<Assembly,Assembly>();
        readonly Dictionary<MethodBase,MethodBase> playerMethods = new Dictionary<MethodBase,MethodBase>();
        readonly HashSet<string> sourceNames = new HashSet<string>(StringComparer.Ordinal);
        static readonly Dictionary<string,Assembly> images = new Dictionary<string,Assembly>(StringComparer.Ordinal);
        static readonly HashSet<Assembly> loadedImages = new HashSet<Assembly>();
        static string imageKey;

        // Unity unloads this static cache on script reload. Switching build
        // targets, changing defines or replacing script assemblies invalidates
        // the key. Unity owns the incremental compiler cache under Library.
        internal void PreparePlayerCode()
        {
            var sources = scripts.Where(a=>sourceNames.Contains(a.GetName().Name)).OrderBy(a=>a.FullName,StringComparer.Ordinal).ToArray();
            if (sources.Length==0) return;
            var target = EditorUserBuildSettings.activeBuildTarget;
            var group = BuildPipeline.GetBuildTargetGroup(target);
            var named = UnityEditor.Build.NamedBuildTarget.FromBuildTargetGroup(group);
            var key = target + ":" + PlayerSettings.GetScriptingDefineSymbols(named) + ":" +
                string.Join(";",sources.Select(a=>a.ManifestModule.ModuleVersionId.ToString("N")));
            if (key!=imageKey)
            {
                var dir = Path.GetFullPath("Library/PolySpecs/Player-"+Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(dir);
                try
                {
                    var result = PlayerBuildInterface.CompilePlayerScripts(new ScriptCompilationSettings {
                        target=target, group=group, options=ScriptCompilationOptions.None
                    },dir);
                    if (result.assemblies==null || result.assemblies.Count==0)
                        throw new InvalidOperationException("Unity did not produce player assemblies. Inspect compiler errors for the active build target.");
                    images.Clear();
                    foreach (var source in sources)
                    {
                        var name=source.GetName().Name;
                        var file=Path.Combine(dir,name+".dll");
                        if(!File.Exists(file))continue;
                        // Use the compiled bytes for reflection and IL decoding.
                        // Do not install the DLL, load symbols, invoke methods
                        // from it or copy a managed assembly to the Lens.
                        var copy=Assembly.Load(File.ReadAllBytes(file));
                        loadedImages.Add(copy);
                        images.Add(name,copy);
                    }
                    imageKey=key;
                }
                finally
                {
                    if(Directory.Exists(dir))Directory.Delete(dir,true);
                }
            }
            foreach (var source in sources)
                if (images.TryGetValue(source.GetName().Name,out var player))
                {
                    playerCopies[source]=player;
                    scripts.Add(player);
                }
            report.playerTarget=target.ToString();
        }

        static bool PlayerSource(Assembly asm) => !loadedImages.Contains(asm);
        Assembly Player(Assembly source) => playerCopies.TryGetValue(source,out var image)?image:source;
        // The Editor's asset database only recognizes types from the loaded
        // project domain. Convert back at that boundary, never for codegen.
        internal Type EditorType(Type type)
        {
            if(type==null||!loadedImages.Contains(type.Assembly))return type;
            var source=playerCopies.FirstOrDefault(p=>p.Value==type.Assembly).Key;
            if(source==null)return type;
            if(type.IsArray)return type.GetArrayRank()==1?EditorType(type.GetElementType()).MakeArrayType():
                EditorType(type.GetElementType()).MakeArrayType(type.GetArrayRank());
            if(type.IsGenericType && !type.IsGenericTypeDefinition)
                return EditorType(type.GetGenericTypeDefinition()).MakeGenericType(type.GetGenericArguments().Select(EditorType).ToArray());
            return source.GetType(type.FullName,false)??type;
        }
        Type PlayerType(Type type)
        {
            if (type==null || !playerCopies.TryGetValue(type.Assembly,out var copy))return type;
            if(type.IsByRef)return PlayerType(type.GetElementType()).MakeByRefType();
            if(type.IsArray)return type.GetArrayRank()==1?PlayerType(type.GetElementType()).MakeArrayType():
                PlayerType(type.GetElementType()).MakeArrayType(type.GetArrayRank());
            if(type.IsGenericParameter)return type;
            if (type.IsGenericType && !type.IsGenericTypeDefinition)
                return PlayerType(type.GetGenericTypeDefinition()).MakeGenericType(type.GetGenericArguments());
            return copy.GetType(type.FullName,false) ??
                throw new NotSupportedException("Type is absent from the Unity player build: "+type.FullName);
        }

        MethodBase PlayerMethod(MethodBase method)
        {
            if (method.DeclaringType==null || !playerCopies.ContainsKey(method.DeclaringType.Assembly))return method;
            if (playerMethods.TryGetValue(method,out var retained))return retained;
            var type=PlayerType(method.DeclaringType);
            const BindingFlags flags=BindingFlags.DeclaredOnly|BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Instance|BindingFlags.Static;
            var original=method is MethodInfo generic && generic.IsGenericMethod ? generic.GetGenericMethodDefinition():method;
            var parameters=original.GetParameters().Select(p=>SignatureType(p.ParameterType)).ToArray();
            var arity=original.IsGenericMethod?original.GetGenericArguments().Length:0;
            IEnumerable<MethodBase> candidates=method.IsConstructor?type.GetConstructors(flags).Cast<MethodBase>():type.GetMethods(flags);
            var result=candidates.FirstOrDefault(item=>item.Name==method.Name&&item.IsStatic==method.IsStatic&&
                (item.IsGenericMethod?item.GetGenericArguments().Length:0)==arity&&
                item.GetParameters().Select(p=>SignatureType(p.ParameterType)).SequenceEqual(parameters));
            if(result==null)throw new NotSupportedException("Method is absent from the Unity player build: "+type.FullName+"."+method.Name);
            if(arity>0)result=((MethodInfo)result).MakeGenericMethod(method.GetGenericArguments());
            playerMethods.Add(method,result);
            return result;
        }
    }
}
