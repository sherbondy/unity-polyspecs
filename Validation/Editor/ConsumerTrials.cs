using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Arcade.Editor;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

// Disposable SampleLab only. These are real installs from the public archives.
// Generate new scenes, never replace an authored sample or the starting scene.
var scene=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||Application.isPlaying||
    scene.isDirty||SceneManager.sceneCount!=1||string.IsNullOrEmpty(scene.path))
    throw new InvalidOperationException("Expected a clean, saved SampleLab scene.");
var packages=UnityEditor.PackageManager.PackageInfo.GetAllRegisteredPackages()
    .Where(p=>p.name.StartsWith("com.polyspecs.")).OrderBy(p=>p.name).ToArray();
if(packages.Length!=3||packages.Any(p=>p.source.ToString()!="LocalTarball")||packages.Select(p=>p.version).Distinct().Count()!=1)
    throw new InvalidOperationException("Install the three kit archives first.");
var root=Path.GetFullPath("Builds/Consumer-"+Guid.NewGuid().ToString("N"));
var results=new List<object>();
var initial=scene.path;
// The sample menu always creates new folders. Clean up only folders created
// by this invocation and verified, unchanged courses from earlier runs.
// Unity reopens the two physics courses to compare saved and cloned bodies.
const string arcade="Assets/PolySpecs Arcade";
var kept=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
var existing=new HashSet<string>(AssetDatabase.IsValidFolder(arcade)?
    AssetDatabase.GetSubFolders(arcade):Array.Empty<string>(),StringComparer.OrdinalIgnoreCase);
var generated=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
string Stamp(string folder){
    if(!Directory.Exists(folder)||Directory.GetDirectories(folder).Length>0||
        (File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0)return null;
    using var sha=System.Security.Cryptography.SHA256.Create();
    var entries=new List<string>{AssetDatabase.AssetPathToGUID(folder)};
    foreach(var file in Directory.GetFiles(folder).OrderBy(s=>s,StringComparer.Ordinal)){
        if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)return null;
        entries.Add(file+" "+Convert.ToBase64String(sha.ComputeHash(File.ReadAllBytes(file))));
    }
    return Convert.ToBase64String(sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(string.Join("\n",entries))));
}
void TrackCourse(string path,string id,string name){
    var pointer="Builds/latest-"+id+"-scene.txt";
    var stamp="Builds/consumer-"+id+".sha256";
    var keepCourse=Path.GetDirectoryName(path).Replace('\\','/');
    kept.Add(keepCourse);
    if(File.Exists(pointer)&&File.Exists(stamp)){
        string old=File.ReadAllText(pointer).Trim();
        string folder=Path.GetDirectoryName(old)?.Replace('\\','/');
        if(!string.IsNullOrEmpty(folder)&&folder!=keepCourse&&old==folder+"/"+name+".unity"&&
           Path.GetDirectoryName(folder)?.Replace('\\','/')==arcade&&
           System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(folder),"^"+System.Text.RegularExpressions.Regex.Escape(name)+"(?: [0-9]+)?$")&&
           File.ReadAllText(stamp)==Stamp(folder))
            generated.Add(folder);
    }
    File.WriteAllText(pointer,path);
    File.WriteAllText(stamp,Stamp(keepCourse)??"");
}

// Keep the diagnostic visible to batch clients with bounded console output.
// The full asset table can be hundreds of kilobytes for an arcade scene.
string Summary(PolySpecs.Editor.BuildReport report) =>
    $"accepted={report.accepted}, signed={report.signatureVerified}, bytes={report.packageBytes}, issues={report.issues.Count}. " +
    string.Join("\n",report.issues.Take(12).Select(i=>$"{i.severity} {i.code} {i.path} {i.message}"));

