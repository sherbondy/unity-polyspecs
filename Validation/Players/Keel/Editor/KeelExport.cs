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
    !Application.dataPath.EndsWith("/.work/Unity67/Keel/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Keel project.");
var lastPath = last.path;
const string source = "Assets/KeelClient.unity";
const string client="Keel";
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
    cam.orthographicSize=9f;
    cam.transform.position=new Vector3(0,3,-40);
    cam.clearFlags=CameraClearFlags.SolidColor;
    cam.backgroundColor=new Color(.02f,.06f,.1f);
    var game=new GameObject("Client").AddComponent<KeelTrial>();
    void Paint(Collider2D shape, PrimitiveType primitive, Vector2 size)
    {
        var visual=GameObject.CreatePrimitive(primitive);
        UnityEngine.Object.DestroyImmediate(visual.GetComponent<Collider>());
        visual.transform.SetParent(shape.transform,false);
        visual.transform.localPosition=shape.offset;
        visual.transform.localScale=new Vector3(size.x,size.y,.2f);
    }
    Rigidbody2D Body(string label,float x,float y,RigidbodyType2D type)
    {
        var obj=new GameObject(label);
        obj.transform.position=new Vector3(x,y,0);
        var body=obj.AddComponent<Rigidbody2D>();
        body.bodyType=type;
        body.gravityScale=0;
        return body;
    }
    BoxCollider2D Track(string label,Vector2 at,Vector2 size,float angle,int layer)
    {
        var obj=new GameObject(label);
        obj.layer=layer;
        obj.transform.position=at;
        obj.transform.rotation=Quaternion.Euler(0,0,angle);
        var track=obj.AddComponent<BoxCollider2D>();
        track.size=size;
        Paint(track,PrimitiveType.Cube,size);
        return track;
    }
    game.cargo=Body("Cargo",-11,8,RigidbodyType2D.Dynamic);
    var bin=game.cargo.gameObject.AddComponent<BoxCollider2D>();
    bin.size=new Vector2(.6f,1.5f);
    bin.offset=new Vector2(.12f,.08f);
    bin.density=2.5f;
    Paint(bin,PrimitiveType.Cube,bin.size);

    game.slider=Body("Slider",0,4,RigidbodyType2D.Kinematic);
    var foot=game.slider.gameObject.AddComponent<CircleCollider2D>();
    foot.radius=.5f;
    game.circle=foot;
    Paint(foot,PrimitiveType.Sphere,Vector2.one);
    var sensor=game.slider.gameObject.AddComponent<CircleCollider2D>();
    sensor.radius=.15f;
    sensor.offset=new Vector2(.85f,.25f);
    sensor.isTrigger=true;
    game.sensor=sensor;
    game.ramp=Track("Ramp",Vector2.zero,new Vector2(7,.5f),25,8);
    game.ramp.gameObject.AddComponent<Rigidbody2D>().bodyType=RigidbodyType2D.Static;
    game.gate=Track("Gate",new Vector2(3.5f,2),new Vector2(.3f,6),0,9);

    game.passenger=Body("Passenger",10,1.1f,RigidbodyType2D.Dynamic);
    game.passenger.gravityScale=1f;
    var passenger=game.passenger.gameObject.AddComponent<CircleCollider2D>();
    passenger.radius=.5f;
    Paint(passenger,PrimitiveType.Sphere,Vector2.one);
    game.floor=Track("Deck",new Vector2(10,0),new Vector2(6,1),0,10);
    game.racks=new Rigidbody2D[12];
    for(int i=0;i<game.racks.Length;i++)
    {
        var rack=game.racks[i]=Body("Rack "+i,-70+10*i,-30,RigidbodyType2D.Dynamic);
        Transform group=null;
        for(int j=0;j<4;j++)
        {
            if(i%3==0)group=rack.transform;
            else if(j%(i%3)==0)
            {
                group=new GameObject("Panel "+j).transform;
                group.SetParent(rack.transform,false);
                group.localPosition=new Vector3(0,j*.25f,0);
            }
            var pad=group.gameObject.AddComponent<BoxCollider2D>();
            pad.offset=new Vector2(j,0);
            pad.size=new Vector2(.5f,.75f);
            pad.isTrigger=j==i/3;
            if(i==0&&j==1)game.panel=pad;
        }
    }
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/KeelTrace.js"), apiUsageFrame = -1
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_KEEL_PLAYER" },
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
