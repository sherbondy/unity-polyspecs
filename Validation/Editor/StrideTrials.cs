// In Playground after PolySpecs.Checks.StrideChecks. Include only the
// positions needed on the glasses. Keep the full Unity trace on the host.
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using PolySpecs.Editor;
using PolySpecs.Arcade;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;
using BuildOptions=PolySpecs.Editor.BuildOptions;
var start=SceneManager.GetActiveScene();
if(Application.isPlaying||SceneManager.sceneCount!=1||start.isDirty||string.IsNullOrEmpty(start.path))
    throw new InvalidOperationException("Start with a single saved scene.");
const string file="Assets/PolySpecs Arcade/Stride Sync/Stride Sync.unity";
var data=JObject.Parse(File.ReadAllText("Builds/Tests/stride-reference.json"));
var values=data["values"].ToObject<float[]>();
if((int)data["rate"]!=60||values.Length!=121*2*87||
    !data["bones"].ToObject<int[]>().SequenceEqual(new[]{0,10,17,18,5,6,19,20,1,4}))
    throw new InvalidDataException("Run StrideChecks.RetargetMotion first.");
var samples=new JArray();
for(int actor=0;actor<2;actor++){
    var row=new JArray();
    for(int frame=0;frame<=60;frame++)
        foreach(int offset in new[]{0,17,45,52})
            for(int axis=0;axis<3;axis++)
                row.Add(values[87*(actor*121+frame)+offset+axis]);
    samples.Add(row);
}
var trace=Path.GetFullPath("Builds/Tests/stride-proof.js");
File.WriteAllText(trace,"const strideReference="+samples.ToString(Newtonsoft.Json.Formatting.None)+";\n"+
    File.ReadAllText("../Validation/Interop/StrideTrace.js"));
var previous=start.path;
try{
    var scene=previous==file?start:EditorSceneManager.OpenScene(file);
    var race=Object.FindFirstObjectByType<StrideSync>();
    if(!race||race.mint.avatar==race.amber.avatar||race.mint.runtimeAnimatorController!=race.amber.runtimeAnimatorController)
        throw new Exception("Use the two original Avatars and shared controller.");
    var roots=scene.GetRootGameObjects();
    var nodes=roots.SelectMany(obj=>obj.GetComponentsInChildren<Transform>(true)).ToArray();
    var poses=nodes.Select(node=>node.localToWorldMatrix).ToArray();
    var previousCount=EditorSceneManager.previewSceneCount;
    var before=Undo.GetCurrentGroup();
    var options=new BuildOptions{packageId="dev.polyspecs.tests.stride",extension=trace};
    var dir=Path.GetFullPath("Builds/Tests/Stride-"+Guid.NewGuid().ToString("N"));
    var b=LensBuild.Build(dir,options);
    // Motion comparisons use the author's actual renderer. Retain its AO
    // diagnostic in the receipt. RenderingProfiles also tests strict refusal.
    var expected=new List<string>{"warning PS500"};
    if(b.rendererFeatures.Any(f=>f.EndsWith("ScreenSpaceAmbientOcclusion (depth approximation)",StringComparison.Ordinal)))
        expected.Add("warning PS329");
    if(b.assets.TryGetValue("environment/Default-Skybox-Cubemap",out var bytes)){
        if(bytes!=32*64*64)throw new InvalidDataException("Unexpected size for the default environment.");
        expected.Add("warning PS452");
    }
    if(!b.accepted||!b.signatureVerified||!b.issues.Select(i=>i.severity+" "+i.code).SequenceEqual(expected))
        throw new InvalidDataException(b.ToJson());
    if(scene.isDirty||EditorSceneManager.previewSceneCount!=previousCount||Undo.GetCurrentGroup()!=before||
       !nodes.Select(node=>node.localToWorldMatrix).SequenceEqual(poses)||!scene.GetRootGameObjects().SequenceEqual(roots))
        throw new InvalidOperationException("An export must not change the author's scene, pose or undo group.");
    File.WriteAllText("Builds/latest-stride-proof.txt",dir);
    return new{dir,b.accepted,b.packageBytes,b.signatureVerified,b.objects,b.methods,b.issues,poses=poses.Length};
} finally{
    if(previous!=file&&!SceneManager.GetActiveScene().isDirty)EditorSceneManager.OpenScene(previous);
}
