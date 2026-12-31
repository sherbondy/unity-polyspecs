using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PolySpecs.Editor
{
    public static partial class LensBuild
    {
        static bool preparing;

        internal static bool ProjectScenePath(string path)=>
            !string.IsNullOrWhiteSpace(path)&&path.StartsWith("Assets/",StringComparison.Ordinal)&&
            !path.Contains("\\")&&!path.Contains("\0")&&!path.Split('/').Any(k=>k==""||k=="."||k=="..")&&
            path.EndsWith(".unity",StringComparison.OrdinalIgnoreCase);

        internal static void RequireLevel(string path)
        {
            if(!ProjectScenePath(path)||!AssetDatabase.LoadAssetAtPath<SceneAsset>(path))
                throw new NotSupportedException($"Provide a Unity scene under Assets/ that exists in this project. Check '{path}'.");
            var open=SceneManager.GetSceneByPath(path);
            if(open.IsValid()&&open.isDirty)
                throw new NotSupportedException($"Save the other open scene '{path}' before including its on-disk copy.");
        }

        internal static string[] ExportPaths(string source,BuildOptions options)=>
            new[]{source}.Concat(options.includeBuildScenes?
                EditorBuildSettings.scenes.Where(row=>row.enabled).Select(row=>row.path):Array.Empty<string>())
                .Concat(options.additionalScenes??Array.Empty<string>()).Distinct(StringComparer.Ordinal).ToArray();

        // Let Unity own callback discovery, ordering, BuildReport creation
        // and cleanup. Never call a package hook by name or with a fake
        // report. Reacquire the scene after BuildPlayer has returned.
        static bool PrepareAssets(string output,BuildOptions options,BuildReport report,string[] playerScenes=null)
        {
            var active=SceneManager.GetActiveScene();
            var source=active.path;
            var target=EditorUserBuildSettings.activeBuildTarget;
            report.scene=active.name;
            report.unity=Application.unityVersion;
            report.mode=options.mode.ToString();
            report.packageId=options.packageId;
            report.playerTarget=target.ToString();
            if(!Enum.IsDefined(typeof(ScriptTarget),options.scriptTarget)){
                report.Error("PS306","Build","Unknown standalone script target.");
                return false;
            }
            if(ScriptCompiler.DefineError(options.extraScriptingDefines) is string defineError){
                report.Error("PS306","Build",defineError);
                return false;
            }
            if(target!=ScriptCompiler.ManagedTarget(options.scriptTarget,target))
                report.Warn("PS463","Unity build","Asset callbacks run on "+target+". Standalone code uses "+options.scriptTarget+". Check any platform-specific assets.");
            report.budgetBytes=options.Budget;
            void Reject(string reason)=>report.Error("PS341","Unity build",reason);

            if(preparing||BuildPipeline.isBuildingPlayer||EditorApplication.isCompiling||
                EditorApplication.isPlayingOrWillChangePlaymode||options.mode!=BuildMode.Standalone){
                Reject("Prepare assets in a standalone export from Edit Mode after Unity finishes compiling or building.");
                return false;
            }
            var filename=target switch {
                BuildTarget.StandaloneOSX=>"Player.app",
                BuildTarget.StandaloneWindows64=>"Player.exe",
                BuildTarget.StandaloneWindows=>"Player.exe",
                BuildTarget.StandaloneLinux64=>"Player.x86_64",
                _=>null
            };
            if(filename==null||!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Standalone,target)){
                Reject("Select an installed desktop player target before using Unity build callbacks.");
                return false;
            }
            var paths=playerScenes??ExportPaths(source,options);
            if((playerScenes==null&&paths.Length>65)||paths.Any(p=>string.IsNullOrWhiteSpace(p)||
                !p.StartsWith("Assets/",StringComparison.Ordinal)||p.Contains("\\")||
                p.Split('/').Any(v=>v==""||v=="."||v=="..")||
                !p.EndsWith(".unity",StringComparison.OrdinalIgnoreCase)||!AssetDatabase.LoadAssetAtPath<SceneAsset>(p))){
                Reject("Choose saved Unity scenes under Assets for the temporary player.");
                return false;
            }
            for(int i=0;i<SceneManager.sceneCount;i++){
                var scene=SceneManager.GetSceneAt(i);
                if(scene.isDirty){
                    Reject("Save changes to "+scene.name+" before running Unity build callbacks.");
                    return false;
                }
            }
            string dir=Path.Combine(output,".player-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            preparing=true;
            options.preparedAssets=new PlayerAssetState(paths);
            PlayerAssetState.Active=options.preparedAssets;
            try{
                var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
                    target=target,scenes=paths,locationPathName=Path.Combine(dir,filename),
                    assetBundleManifestPath=options.assetBundleManifestPath,
                    extraScriptingDefines=ScriptCompiler.PlayerDefines(options.profileFrames,options.extraScriptingDefines),
                    // On an incremental hit Unity reuses the player scene but skips its
                    // processors. Their changes to shared assets would then be absent
                    // from the Editor snapshot even though the player contains them.
                    options=UnityEditor.BuildOptions.StrictMode|UnityEditor.BuildOptions.CleanBuildCache
                });
                if(result==null||result.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded||
                   result.summary.totalErrors!=0){
                    Reject("Unity could not finish its temporary player build. Inspect the Unity build log and the installed build callbacks.");
                    return false;
                }
                var current=SceneManager.GetActiveScene();
                if(!current.IsValid()||!current.isLoaded||current.path!=source||
                    target!=EditorUserBuildSettings.activeBuildTarget){
                    Reject("A callback changed the active scene or target. Restore the intended scene and build target.");
                    return false;
                }
                if(!options.preparedAssets.Captured||!options.preparedAssets.Completed){
                    Reject("Unity did not complete the player asset capture. Check the player build callbacks.");
                    return false;
                }
                if(options.preparedAssets.MissingScene is string missing){
                    Reject("Unity skipped scene processing for "+missing+". Check the desktop player build callbacks and scene list.");
                    return false;
                }
                options.preparedAssets.Order.Read(Path.Combine(dir,filename),paths,report);
                report.playerPrepared=true;
                report.preparedSceneCount=paths.Length;
                return true;
            }catch(Exception error){
                Reject(error.GetBaseException().Message);
                return false;
            }finally{
                PlayerAssetState.Active=null;
                preparing=false;
                if(Directory.Exists(dir))Directory.Delete(dir,true);
            }
        }
    }
}
