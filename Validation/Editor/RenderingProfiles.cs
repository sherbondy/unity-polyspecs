// Compare both stock URP configurations on the same Arcade scenes.
// A strict build must refuse every unresolved warning, including SSAO.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Editor;

var scene=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||SceneManager.sceneCount!=1||scene.isDirty||
   string.IsNullOrEmpty(scene.path)||Directory.GetParent(Application.dataPath).Name!="Playground")
    throw new InvalidOperationException("Use a clean Playground in batch mode.");
var original=scene.path;
var id=QualitySettings.GetQualityLevel();
var rows=new List<object>();
var samples=AssetDatabase.FindAssets("t:Scene",new[]{"Assets/PolySpecs Arcade"})
    .Select(AssetDatabase.GUIDToAssetPath).OrderBy(p=>p,StringComparer.Ordinal).ToArray();
if(samples.Length==0)throw new Exception("Build the Arcade scenes first.");
try{
    foreach(var quality in new[]{"Mobile","PC"}){
        int i=Array.IndexOf(QualitySettings.names,quality);
        if(i<0)throw new Exception("Missing URP quality profile "+quality);
        QualitySettings.SetQualityLevel(i,true);
        var pipeline=GraphicsSettings.currentRenderPipeline.name;
        foreach(var path in samples){
            var current=EditorSceneManager.OpenScene(path);
            var r=LensBuild.Analyze(new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.profilecheck",warningsAsErrors=true});
            if(current.isDirty)throw new Exception("Analysis changed "+current.name);
            // A typed Resources lookup is intentional on these six scenes.
            // Check the retained asset here too, since the quality profile
            // can change the set of reachable renderer dependencies.
            var runtime=r.issues.Where(i=>i.code=="PS325").ToArray();
            bool usesSettings=current.name is "Cloud Post" or "Hand Lab" or "Beacon Atlas" or
                "Pocket Rail" or "Glowbrook" or "Field Notes";
            if(runtime.Length!=(usesSettings?1:0)||usesSettings&&(
                runtime[0].path!="Resources/XR.Interaction.Toolkit.XRInteractionRuntimeSettings"||
                !runtime[0].message.StartsWith("A runtime path retains 1 matching Resources entries.",StringComparison.Ordinal)))
                throw new Exception("Check XRI runtime settings in "+current.name+" ("+quality+").");
            var warnings=r.issues.Where(x=>x.severity=="warning").Select(x=>x.code).ToArray();
            var errors=r.issues.Where(x=>x.severity=="error").Select(x=>x.code).ToArray();
            rows.Add(new{scene=current.name,quality,pipeline,r.rendererFeatures,warnings,errors,r.methods,r.objects});
        }
    }
}finally{
    QualitySettings.SetQualityLevel(id,true);
    if(!SceneManager.GetActiveScene().isDirty)EditorSceneManager.OpenScene(original);
}
var file=Path.GetFullPath("Builds/Tests/rendering-profiles.json");
File.WriteAllText(file,JsonConvert.SerializeObject(new{unity=Application.unityVersion,rows},Formatting.Indented)+"\n");
return new{file,count=rows.Count,restored=QualitySettings.names[QualitySettings.GetQualityLevel()]};
