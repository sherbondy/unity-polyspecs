using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Editor
{
    /// <summary>
    /// Desktop player state for several exports of the same game. Keep it
    /// inside one synchronous Editor operation and dispose it before changing
    /// source assets, build profiles, or code.
    /// </summary>
    public sealed class PreparedPlayer : IDisposable
    {
        readonly BuildTarget target;
        readonly ScriptTarget scripts;
        readonly bool profileFrames;
        readonly string manifest;
        readonly string manifestHash;
        readonly string[] defines;
        readonly string[] selectedDefines;
        static string[] ActiveDefines()=>EditorUserBuildSettings.activeScriptCompilationDefines.OrderBy(x=>x,StringComparer.Ordinal).ToArray();
        static string Fingerprint(string path)
        {
            if(path.Length==0)return "";
            using var sha=SHA256.Create();
            using var stream=File.OpenRead(path);
            return Convert.ToBase64String(sha.ComputeHash(stream));
        }
        readonly BuildReport report;
        readonly Dictionary<string,Hash128> sources;
        readonly HashSet<string> scenes;
        PlayerAssetState state;

        internal PreparedPlayer(string[] paths,BuildOptions options,BuildReport report)
        {
            target=EditorUserBuildSettings.activeBuildTarget;
            scripts=options.scriptTarget;
            profileFrames=options.profileFrames;
            manifest=options.assetBundleManifestPath??"";
            manifestHash=Fingerprint(manifest);
            defines=ActiveDefines();
            selectedDefines=ScriptCompiler.SelectedDefines(scripts,options.extraScriptingDefines);
            this.report=report;
            scenes=new HashSet<string>(paths,StringComparer.Ordinal);
            sources=paths.ToDictionary(p=>p,p=>AssetDatabase.GetAssetDependencyHash(p),StringComparer.Ordinal);
            state=options.preparedAssets;
        }

        internal bool Attach(BuildOptions options,BuildReport output)
        {
            output.scene=SceneManager.GetActiveScene().name;
            output.mode=options.mode.ToString();
            output.packageId=options.packageId;
            output.unity=Application.unityVersion;
            output.playerTarget=target.ToString();
            output.budgetBytes=options.Budget;
            bool Reject(string reason){
                output.Error("PS480","Prepared player",reason);
                return false;
            }
            if(state==null)return Reject("This player snapshot is closed. Prepare a new player.");
            if(options.mode!=BuildMode.Standalone||Application.isPlaying||EditorApplication.isCompiling||
                EditorApplication.isPlayingOrWillChangePlaymode||BuildPipeline.isBuildingPlayer)
                return Reject("Use prepared assets for a standalone export in Edit Mode.");
            if(target!=EditorUserBuildSettings.activeBuildTarget||scripts!=options.scriptTarget||
                manifest!=(options.assetBundleManifestPath??""))
                return Reject("The desktop target, script target or build manifest changed. Prepare a new player.");
            if(profileFrames!=options.profileFrames||!defines.SequenceEqual(ActiveDefines())||
                ScriptCompiler.DefineError(options.extraScriptingDefines)!=null||
                !selectedDefines.SequenceEqual(ScriptCompiler.SelectedDefines(scripts,options.extraScriptingDefines)))
                return Reject("Scripting symbols changed. Prepare the player again.");
            try{
                if(manifestHash!=Fingerprint(manifest))return Reject("The bundle manifest contents changed. Prepare the player again.");
            }catch(Exception error)when(error is IOException||error is UnauthorizedAccessException){
                return Reject("The original bundle manifest is unavailable. Prepare the player again.");
            }
            var export=LensBuild.ExportPaths(SceneManager.GetActiveScene().path,options);
            if(export.Any(p=>!scenes.Contains(p)))return Reject("All exported scenes must be part of the prepared player.");
            for(int i=0;i<SceneManager.sceneCount;i++){
                var scene=SceneManager.GetSceneAt(i);
                if(scene.isDirty&&scenes.Contains(scene.path))
                    return Reject("Save changes to "+scene.name+" and prepare the player again.");
            }
            foreach(var pair in sources)
                if(pair.Value!=AssetDatabase.GetAssetDependencyHash(pair.Key))
                    return Reject("A dependency of "+pair.Key+" has changed. Prepare a new player.");
            foreach(var issue in report.issues)
                if(issue.severity=="warning")output.Warn(issue.code,issue.path,issue.message);
            output.playerPrepared=true;
            output.preparedSceneCount=scenes.Count;
            options.preparedAssets=state;
            return true;
        }

        /// <summary>Release retained snapshots and temporary texture copies. Safe to call twice.</summary>
        public void Dispose()
        {
            state?.Dispose();
            state=null;
        }
    }

    public static partial class LensBuild
    {
        /// <summary>
        /// Run a clean desktop player build once, in the supplied scene
        /// order. Pass the result to BuildOptions.preparedPlayer to export any
        /// subset. Only explicitly selected scenes enter each Lens package.
        /// </summary>
        public static PreparedPlayer PreparePlayer(IEnumerable<string> scenePaths,BuildOptions options=null)
        {
            if(scenePaths==null)throw new ArgumentNullException(nameof(scenePaths));
            var paths=scenePaths.ToArray();
            if(paths.Length==0||paths.Distinct(StringComparer.Ordinal).Count()!=paths.Length)
                throw new ArgumentException("Choose an ordered list of distinct saved scenes.",nameof(scenePaths));
            var selected=options?.Copy()??new BuildOptions();
            if(selected.preparedPlayer!=null)throw new ArgumentException("Remove the existing prepared player from the options.",nameof(options));
            var result=new BuildReport();
            string output=Path.GetFullPath(Path.Combine("Temp","PolySpecs-prepare-"+Guid.NewGuid().ToString("N")));
            try{
                if(!PrepareAssets(output,selected,result,paths))
                    throw new InvalidOperationException(string.Join("\n",result.issues.Select(issue=>issue.code+" "+issue.message)));
                return new PreparedPlayer(paths,selected,result);
            }catch{
                selected.preparedAssets?.Dispose();
                throw;
            }finally{
                if(Directory.Exists(output))Directory.Delete(output,true);
            }
        }
    }
}
