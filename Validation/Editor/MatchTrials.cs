using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;

// Run only against an isolated checkout. The reference component is guarded by
// a separate player-only build define. Keep it out of the exported Lens scene.
const string src="Assets/Match3/GameScene_Match3.unity";
var prev=SceneManager.GetActiveScene();
string original=prev.path;
if(!Application.isBatchMode||Application.isPlaying||prev.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Match/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX||!File.Exists(src))
    throw new InvalidOperationException("Use the isolated Unity 6.7 Match project.");
var root=Path.GetFullPath("Builds/Matches-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(root))throw new InvalidOperationException("Choose a fresh output.");
Directory.CreateDirectory(root);
const string copy="Assets/PolySpecsGlass.unity";
if(File.Exists(copy)||File.Exists(copy+".meta"))throw new InvalidOperationException("Preserve existing files.");
bool created=false;
var receipts=new System.Collections.Generic.List<object>();
try{
    foreach(string label in new[]{"matchmoves","matchglass","matchtouch"}){
        bool glass=label!="matchmoves",manual=label=="matchtouch";
        if(glass&&!manual){
            if(!AssetDatabase.CopyAsset(src,copy))throw new InvalidOperationException("Cannot copy the scene.");
            created=true;
        }
        var file=glass?copy:src;
        var scene=EditorSceneManager.OpenScene(file,OpenSceneMode.Single);
        if(!scene.isLoaded||scene.path!=file||scene.isDirty||
            scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<Transform>(true))
                .Any(t=>GameObjectUtility.GetMonoBehavioursWithMissingScriptCount(t.gameObject)>0))
            throw new InvalidOperationException("Check scene and components.");
        if(!GameObject.Find("Match3Bot")||!GameObject.Find("Match3Visual")||!GameObject.Find("Match3UI"))
            throw new InvalidOperationException("The original automated game must be active.");
        // Level A runs untouched. In a temporary copy select Level B in the
        // same Inspector field. Both levels ship with the upstream project.
        var obj=new SerializedObject(GameObject.Find("Match3").GetComponent("Match3"));
        var level=obj.FindProperty("levelSO");
        if(level.objectReferenceValue?.name!=(manual?"Level_B":"Level_A"))throw new InvalidOperationException("Check source level.");
        if(manual){
            // Disable the automated opponent to hand the original legacy
            // pointer path to the preview's hand ray or direct touch.
            GameObject.Find("Match3Bot").SetActive(false);
            if(!EditorSceneManager.SaveScene(scene,copy))throw new InvalidOperationException("Cannot select human input.");
        }else if(glass){
            level.objectReferenceValue=AssetDatabase.LoadMainAssetAtPath("Assets/Match3/Levels/Level_B.asset");
            if(!level.objectReferenceValue||!obj.ApplyModifiedPropertiesWithoutUndo()||
                !EditorSceneManager.SaveScene(scene,copy))throw new InvalidOperationException("Cannot select Level B.");
        }
        var report=PolySpecs.Editor.LensBuild.Build(Path.Combine(root,label),new PolySpecs.Editor.BuildOptions{
            mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,
            screenDistance=.55f,screenPoke=true,screenControls=PolySpecs.Editor.ScreenControls.PointerOnly,
            extension=Path.GetFullPath("Inputs/SwapTrace.js"),apiUsageFrame=-1,
            packageId="dev.polyspecs.tests."+label
        });
        if(report.Failed)return new{dir=root,label,issues=report.issues.Where(i=>i.severity=="error").Take(5).ToArray()};
        var build=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{file},locationPathName=Path.Combine(root,manual?"Hands.app":glass?"Glass.app":"Control.app"),target=BuildTarget.StandaloneOSX,
            extraScriptingDefines=new[]{"POLYSPECS_EXAMPLE_PLAYER"},options=BuildOptions.StrictMode
        });
        receipts.Add(new{label,report.accepted,report.signatureVerified,report.packageBytes,report.methods,
            player=build.summary.result.ToString(),errors=build.summary.totalErrors});
        if(build.summary.result!=BuildResult.Succeeded)break;
    }
    return new{dir=root,receipts};
}finally{
    if(string.IsNullOrEmpty(original))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(original,OpenSceneMode.Single);
    if(created)AssetDatabase.DeleteAsset(copy);
}
