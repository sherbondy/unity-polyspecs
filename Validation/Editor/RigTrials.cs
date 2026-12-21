using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Room/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use the isolated Room project in batch mode.");
var path=previous.path;
const string assets="Assets/RigTests";
var root=Path.GetFullPath("Builds/Rigs-"+Guid.NewGuid().ToString("N"));
if(Directory.Exists(root)||Directory.Exists(assets))throw new InvalidOperationException("Choose a fresh output.");
Directory.CreateDirectory(root);
if(String.IsNullOrEmpty(AssetDatabase.CreateFolder("Assets","RigTests")))
    throw new InvalidOperationException("Cannot create generated assets.");
var labels=new[]{"acoustics","geometry","filters","batchqueries","savegraph","devices","formation","valley","sheetgui"};
var scenes=labels.Select(label=>assets+"/"+label+".unity").ToArray();
var receipts=new System.Collections.Generic.List<object>();
try{
    for(int index=0;index<labels.Length;index++){
        string label=labels[index],source=scenes[index];
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
        var camera=new GameObject("Main Camera").AddComponent<Camera>();
        camera.tag="MainCamera";
        camera.orthographic=true;
        camera.orthographicSize=5;
        camera.transform.position=new Vector3(0,0,-10);
        if(label=="acoustics"){
            var client=new GameObject("Client").AddComponent<RoomTrial>();
            client.mixer=AssetDatabase.LoadAssetAtPath<UnityEngine.Audio.AudioMixer>("Assets/Resources/Ridge.mixer");
            client.indoors=client.mixer.FindSnapshot("Cockpit");
            client.outdoors=client.mixer.FindSnapshot("Outside");
            client.silent=client.mixer.FindSnapshot("Muted");
            client.group=client.mixer.FindMatchingGroups("/Interior").Single();
            client.pilot=camera.gameObject.AddComponent<AudioListener>();
            var motor=new GameObject("Motor").AddComponent<AudioSource>();
            motor.transform.position=new Vector3(1,2,3);
            motor.playOnAwake=false;
            motor.outputAudioMixerGroup=client.group;
            motor.dopplerLevel=2;
            motor.velocityUpdateMode=AudioVelocityUpdateMode.Fixed;
            motor.spatialBlend=.75f;motor.spread=120;
            motor.minDistance=.5f;motor.maxDistance=10;
            motor.rolloffMode=AudioRolloffMode.Custom;
            motor.SetCustomCurve(AudioSourceCurveType.CustomRolloff,AnimationCurve.EaseInOut(0,1,1,.1f));
            motor.SetCustomCurve(AudioSourceCurveType.SpatialBlend,AnimationCurve.Linear(0,.5f,1,1));
            client.motor=motor;
        }
        if(label=="geometry"){
            var client=new GameObject("Client").AddComponent<GeometryTrial>();
            var visual=GameObject.CreatePrimitive(PrimitiveType.Cube);
            visual.name="Combined";
            UnityEngine.Object.DestroyImmediate(visual.GetComponent<BoxCollider>());
            client.output=visual.GetComponent<MeshFilter>();
            visual.transform.position=new Vector3(0,-1,0);
            visual.transform.localScale=Vector3.one*.36f;
        }
        if(label=="filters"){
            var go=new GameObject("Client");
            var speaker=go.AddComponent<AudioSource>();
            speaker.playOnAwake=false;
            speaker.loop=true;
            var client=go.AddComponent<FilterTrial>();
            client.speaker=speaker;
            client.low=go.AddComponent<AudioLowPassFilter>();
            client.low.customCutoffCurve=AnimationCurve.Linear(0,.5f,1,.15f);
            client.echo=go.AddComponent<AudioEchoFilter>();
            client.echo.delay=315;
            client.room=go.AddComponent<AudioReverbFilter>();
            client.zone=new GameObject("Courtyard").AddComponent<AudioReverbZone>();
            client.zone.minDistance=5;client.zone.maxDistance=21;
            camera.gameObject.AddComponent<AudioListener>();
        }
        if(label=="batchqueries"){
            var client=new GameObject("Client").AddComponent<CastTrial>();
            for(int i=0;i<3;i++){
                var target=new GameObject(i==0?"Gate":i==1?"Wall":"Beyond");
                target.layer=i==2?9:8;
                target.transform.position=new Vector3(0,0,2+i*3);
                target.AddComponent<BoxCollider>().isTrigger=i==0;
            }
            var triangles=new Mesh{name="Screens"};
            triangles.vertices=new[]{
                new Vector3(-1,-1,1),new Vector3(0,1,1),new Vector3(1,-1,1),
                new Vector3(-1,-1,4),new Vector3(0,1,4),new Vector3(1,-1,4),
                new Vector3(-1,-1,7),new Vector3(0,1,7),new Vector3(1,-1,7)
            };
            triangles.triangles=new[]{6,7,8,0,1,2,3,4,5};
            AssetDatabase.CreateAsset(triangles,assets+"/Screens.asset");
            var net=new GameObject("Net");
            net.layer=10;net.transform.position=new Vector3(5,0,0);
            net.AddComponent<MeshCollider>().sharedMesh=triangles;
        }
        if(label=="savegraph")new GameObject("Client").AddComponent<SaveTrial>();
        if(label=="devices")new GameObject("Client").AddComponent<DeviceLayoutTrial>();
        if(label=="formation"){
            var client=new GameObject("Client").AddComponent<FormationTrial>();
            client.pilots=Enumerable.Range(0,8).Select(i=>{
                var ship=GameObject.CreatePrimitive(PrimitiveType.Cube);
                UnityEngine.Object.DestroyImmediate(ship.GetComponent<Collider>());
                ship.name="Pilot "+i;
                ship.transform.localScale=new Vector3(.32f,.065f,.16f);
                return ship.transform;
            }).ToArray();
        }
        if(label=="valley")new GameObject("Client").AddComponent<ValleyTrial>();
        if(label=="sheetgui")new GameObject("Client").AddComponent<PanelTrial>();
        if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save "+label);
        var dir=Path.Combine(root,label);
        var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
            mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,packageId="dev.polyspecs.tests."+label,
            extension=Path.GetFullPath("Inputs/RigTrace.js"),apiUsageFrame=-1
        });
        File.WriteAllText(Path.Combine(dir,"analysis.json"),Newtonsoft.Json.JsonConvert.SerializeObject(report));
        if(!report.accepted||!report.signatureVerified||report.packageBytes>25000000)
            throw new InvalidOperationException(label+" failed export. See "+dir+"/analysis.json");
        receipts.Add(new{label,report.packageBytes,report.methods,report.sha256});
    }
    var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=scenes,locationPathName=root+"/Rigs.app",target=BuildTarget.StandaloneOSX,
        extraScriptingDefines=new[]{"POLYSPECS_RIG_PLAYER"},options=BuildOptions.StrictMode
    });
    if(result.summary.result!=BuildResult.Succeeded||result.summary.totalErrors!=0)
        throw new InvalidOperationException("Unity reference build failed "+result.summary.result);
    return new{dir=root,receipts};
}finally{
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
    if(!AssetDatabase.DeleteAsset(assets))throw new InvalidOperationException("Failed to remove generated test assets.");
}
