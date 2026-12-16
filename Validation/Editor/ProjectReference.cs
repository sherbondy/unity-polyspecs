using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||!Application.dataPath.EndsWith("/.work/CompatLab/Assets")||
    Application.isPlaying||SceneManager.sceneCount!=1||original.isDirty||string.IsNullOrEmpty(original.path)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new Exception("Use the saved macOS CompatLab project.");
var entries=File.ReadAllLines("Inputs/project-reference.txt").Where(x=>x.Length!=0).Select(x=>x.Split('|')).ToArray();
if(entries.Length==0||entries.Any(x=>x.Length!=3||!System.Text.RegularExpressions.Regex.IsMatch(x[0],"^[a-z0-9]{1,32}$"))||
    entries.Select(x=>x[0]).Distinct().Count()!=entries.Length)throw new Exception("Invalid scene selection");
var scenes=AssetDatabase.FindAssets("t:Scene",new[]{"Assets"}).Select(AssetDatabase.GUIDToAssetPath).ToArray();
var paths=entries.Select(e=>scenes.Single(p=>Path.GetFileNameWithoutExtension(p)==e[1])).ToArray();
if(AssetDatabase.GetDependencies(paths).Any(p=>AssetDatabase.GetMainAssetTypeAtPath(p)==typeof(AudioClip)))
    throw new Exception("Use scenes without audio assets for this rendering comparison.");
var root=Path.GetFullPath("Builds/ProjectReference-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
Directory.CreateDirectory("Builds/PlayerAudit");
var file=AssetDatabase.GenerateUniqueAssetPath("Assets/PolySpecs Project Reference.unity");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
string Digest(string p)=>BitConverter.ToString(SHA256.Create().ComputeHash(File.ReadAllBytes(p))).Replace("-","").ToLowerInvariant();
try{
    SceneManager.SetActiveScene(scene);
    var player=new GameObject("Observer").AddComponent<ProjectPlayer>();
    player.ids=entries.Select(e=>e[0]).ToArray();
    player.hashes=paths.Select(Digest).ToArray();
    player.geometry=entries.Select(e=>e[2]=="geometry").ToArray();
    var expected=player.hashes;
    if(!EditorSceneManager.SaveScene(scene,file))throw new Exception("Reference scene");
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(scene,true);
    var options=new BuildPlayerOptions{scenes=new[]{file}.Concat(paths).ToArray(),target=BuildTarget.StandaloneOSX,
        locationPathName=Path.Combine(root,"ProjectReference.app"),options=BuildOptions.StrictMode};
    var r=BuildPipeline.BuildPlayer(options);
    if(r.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)
        return new{error=r.summary.result.ToString(),items=r.steps.SelectMany(t=>t.messages).Where(m=>m.type==LogType.Error).Select(m=>m.content).Take(6).ToArray()};
    if(!paths.Select(Digest).SequenceEqual(expected))throw new Exception("Scene changed during build");
    File.WriteAllText("Builds/latest-project-reference.txt",root);
    return new{root,r.summary.totalSize,r.summary.totalErrors,r.summary.totalWarnings,scenes=paths.Length};
}finally{
    if(scene.IsValid()&&scene.isLoaded){SceneManager.SetActiveScene(original);EditorSceneManager.CloseScene(scene,true);}
    if(AssetDatabase.LoadAssetAtPath<SceneAsset>(file))AssetDatabase.DeleteAsset(file);
}
