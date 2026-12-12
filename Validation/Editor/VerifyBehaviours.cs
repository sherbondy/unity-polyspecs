// Run in a disposable SampleLab after tools/behaviours.py. Never opens vendor
// projects. References and numeric inputs below are synthetic test fixtures.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Animations;
using PolySpecs;
using PolySpecs.Editor;
using Object=UnityEngine.Object;
using BuildOptions=PolySpecs.Editor.BuildOptions;
if(!Application.dataPath.EndsWith("/SampleLab/Assets")||Application.isPlaying)throw new Exception("Use the isolated SampleLab in Edit Mode.");
if(Enumerable.Range(0,SceneManager.sceneCount).Any(i=>SceneManager.GetSceneAt(i).isDirty))
    throw new Exception("Save all lab scenes first.");
var manifest=JArray.Parse(File.ReadAllText("Inputs/behaviours.lock.json"));
var stamp=Guid.NewGuid().ToString("N");
var dir=Path.GetFullPath("Builds/Behaviour-"+stamp);
Directory.CreateDirectory(dir);
File.WriteAllText("Builds/current-behaviour.txt",dir);
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
GameObject Make(string name,Vector3 p=default)
{
    var obj=new GameObject(name);
    obj.transform.position=p;
    return obj;
}
Rigidbody Body(GameObject obj)
{
    var body=obj.AddComponent<Rigidbody>();
    body.useGravity=false;
    return body;
}
var camera=Make("Camera",new Vector3(0,0,-9));
camera.tag="MainCamera";
camera.AddComponent<Camera>();
camera.AddComponent<PolyVolume>().centimetersPerUnit=20;
var target=Make("Stimulus",new Vector3(.6f,.4f,1.5f)).transform;
target.localScale=Vector3.one*1.25f;
var stimulus=target.gameObject.AddComponent<SampleStimulus>();
var visitor=Make("Visitor",new Vector3(10,0,0));
visitor.AddComponent<BoxCollider>().size=Vector3.one*.2f;
Body(visitor).isKinematic=true;
stimulus.triggerVisitor=visitor.transform;
var lift=Make("Lift",new Vector3(20,0,0));
lift.AddComponent<BoxCollider>().size=Vector3.one*.1f;
stimulus.lift=Body(lift);
var subjects=new List<Transform>{target,visitor.transform,lift.transform};
var entries=new Dictionary<string,Component>();
var extras=new JObject{{"UfoAbductionForce",new JArray("Lift")}};
var root="Assets/BehaviourLab/Run-"+stamp;
AssetDatabase.CreateFolder("Assets/BehaviourLab","Run-"+stamp);
var probeMesh=GameObject.CreatePrimitive(PrimitiveType.Cube);
var cube=probeMesh.GetComponent<MeshFilter>().sharedMesh;
Object.DestroyImmediate(probeMesh);
var material=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
material.color=new Color(.42f,.3f,.88f,1);
AssetDatabase.CreateAsset(material,root+"/Violet.mat");
void Render(GameObject obj)
{
    obj.AddComponent<MeshFilter>().sharedMesh=cube;
    obj.AddComponent<MeshRenderer>().sharedMaterial=material;
}
foreach(var row in manifest)
{
    var type=typeof(SampleStimulus).Assembly.GetType((string)row["type"],true);
    var key=type.Name;
    var go=Make(key,new Vector3(-.35f,.22f,-.62f));
    GameObject receiver=go;
    subjects.Add(go.transform);
    if(key=="FlippyDoor")
    {
        receiver=Make("DoorSensor",new Vector3(10,0,0));
        receiver.AddComponent<BoxCollider>().isTrigger=true;
    }
    if(key=="UfoAbductionForce")
    {
        go.transform.position=new Vector3(20,0,0);
        go.AddComponent<BoxCollider>().isTrigger=true;
    }
    if(type.Namespace=="Gamekit3D"||key=="GenericRotation"||key=="RotationRig")
        go.transform.rotation=Quaternion.Euler(13,30,5);
    bool planar=((string)row["project"]).EndsWith("PhysicsExamples2D");
    if(planar)
    {
        var body=go.AddComponent<Rigidbody2D>();
        body.gravityScale=key=="DynamicGravity"?1f:0f;
        body.mass=1.5f;
        if(key=="Rigidbody2D_AddRelativeForceXY")go.transform.rotation=Quaternion.Euler(0,0,27);
        if(key=="Rigidbody2D_QuadraticDrag")stimulus.dragProbe=body;
        if(key=="DynamicGravity")stimulus.gravityProbe=body;
    }
    var script=receiver.AddComponent(type);
    entries[key]=script;
    void Put(string name,object value)
    {
        var field=type.GetField(name,BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
        if(field==null)throw new Exception(type.FullName+"."+name);
        field.SetValue(script,value);
    }
    switch(key)
    {
        case "RunnerController":
            Put("target",target);
            var animator=go.AddComponent<Animator>();
            var graph=AnimatorController.CreateAnimatorControllerAtPath(root+"/Runner.controller");
            graph.AddParameter("state",AnimatorControllerParameterType.Int);graph.layers[0].stateMachine.AddState("Observe");
            animator.runtimeAnimatorController=graph;animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            break;
        case "ObjectSpin":Put("SpinSpeed",1.4f);Put("Motion",Enum.ToObject(type.GetField("Motion").FieldType,1));break;
        case "BoundaryController":stimulus.boundary=go.transform;Put("target",target);break;
        case "SnapToPixelPerfect":go.transform.SetParent(target,true);break;
        case "BasicCameraFollow":Put("followTarget",target);Put("moveSpeed",1.8f);break;
        case "Done_Mover":Body(go);Put("speed",2.25f);break;
        case "Done_BGScroller":Put("scrollSpeed",1.7f);Put("tileSizeZ",1.135f);break;
        case "GenericRotation":Put("rotationVector",new Vector3(5,25,15));break;
        case "SimpleCameraMotion":break;
        case "Seeker":Put("Direction",new Vector3(.6f,-.2f,.1f));break;
        case "Target":Put("Direction",new Vector3(-.6f,.2f,.1f));break;
        case "PositionRendererSorter":Render(go);Put("offset",4);break;
        case "SkyboxLookAt":case "TransformFollow":Put("target",target);break;
        case "Spinner":Put("speed",42f);Put("axis",new Vector3(1,2,-1));break;
        case "FixedUpdateFollow":Put("toFollow",target);break;
        case "RigidbodyDelayedForce":Body(go);Put("forceToAdd",new Vector3(.25f,-.3f,-.6f));break;
        case "Oscillator":Put("m_Period",1.3f);break;
        case "Rigidbody2D_AddForceXY":case "Rigidbody2D_AddRelativeForceXY":
            Put("forceX",2.7f);Put("forceY",.9f);break;
        case "InitialVelocity":Put("m_Velocity",new Vector2(.2f,1.1f));Put("m_AngularVelocity",64f);break;
        case "Rigidbody2D_VelocityXY":Put("velocityX",-.8f);Put("velocityY",1.6f);break;
        case "DynamicGravity":case "Rigidbody2D_QuadraticDrag":break;
        case "RotationRig":Put("RotationAxis",new Vector3(2,1,0));break;
        case "LookAtRig":Put("LookAtTarget",target);break;
        case "FloatingRig":Put("Amplitude",new Vector3(.2f,.7f,.4f));break;
        case "FlippyDoor":Put("m_Transform",go.transform);break;
        case "UfoAbductionForce":Put("m_Trigger",go.GetComponent<Collider>());Put("m_MinForceMagnitude",2.5f);Put("m_MaxForceMagnitude",5f);break;
        case "KeyboardBatchFollow":
            var follower=Make("Follower",new Vector3(.2f,.1f,0)).transform;
            Put("m_FollowTransform",target);
            Put("m_FollowerTransforms",new[]{go.transform,follower});
            subjects.Add(follower);extras[key]=new JArray("Follower");break;
        case "LazyFollow":Put("m_Target",target);break;
        case "SimpleRotate":Put("XAxisRate",14f);Put("ZAxisRate",-8f);break;
        case "Jiggler":Put("positionJigAmount",new Vector3(.2f,.4f,.6f));Put("rotationJigAmount",new Vector3(5f,26f,35f));break;
        case "FollowObject":Put("target",target);Put("offset",new Vector3(-.1f,.3f,.25f));break;
        case "Parallax":
            var texture=new Texture2D(16,16,TextureFormat.RGBA32,false);
            texture.SetPixels(Enumerable.Repeat(new Color(.37f,.95f,.81f),256).ToArray());texture.Apply();
            var sprite=Sprite.Create(texture,new Rect(0,0,16,16),Vector2.one*.5f,16);
            AssetDatabase.CreateAsset(texture,root+"/Plane.asset");sprite.name="Plane";
            AssetDatabase.AddObjectToAsset(sprite,texture);
            go.AddComponent<SpriteRenderer>().sprite=sprite;Put("m_parallaxEffectSpeed",.707f);break;
        default:throw new NotSupportedException(key);
    }
}
var tracker=Make("Recorder");
tracker.AddComponent<PolyIgnore>();
var recorder=tracker.AddComponent<TrajectoryRecorder>();
recorder.subjects=subjects.ToArray();
recorder.folder=dir;
AssetDatabase.SaveAssets();
if(!EditorSceneManager.SaveScene(scene,root+"/Recorded Motion.unity"))throw new Exception("Cannot save simulation.");
File.WriteAllText(dir+"/supplemental.json",extras.ToString());
var options=new BuildOptions{packageId="dev.polyspecs.tests.motion",extension="Inputs/TrajectoryTrace.js"};
var report=LensBuild.Build(dir+"/Output",options,true);
return new {dir,report.accepted,report.objects,report.scripts,report.methods,report.packageBytes,report.issues};
