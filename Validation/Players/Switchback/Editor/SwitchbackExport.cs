using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Switchback/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Switchback project.");
var lastPath = last.path;
const string source = "Assets/SwitchbackClient.unity";
const string client="Switchback";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var cam=new GameObject("Main Camera").AddComponent<Camera>();
    cam.tag="MainCamera";
    cam.orthographic=true;
    cam.orthographicSize=26f;
    cam.transform.position=new Vector3(-20,0,-40);
    cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.02f,.06f,.1f);
    var game=new GameObject("Client").AddComponent<SwitchbackTrial>();
    game.lanes=new GameObject("Lanes");
    var rows=new System.Collections.Generic.List<Rigidbody2D>();
    GameObject Shape(string name,Vector2 anchor,Vector2 size,PrimitiveType shape){
        var go=GameObject.CreatePrimitive(shape);
        go.name=name;
        go.transform.SetParent(game.lanes.transform,false);
        go.transform.position=anchor;
        UnityEngine.Object.DestroyImmediate(go.GetComponent<Collider>());
        var child=new GameObject(name+" pivot");
        child.transform.SetParent(game.lanes.transform,false);
        child.transform.position=anchor;
        go.transform.SetParent(child.transform,false);
        go.transform.localPosition=Vector3.zero;
        go.transform.localScale=new Vector3(size.x,size.y,.15f);
        return child;
    }
    Rigidbody2D Lane(string label,float x,float y,float rotation=0,RigidbodyType2D type=RigidbodyType2D.Dynamic){
        var obj=Shape(label,new Vector2(x,y),Vector2.one,PrimitiveType.Sphere);
        obj.transform.rotation=Quaternion.Euler(0,0,rotation);
        var component=obj.AddComponent<Rigidbody2D>();
        component.bodyType=type;
        component.gravityScale=0;
        var collider=obj.AddComponent<CircleCollider2D>();
        collider.radius=.5f;
        rows.Add(component);
        return component;
    }
    void Platform(float x,float y,float rotation){
        var size=new Vector2(8,.5f);
        var obj=Shape("Track",new Vector2(x,y),size,PrimitiveType.Cube);
        obj.transform.rotation=Quaternion.Euler(0,0,rotation);
        obj.AddComponent<BoxCollider2D>().size=size;
    }
    foreach(var kind in new[]{RigidbodyType2D.Dynamic,RigidbodyType2D.Kinematic,RigidbodyType2D.Static}){
        var body=Lane("Orbit "+kind,-15+10*(int)kind,17,0,kind);
        body.gameObject.AddComponent<Rigidbody2D_SlideAllBodyTypes>().BodyType=kind;
    }
    var slip=Lane("Slide on gravity",-16,10,0,RigidbodyType2D.Kinematic);
    var gravity=slip.gameObject.AddComponent<Rigidbody2D_SlideGravitySlip>();
    gravity.Gravity=new Vector2(0,-3);
    gravity.SlipAngle=12f;
    Platform(-16,8,24);
    var grip=Lane("Hold on gravity",-5,10,0,RigidbodyType2D.Kinematic);
    grip.gameObject.AddComponent<Rigidbody2D_SlideGravityNoSlip>().Gravity=gravity.Gravity;
    Platform(-5,8,24);
    var anchor=Lane("Anchor",5,10,0,RigidbodyType2D.Kinematic);
    anchor.gameObject.AddComponent<Rigidbody2D_SlideSurfaceAnchor>().SurfaceAnchor=Vector2.down*1.6f;
    Platform(5,8,-16);
    foreach(float angle in new[]{15f,55f}){
        float x=angle<30?-16:-5;
        var ride=Lane("Traverse "+angle,x-1,2,0,RigidbodyType2D.Kinematic);
        var motion=ride.gameObject.AddComponent<Rigidbody2D_SlideMoveSlideAngle>();
        motion.SlideAngle=angle;
        motion.Speed=2.6f;
        Platform(x,0,30);
    }
    var force=Lane("Global",-20,-8,31).gameObject.AddComponent<Rigidbody2D_AddForceXY>();
    force.forceX=3;force.forceY=1;
    var local=Lane("Relative",-10,-8,31).gameObject.AddComponent<Rigidbody2D_AddRelativeForceXY>();
    local.forceX=3;local.forceY=1;
    var move=Lane("Platform",-50,0,0,RigidbodyType2D.Kinematic).gameObject.AddComponent<Rigidbody2D_MovePositionAndRotation>();
    move.Mode=Rigidbody2D_MovePositionAndRotation.MoveMode.MovePositionAndRotation;
    move.PositionSpeed=10;
    var kick=Lane("Launch",-12,-17).gameObject.AddComponent<Rigidbody2D_TotalForceTorque>();
    kick.Force=new Vector2(87f,-33f);
    kick.Torque=6;
    kick.SetTotalForce=kick.SetTotalTorque=true;
    var drag=Lane("Braking",-20,-17).gameObject;
    drag.AddComponent<Rigidbody2D_QuadraticDrag>().DragCoefficient=.65f;
    drag.AddComponent<Rigidbody2D_TotalForceTorque>().Force=new Vector2(200f,40f);
    var drive=Lane("Speed",1,-8).gameObject.AddComponent<Rigidbody2D_VelocityXY>();
    drive.velocityX=3;drive.velocityY=-1;
    game.movers=rows.ToArray();
    game.lanes.SetActive(false);
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/SwitchbackTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_SWITCHBACK_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        issues = report.issues.Select(i => i.code).ToArray() };
}
finally
{
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
