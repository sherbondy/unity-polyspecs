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
void Export(string label,string extension=null){
    bool desk=label=="kit-desk";
    var options=new BuildOptions{packageId="dev.polyspecs.consumer",warningsAsErrors=!desk};
    if(extension!=null)options.extension=Path.GetFullPath("Inputs/"+extension+".js");
    var result=LensBuild.Build(Path.Combine(root,label),options);
    if(desk&&!result.issues.Select(i=>i.severity+" "+i.code).SequenceEqual(new[]{"warning PS146"}))
        throw new InvalidDataException("Expected only the measured UXML layout notice. "+result.ToJson());
    if(!result.accepted||!result.signatureVerified||result.packageBytes>BuildOptions.MaximumBytes)
        throw new InvalidDataException(result.ToJson());
    if(label=="kit-pulse"){
        var doc=JObject.Parse(File.ReadAllText(Path.Combine(root,label,"scene.json")));
        if(doc["primitives"]?.Count()!=1||doc["primitiveTemplates"]?["3"]?["name"]?.ToString()!="Cube"||result.meshes!=1)
            throw new InvalidDataException("The guide only needs the cube mesh.");
    }
    results.Add(new{label,result.packageBytes,result.methods});
}
try{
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
        {"kit-breakwater",ArcadeBuilder.TidalPort}
    };
    foreach(var row in builders){
        var path=row.Value();
        if(!File.Exists(path))throw new InvalidDataException("No sample scene for "+row.Key);
        EditorSceneManager.OpenScene(path);
        Export(row.Key,row.Key=="kit-desk"?"FerryDeskTrace":row.Key=="kit-sky"?"SkyDialTrace":row.Key=="kit-rail"?"RailTrace":
            row.Key=="kit-brook"?"GlowbrookTrace":row.Key=="kit-photo"?"FieldNotesTrace":
            row.Key=="kit-updraft"?"UpdraftTrace":row.Key=="kit-breakwater"?"BreakwaterTrace":null);
        if(row.Key=="kit-rally")File.WriteAllText("Builds/latest-rally-scene.txt",path);
    }
    File.WriteAllText("Builds/latest-consumer.txt",root);
    return new{root,version=packages[0].version,results};
}finally{
    if(!SceneManager.GetActiveScene().isDirty)EditorSceneManager.OpenScene(initial);
}
