// Copy StepsTrial.cs to Assets and StepsTrace.js to AgentScripts in a disposable URP project.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using PolySpecs.Editor;
using BuildOptions = PolySpecs.Editor.BuildOptions;
using Object = UnityEngine.Object;

var previous = SceneManager.GetActiveScene();
if (!Application.isBatchMode || previous.isDirty || previous.rootCount > 0 ||
    SceneManager.sceneCount != 1 || Application.isPlaying ||
    EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, empty batch project.");

var dir = Path.GetFullPath("Builds/Steps-" + Guid.NewGuid().ToString("N"));
var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);

bool sync=Physics.autoSyncTransforms;
try
{
    var cam = new GameObject("Main").AddComponent<Camera>();
    cam.tag = "MainCamera";
    var marker = new GameObject("Trigger").AddComponent<StepsTrial>();


    var surface=GameObject.CreatePrimitive(PrimitiveType.Cube);
    var mesh=surface.GetComponent<MeshFilter>().sharedMesh;
    Object.DestroyImmediate(surface);
    var walkers = new List<CharacterController>();
    var counts = new List<int>();
    var moves = new List<Vector3>();
    var expected = new List<Vector3>();
    int batch=0;
    void TryStep(float height,float stride,bool triangles,bool ramp=false,bool ceiling=false,bool airborne=false,float offset=.3f)
    {
        // Offset the test lanes to prevent stale pairs and geometric overlap.
        Vector3 mark=new Vector3(batch++*8,0,0);
        void Block(string name,Vector3 p,Vector3 size,float tilt=0f)
        {
            var go=new GameObject(name);
            go.transform.position=mark+p;
            go.transform.localScale=size;
            go.transform.rotation=Quaternion.Euler(-tilt,0,0);
            if(triangles && name!="Floor")go.AddComponent<MeshCollider>().sharedMesh=mesh;
            else go.AddComponent<BoxCollider>();
        }
        Block("Floor",new Vector3(0,-.5f,1),new Vector3(5,1,24));
        if(ramp){
            var q=Quaternion.Euler(-height,0,0);
            Block("Ramp",new Vector3(0,0,1)+q*new Vector3(0,-.3f,4),new Vector3(5,.6f,8),height);
        } else Block("Step",new Vector3(0,height*.5f,4),new Vector3(5,height,6));
        if(ceiling)Block("Roof",new Vector3(0,2.45f,1.5f),new Vector3(5,1,7));
        var actor=new GameObject("Walker");
        actor.transform.position=mark+Vector3.up*(airborne ? .36f : 0);
        CharacterController Walker()
        {
            var c=actor.AddComponent<CharacterController>();
            c.radius=.4f;c.height=1.8f;c.center=new Vector3(0,.901f,0);
            c.skinWidth=.001f;c.minMoveDistance=.01f;c.slopeLimit=45;c.stepOffset=offset;
            return c;
        }
        var c=Walker();
        Physics.SyncTransforms();

        var start = actor.transform.position;
        int frames = Mathf.CeilToInt(2.4f/stride);
        var displacement = new Vector3(0, airborne ? 0 : -.022f, stride);
        for (int i = 0; i < frames; i++)
        {
            var flags = c.Move(displacement);
            var p = actor.transform.position;
            expected.Add(new Vector3(p.z, p.y, (int)flags));
        }
        Object.DestroyImmediate(c);
        actor.transform.position = start;
        c = Walker();
        Physics.SyncTransforms();
        counts.Add(frames);
        moves.Add(displacement);
        walkers.Add(c);
    }
    foreach(bool tri in new[]{false,true}){
        foreach(var h in new[]{.05f,.12f,.18f,.25f,.3f,.32f,.4f,.55f,.68f})
            TryStep(h,.1f,tri);
        foreach(var angle in new[]{22f,38f,46f,64f})
            TryStep(angle,.1f,tri,true);
        TryStep(.2f,.1f,tri,false,true);
        TryStep(.6f,.1f,tri,false,false,true);
        TryStep(.18f,.1f,tri,false,false,false,0);
        foreach(float delta in new[]{.024f,.06f,.16f,.235f}){
            TryStep(.22f,delta,tri);
            TryStep(.31f,delta,tri);
            TryStep(38f,delta,tri,true);
        }
    }
    foreach(bool tri in new[]{false,true})
        foreach (float stride in new[]{.4f,.5f,.8f,1.5f})
            foreach (float angle in new[]{20f,38f,44f,48f})
                TryStep(angle,stride,tri,true);
    marker.probes = new CharacterController[8];
    marker.posts = new Collider[8];
    for (int i = 0; i < marker.probes.Length; i++)
    {
        var origin = new Vector3(-8 * (i + 1), 0, 0);
        var post = new GameObject("Post");
        post.layer = 15;
        post.transform.position = origin + new Vector3(0, 1, 1.5f);
        var wall = post.AddComponent<BoxCollider>();
        wall.size = new Vector3(5, 5, 1);
        marker.posts[i] = wall;
        var player = new GameObject("Probe");
        player.layer = 11;
        player.transform.position = origin;
        var c = marker.probes[i] = player.AddComponent<CharacterController>();
        c.radius = .4f;
        c.height = 1.8f;
        c.center = Vector3.up * .901f;
        c.skinWidth = .001f;
    }
    marker.walkers = walkers.ToArray();
    marker.moves = moves.ToArray();
    marker.counts = counts.ToArray();
    marker.expected = expected.ToArray();
    Physics.SyncTransforms();

    var options = new BuildOptions
    {
        packageId = "dev.polyspecs.tests.steps",
        extension = Path.GetFullPath("AgentScripts/StepsTrace.js"),
        includeAudio = false
    };
    var report = LensBuild.Build(dir, options);
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.issues };
    try { for (int i = 0; i < walkers.Count; i++) marker.Evaluate(); }
    catch (Exception ex) { return new { dir, marker.checks, error=ex.ToString() }; }
    File.WriteAllText(dir + "/reference.json",
        Newtonsoft.Json.JsonConvert.SerializeObject(new { marker.checks, marker.summary }));
    File.WriteAllText("Builds/latest-steps.txt", dir);
    return new { dir, report.methods, report.packageBytes, report.signatureVerified, marker.checks, marker.summary, marker.worst };
}
finally
{
    Physics.autoSyncTransforms=sync;
    SceneManager.SetActiveScene(previous);
    EditorSceneManager.CloseScene(scene, true);

}
