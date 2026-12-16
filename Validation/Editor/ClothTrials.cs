// Run after both reference players have completed in a disposable ClothLab.
// References stay beside each project and are never imported into the Lens.
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Directory.GetParent(Application.dataPath).Name!="ClothLab"||
   Application.isPlaying||SceneManager.sceneCount!=1||original.isDirty||EditorApplication.isCompiling||
   string.IsNullOrEmpty(original.path))
    throw new InvalidOperationException("Use a clean ClothLab with a saved scene.");
var restore=original.path;
var runs=new System.Collections.Generic.List<object>();
try{
    foreach(string key in new[]{"50","30","60","90","api"}){
        string reference="Builds/ClothReference-"+key;
        if(!File.Exists(reference+".bin")||!File.Exists(reference+".log"))
            throw new FileNotFoundException("Run the Metal reference first",reference);
        var api=key=="api";
        string scene=api?"FabricApi":"Sheets";
        var input=File.ReadAllText("AgentScripts/"+(api?"ClothApiTrace":"ClothTrace")+".js");
        if(!api)input=input.Replace("const fps=50;","const fps="+key+";");
        var path=Path.GetFullPath("Builds/Fabric-"+Guid.NewGuid().ToString("N"));
        string observer=Path.GetFullPath("AgentScripts/ObserveCloth"+key+".js");
        File.WriteAllText(observer,input);
        EditorSceneManager.OpenScene("Assets/ClothTests/"+scene+".unity");
        if(UnityEngine.Object.FindAnyObjectByType<ClothCapture>()||
           UnityEngine.Object.FindAnyObjectByType<ClothApiCapture>())
            throw new Exception("The Unity recorder must stay out of the Lens.");
        var opts=new PolySpecs.Editor.BuildOptions{
            packageId="dev.polyspecs.tests.fabric",includeAudio=false,extension=observer
        };
        var report=PolySpecs.Editor.LensBuild.Build(path,opts,true);
        if(!report.accepted||!report.signatureVerified)
            throw new Exception("Fabric "+key+" "+string.Join(", ",report.issues.Select(x=>x.code+" "+x.message)));
        File.Copy(reference+".bin",Path.Combine(path,"reference.bin"));
        var lines=File.ReadLines(reference+".log").Where(x=>x.StartsWith(api?"Cloth commands | ":"Cloth reference | ")).ToArray();
        if(lines.Length!=1||!lines[0].EndsWith(" | 0 errors"))throw new InvalidDataException("Bad Unity capture "+key);
        File.WriteAllText(Path.Combine(path,"reference.txt"),lines[0]);
        File.WriteAllText("Builds/latest-cloth-"+key+".txt",path);
        runs.Add(new{key,path,report.packageBytes,report.methods});
    }
}finally{
    EditorSceneManager.OpenScene(restore);
}
return runs;
