// Inventory the exact player compilation, including plugins. The reader
// inspects metadata in a separate process. No game assemblies are executed.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Build.Player;
using UnityEditor.Compilation;
using UnityEngine;
using Newtonsoft.Json;
using Process = System.Diagnostics.Process;
using ProcessStartInfo = System.Diagnostics.ProcessStartInfo;

var lab = Directory.GetParent(Application.dataPath).Name;
if (!Application.isBatchMode || Application.isPlaying || (lab != "CompatLab" && lab != "SampleLab" && lab != "Catalog" && lab != "Levels" && lab != "Events" && lab != "Films" && lab != "ContactGame" && lab != "Rigs" && lab != "Playroom" && lab != "Paddle" && lab != "Warriors" && lab != "Stations" && lab != "Streams" && lab != "Accessors" && lab != "Patterns" && lab != "Tiles" && lab != "Room" && lab != "Match" && lab != "Hall" && lab != "Carousel"))
    throw new InvalidOperationException("Use an isolated verification project.");
string project=Path.GetDirectoryName(Application.dataPath);
string contents=EditorApplication.applicationContentsPath;
var reader=Path.GetFullPath("../../Validation/Metadata/ApiReader.cs");
if(!File.Exists(reader))throw new Exception("Run in a validation project under .work.");
var target=EditorUserBuildSettings.activeBuildTarget;
var sources=CompilationPipeline.GetAssemblies(AssembliesType.PlayerWithoutTestAssemblies);
var root=Path.GetFullPath("Library/PolySpecs/Survey-"+Guid.NewGuid().ToString("N"));
var scripting=Path.Combine(contents,"Resources","Scripting");
if(!Directory.Exists(Path.Combine(scripting,"Managed","UnityEngine")))scripting=contents;
var mono=Path.Combine(scripting,"MonoBleedingEdge");
var managed=Path.Combine(scripting,"Managed");
var executable=Path.Combine(mono,"bin",Application.platform==RuntimePlatform.WindowsEditor?"mono.exe":"mono");
void Run(params string[] args){
    if(args.Any(a=>a.Contains("\"")))throw new ArgumentException("Unsupported tool path.");
    var info=new ProcessStartInfo {
        UseShellExecute=false, FileName=executable, WorkingDirectory=root, RedirectStandardError=true,
        Arguments=string.Join(" ",args.Select(a=>"\""+a+"\""))
    };
    info.EnvironmentVariables["MONO_PATH"]=managed;
    using(var child=Process.Start(info)){
        var err=child.StandardError.ReadToEnd();
        child.WaitForExit();
        if(child.ExitCode!=0)throw new Exception("Metadata reader failed. "+err);
    }
}
Directory.CreateDirectory(root);
try{
    var result=PlayerBuildInterface.CompilePlayerScripts(new ScriptCompilationSettings {
        target=target,group=BuildPipeline.GetBuildTargetGroup(target),options=ScriptCompilationOptions.None
    },root);
    if(result.assemblies==null||result.assemblies.Count==0)throw new Exception("Player compilation failed.");
    var files=sources.Select(x=>Path.Combine(root,x.name+".dll")).Where(File.Exists)
        .Concat(sources.SelectMany(x=>x.compiledAssemblyReferences).Select(Path.GetFullPath))
        .Distinct(StringComparer.Ordinal).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
    if(files.Any(x=>!File.Exists(x)))throw new Exception("Missing a player assembly.");
    var output=Path.Combine(project,"Builds","api-"+lab+".tsv");
    Directory.CreateDirectory(Path.GetDirectoryName(output));
    File.WriteAllLines(Path.Combine(root,"inputs.txt"),files);
    Run(Path.Combine(mono,"lib","mono","4.5","mcs.exe"),"-r:"+Path.Combine(managed,"Unity.Cecil.dll"),"-out:ApiReader.exe",reader);
    Run("ApiReader.exe");
    File.Copy(Path.Combine(root,"inventory.tsv"),output,true);
    var summary=new {lab,unity=Application.unityVersion,target=target.ToString(),assemblies=files.Length,
        sources=sources.Length, compiled=sources.Count(x=>File.Exists(Path.Combine(root,x.name+".dll"))),size=new FileInfo(output).Length};
    File.WriteAllText(output+".json",JsonConvert.SerializeObject(summary));
    return summary;
}finally{
    if(Directory.Exists(root))Directory.Delete(root,true);
}
