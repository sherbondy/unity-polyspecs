using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using Unity.AI.Navigation;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEngine.Playables;
using UnityEngine.Timeline;
using DefaultPlayables;
using PolySpecs.Measurements;
using PolySpecs.Editor;
using Object=UnityEngine.Object;

var previous=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||previous.isDirty||string.IsNullOrEmpty(previous.path)||NavMesh.CalculateTriangulation().indices.Length!=0)
    throw new InvalidOperationException("Use a clean saved scene in SampleLab without other navigation data.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var dir=Path.GetFullPath("Builds/Islands-"+Guid.NewGuid().ToString("N"));
NavMeshData mesh=null,island=null;
TimelineAsset time=null;
NavMeshBuildSource Block(float x,float z,float w,float d,int area=0)=>new NavMeshBuildSource{
    shape=NavMeshBuildSourceShape.Box,area=area,
    transform=Matrix4x4.Translate(new Vector3(x,-.05f,z)),size=new Vector3(w,.1f,d)
};
try{
    var cam=new GameObject("Camera").AddComponent<Camera>();
    cam.tag="MainCamera";cam.transform.position=new Vector3(0,12,0);
    cam.transform.rotation=Quaternion.Euler(90,0,0);
    cam.orthographic=true;cam.orthographicSize=8;
    cam.gameObject.AddComponent<PolySpecs.PolyScreen>();
    var world=new GameObject("Navigation");
    var floor=world.AddComponent<NavMeshSurface>();
    var config=floor.GetBuildSettings();
    var bounds=new Bounds(Vector3.zero,new Vector3(28,8,24));
    mesh=NavMeshBuilder.BuildNavMeshData(config,new List<NavMeshBuildSource>{Block(-4,4,6,5),Block(4,4,6,5)},bounds,Vector3.zero,Quaternion.identity);
    island=NavMeshBuilder.BuildNavMeshData(config,new List<NavMeshBuildSource>{Block(0,0,4,3)},bounds,Vector3.zero,Quaternion.identity);
    if(!mesh||!island)throw new InvalidOperationException("Bake failed");
    floor.navMeshData=mesh;floor.AddData();
    var ground=world.AddComponent<BoxCollider>();
    ground.center=new Vector3(0,-.1f,4);ground.size=new Vector3(16,.2f,5);
    var crossing=new GameObject("Link").AddComponent<NavMeshLink>();
    crossing.startPoint=new Vector3(-2.2f,0,3.3f);crossing.endPoint=new Vector3(2.2f,0,3.3f);
    crossing.bidirectional=true;crossing.area=2;crossing.width=0;
    var instance=new GameObject("Tracked region");
    instance.SetActive(false);
    var prefab=instance.AddComponent<NavMeshPrefabInstance>();
    prefab.navMeshData=island;
    instance.SetActive(true);
    prefab.followTransform=true;
    NavMeshAgent Walker(string name,float x,float z)
    {
        var actor=new GameObject(name);
        actor.transform.position=new Vector3(x,.08f,z);
        var move=actor.AddComponent<NavMeshAgent>();
        move.acceleration=22;
        move.speed=4;
        move.obstacleAvoidanceType=ObstacleAvoidanceType.NoObstacleAvoidance;
        return move;
    }
    var first=Walker("Click",-5,3.3f);
    var second=Walker("Timeline agent",2.3f,5f);
    var third=Walker("Roaming",-.8f,0);
    first.gameObject.AddComponent<ClickToMove>();
    first.gameObject.AddComponent<AgentLinkMover>().m_Method=OffMeshLinkMoveMethod.Parabola;
    third.gameObject.AddComponent<RandomWalk>().m_Range=.15f;
    var host=new GameObject("Probe");
    var probe=host.AddComponent<NavExampleDriver>();
    probe.click=first;probe.guest=second;probe.roaming=third;probe.island=prefab;
    var director=host.AddComponent<PlayableDirector>();
    time=ScriptableObject.CreateInstance<TimelineAsset>();
    var track=time.CreateTrack<NavMeshAgentControlTrack>(null,"Appointment");
    var clip=track.CreateClip<NavMeshAgentControlClip>();
    clip.start=0;clip.duration=3;
    ((NavMeshAgentControlClip)clip.asset).destination=new ExposedReference<Transform>{exposedName="Station"};
    var station=new GameObject("Station").transform;station.position=new Vector3(5.4f,.1f,5);
    director.playOnAwake=false;director.playableAsset=time;director.timeUpdateMode=DirectorUpdateMode.Manual;
    director.SetGenericBinding(track,second);
    director.SetReferenceValue("Station",station);
    probe.timeline=director;
    var trace=Path.GetFullPath("Inputs/IslandsTrace.js");
    var opts=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.tests.islands",includeAudio=false,extension=trace};
    var report=LensBuild.Build(dir,opts);
    if(!report.accepted||!report.signatureVerified)return new{dir,report.Failed,report.issues};
    File.WriteAllText("Builds/latest-islands.txt",dir);
    return new{dir,report.accepted,report.packageBytes,report.methods,report.issues};
}finally{
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene,true);
    if(mesh)Object.DestroyImmediate(mesh);
    if(island)Object.DestroyImmediate(island);
    if(time)Object.DestroyImmediate(time);
}