void Export(string label,string extension=null){
    // Keep every unexpected diagnostic fatal. Also verify that strict
    // export refuses the documented host limitations before signing.
    var expected=new List<string>();
    if(label=="kit-desk")expected.Add("warning PS146");
    if(label=="kit-beacon")expected.Add("warning PS334");
    if(label=="kit-photo")expected.Add("warning PS153");
    if(label=="kit-echo")expected.Add("warning PS369");
    var options=new BuildOptions{packageId="dev.polyspecs.consumer",warningsAsErrors=true,recordFrameIntervals=label=="kit-well"};
    if(extension!=null)options.extension=Path.GetFullPath("Inputs/"+extension+".js");
    const string environment="environment/Default-Skybox-Cubemap";
    var strict=LensBuild.Analyze(options);
    if(label is "kit-install" or "kit-beacon" or "kit-port" or "kit-hands" or "kit-updraft" or "kit-breakwater" or "kit-stride")
        expected.Add("warning PS500");
    // The Breakwater TerrainData copy cannot duplicate lights. An extra PS107 here fails the exact check.
    if(strict.assets.TryGetValue(environment,out var atlas)){
        if(atlas!=32*64*64)throw new InvalidDataException("Check default skybox allocation for "+label);
        expected.Add("warning PS452");
    }
    bool reject=expected.Count!=0;
    var diagnostics=reject?expected.Concat(new[]{"error PS304"}):expected.AsEnumerable();
    if(strict.Failed!=reject||!strict.issues.Select(i=>i.severity+" "+i.code).SequenceEqual(diagnostics))
        throw new InvalidDataException("Unexpected strict analysis for "+label+". "+Summary(strict));
    options.warningsAsErrors=!reject;
    var result=LensBuild.Build(Path.Combine(root,label),options);
    if(!result.issues.Select(i=>i.severity+" "+i.code).SequenceEqual(expected)||
       result.assets.ContainsKey(environment)!=strict.assets.ContainsKey(environment)||
       result.assets.TryGetValue(environment,out var bytes)&&bytes!=atlas)
        throw new InvalidDataException("Build differs from analysis for "+label+". "+Summary(result));
    if(!result.accepted||!result.signatureVerified||result.packageBytes>BuildOptions.MaximumBytes)
        throw new InvalidDataException("Unusable package for "+label+". "+Summary(result));
    if(label is "kit-hands" or "kit-beacon" or "kit-rail" or "kit-brook" or "kit-photo"){
        var doc=JObject.Parse(File.ReadAllText(Path.Combine(root,label,"scene.json")));
        var keys=doc["resources"] as JObject;
        var index=(int?)keys?["one:Object/xrinteractionruntimesettings"]?["$asset"];
        if(keys?.Count!=1||index==null||index<0||index>=doc["assets"].Count()||
           (string)doc["assets"][index.Value]["type"]!="XR.Interaction.Toolkit.XRInteractionRuntimeSettings")
            throw new InvalidDataException("Expected one XRI settings lookup in "+label);
    }
    if(label=="kit-pulse"){
        var doc=JObject.Parse(File.ReadAllText(Path.Combine(root,label,"scene.json")));
        if(doc["primitives"]?.Count()!=1||doc["primitiveTemplates"]?["3"]?["name"]?.ToString()!="Cube"||result.meshes!=1)
            throw new InvalidDataException("The guide only needs the cube mesh.");
    }
    results.Add(new{label,result.packageBytes,result.methods});
}
// The embedded starter and published Arcade use the stock PC renderer.
// Exercise the local tarballs in a second, stock Mobile configuration and
// continue to treat every unexpected diagnostic as a release failure.
var initialQuality=QualitySettings.GetQualityLevel();
var mobile=Array.IndexOf(QualitySettings.names,"Mobile");
if(mobile<0)throw new InvalidOperationException("Use a SampleLab with both URP quality profiles.");
try{
    QualitySettings.SetQualityLevel(mobile,true);
    var pulse=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(pulse);
    try{
        var cam=new GameObject("Eye").AddComponent<Camera>();
        cam.tag="MainCamera";cam.transform.position=Vector3.back*2;
        new GameObject("Pulse Pair").AddComponent<PulsePair>();
        Export("kit-pulse","PulseTrace");
    }finally{
        SceneManager.SetActiveScene(scene);EditorSceneManager.CloseScene(pulse,true);
    }
    var triangle=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(triangle);
    var fill=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
    var border=new Material(fill);
    try{
        var cam=new GameObject("Eye").AddComponent<Camera>();
        cam.tag="MainCamera";cam.transform.position=Vector3.back*1.5f;
        var mesh=new GameObject("Triangle");
        mesh.AddComponent<MeshFilter>();
        fill.color=new Color(.055f,.85f,.62f);
        mesh.AddComponent<MeshRenderer>().sharedMaterial=fill;
        var line=new GameObject("Outline").AddComponent<LineRenderer>();
        line.transform.SetParent(mesh.transform,false);
        line.transform.localPosition=Vector3.back*.002f;
        border.color=new Color(1,.75f,.065f);
        line.sharedMaterial=border;
        line.widthMultiplier=.012f;
        mesh.AddComponent<TriangleStrip>();
        Export("kit-triangle","TriangleTrace");
    }finally{
        SceneManager.SetActiveScene(scene);EditorSceneManager.CloseScene(triangle,true);
        UnityEngine.Object.DestroyImmediate(fill);
        UnityEngine.Object.DestroyImmediate(border);
    }
    var field=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(field);
    try{
        var cam=new GameObject("Eye").AddComponent<Camera>();
        cam.tag="MainCamera";cam.transform.position=Vector3.back*1.45f;
        new GameObject("Seed field").AddComponent<SeededField>();
        File.WriteAllText("Inputs/FieldProof.js","const fieldReference="+File.ReadAllText("Inputs/seed-reference.json")+";\n"+
            File.ReadAllText("Inputs/FieldTrace.js"));
        Export("kit-field","FieldProof");
    }finally{
        SceneManager.SetActiveScene(scene);EditorSceneManager.CloseScene(field,true);
    }
    var panel=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
    SceneManager.SetActiveScene(panel);
    try{
        var cam=new GameObject("Eye").AddComponent<Camera>();
        cam.tag="MainCamera";cam.transform.position=Vector3.back*1.5f;
        var driver=new GameObject("Query").AddComponent<GuidePickProbe>();
        driver.pointer=driver.gameObject.AddComponent<ScreenPick>();
        driver.gameObject.AddComponent<UnityEngine.EventSystems.EventSystem>();
        var board=new GameObject("Board",typeof(RectTransform),typeof(Canvas));
        var canvas=board.GetComponent<Canvas>();
        canvas.renderMode=RenderMode.WorldSpace;canvas.worldCamera=cam;
        board.transform.localScale=.003f*Vector3.one;
        board.AddComponent<UnityEngine.UI.GraphicRaycaster>();
        var signal=new GameObject("Signal",typeof(RectTransform),typeof(CanvasRenderer));
        signal.transform.SetParent(board.transform,false);
        signal.GetComponent<RectTransform>().sizeDelta=new Vector2(122,108);
        driver.signal=signal.AddComponent<Signal>();
        driver.signal.color=new Color(.13f,.97f,.8f,1);
        Export("kit-pick","GuidePickTrace");
    }finally{
        SceneManager.SetActiveScene(scene);EditorSceneManager.CloseScene(panel,true);
    }
    var builders=new Dictionary<string,Func<string>>{
        {"kit-install",ArcadeBuilder.Orbit},{"kit-hands",ArcadeBuilder.Lab},{"kit-beacon",ArcadeBuilder.Beacon},
        {"kit-port",ArcadeBuilder.Port},{"kit-rally",ArcadeBuilder.Rally},{"kit-wing",ArcadeBuilder.WingGarden},
        {"kit-sky",ArcadeBuilder.Observatory},
        {"kit-desk",ArcadeBuilder.TicketOffice},
        {"kit-rail",ArcadeBuilder.Rail},
        {"kit-brook",ArcadeBuilder.Brook},
        {"kit-photo",ArcadeBuilder.PhotoJournal},
        {"kit-updraft",ArcadeBuilder.BalloonStation},
        {"kit-breakwater",ArcadeBuilder.TidalPort},
        {"kit-stride",ArcadeBuilder.FinishLine},
        {"kit-chimes",ArcadeBuilder.Chimes},
        {"kit-echo",ArcadeBuilder.Echo},
        {"kit-well",ArcadeBuilder.Well}
    };
    foreach(var row in builders){
        var path=row.Value();
        if(!File.Exists(path))throw new InvalidDataException("No sample scene for "+row.Key);
        var folder=Path.GetDirectoryName(path).Replace('\\','/');
        if(Path.GetDirectoryName(folder)?.Replace('\\','/')!=arcade||existing.Contains(folder))
            throw new InvalidOperationException("Expected a new sample folder.");
        generated.Add(folder);
        EditorSceneManager.OpenScene(path);
        Export(row.Key,row.Key=="kit-desk"?"FerryDeskTrace":row.Key=="kit-sky"?"SkyDialTrace":row.Key=="kit-rail"?"RailTrace":
            row.Key=="kit-brook"?"GlowbrookTrace":row.Key=="kit-photo"?"FieldNotesTrace":
            row.Key=="kit-updraft"?"UpdraftTrace":row.Key=="kit-breakwater"?"BreakwaterTrace":
            row.Key=="kit-stride"?"StrideProof":row.Key=="kit-chimes"?"ChimeTrace":row.Key=="kit-echo"?"EchoTrace":
            row.Key=="kit-well"?"LightwellTrace":null);
        if(row.Key=="kit-rally")TrackCourse(path,"rally","Dusk Rally");
        if(row.Key=="kit-port")TrackCourse(path,"port","Port Shift");
    }
    File.WriteAllText("Builds/latest-consumer.txt",root);
    return new{root,version=packages[0].version,profile=QualitySettings.names[QualitySettings.GetQualityLevel()],results};
}finally{
    QualitySettings.SetQualityLevel(initialQuality,true);
    if(!SceneManager.GetActiveScene().isDirty){
        EditorSceneManager.OpenScene(initial);
        var pinned=new HashSet<string>(EditorBuildSettings.scenes.Select(s=>s.path)){initial};
        var referenced=new HashSet<string>(AssetDatabase.GetDependencies(pinned.Where(File.Exists).ToArray(),true));
        var remove=generated.Where(folder=>!kept.Contains(folder)&&
            !pinned.Concat(referenced).Any(f=>f.StartsWith(folder+"/",StringComparison.OrdinalIgnoreCase))).ToArray();
        var failed=new List<string>();
        if(remove.Length>0&&!AssetDatabase.DeleteAssets(remove,failed))
            throw new IOException("Could not remove generated sample copies "+string.Join(", ",failed));
    }
}
