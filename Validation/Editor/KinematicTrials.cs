using System;
using System.IO;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;
if(!Application.isBatchMode||Application.isPlaying||!Application.dataPath.EndsWith("/.work/Unity67/Tiles/Assets")||
    SceneManager.GetActiveScene().isDirty||SceneManager.sceneCount!=1)throw new InvalidOperationException();
var dest=Path.GetFullPath("Builds/Study-"+Guid.NewGuid().ToString("N"));
var file="Assets/BoardValidation/ContactsStudy.unity";
if(File.Exists(file)||Directory.Exists(dest))throw new InvalidOperationException();
Directory.CreateDirectory(dest);
try{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    if(!EditorSceneManager.SaveScene(scene,file))throw new InvalidOperationException();
    var info=BuildPipeline.BuildPlayer(new BuildPlayerOptions{scenes=new[]{file},locationPathName=dest+"/Study.app",
        target=BuildTarget.StandaloneOSX,extraScriptingDefines=new[]{"POLYSPECS_KINEMATIC"},options=BuildOptions.StrictMode});
    if(info.summary.result!=BuildResult.Succeeded||info.summary.totalErrors!=0)throw new InvalidOperationException("Build "+info.summary.result);
    return new{dir=dest};
}finally{
    EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    if(File.Exists(file)&&!AssetDatabase.DeleteAsset(file))throw new InvalidOperationException("Cleanup");
}
