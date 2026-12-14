#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Arcade;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    // Brake at successive 20 ms intervals in a fresh copy of the original
    // editable course. Only the motor command changes between trials.
    public sealed class RallyCaptureChecks
    {
        Scene template, lab;

        [Serializable] sealed class Pose
        {
            public Vector2 chassis, front, rear;
            public float angle, speed;
            public bool frontTouch, rearTouch;
            public Pose(DuskRally g)
            {
                chassis=g.chassis.position;
                angle=g.chassis.rotation;
                speed=g.chassis.linearVelocity.x;
                front=g.front.position;
                rear=g.rear.position;
                frontTouch=g.front.IsTouching(g.road);
                rearTouch=g.rear.IsTouching(g.road);
            }
        }

        [Serializable] sealed class Stop
        {
            public int drive, arrival, station;
            public bool inZone;
            public Pose rest;
        }

        [Serializable] sealed class Capture
        {
            public string version=Application.unityVersion;
            public bool instantiated;
            public float dt=Time.fixedDeltaTime;
            public int settle=20, brake=60;
            public Pose[] forward=new Pose[151];
            public Stop[] stops=new Stop[91];
        }

        [UnityTearDown]
        public IEnumerator Close()
        {
            if(lab.isLoaded)yield return SceneManager.UnloadSceneAsync(lab);
            if(template.isLoaded)yield return SceneManager.UnloadSceneAsync(template);
        }

        // Generating a project from the tarballs can assign different local
        // file IDs. Measure the same saved scene as the installed export.
        static string PathToCourse
        {
            get
            {
                if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab")
                    return "Assets/PolySpecs Arcade/Dusk Rally/Dusk Rally.unity";
                var course=File.ReadAllText("Builds/latest-rally-scene.txt").Trim();
                if(!course.StartsWith("Assets/PolySpecs Arcade/Dusk Rally",StringComparison.Ordinal)||
                    !course.EndsWith("/Dusk Rally.unity",StringComparison.Ordinal)||course.Contains("..")||!File.Exists(course))
                    throw new InvalidDataException("Run ConsumerTrials in the private sample lab first.");
                return course;
            }
        }

        [UnityTest] public IEnumerator LoadedCourse() => CaptureBrakes(false);
        [UnityTest] public IEnumerator InstantiatedCourse() => CaptureBrakes(true);

        static DuskRally FindGame(Scene scene) =>
            scene.GetRootGameObjects().Select(o=>o.GetComponent<DuskRally>()).Single(c=>c);

        IEnumerator CaptureBrakes(bool instantiated)
        {
            var data=new Capture{instantiated=instantiated};
            Assert.That(data.dt,Is.EqualTo(.02f).Within(1e-6f));
            var mode=new LoadSceneParameters(LoadSceneMode.Additive,LocalPhysicsMode.Physics2D);
            DuskRally source=null;
            if(instantiated){
                template=EditorSceneManager.LoadSceneInPlayMode(PathToCourse,mode);
                yield return null;
                source=FindGame(template);
                source.gameObject.SetActive(false);
                lab=SceneManager.CreateScene("Rally brake trials",new CreateSceneParameters(LocalPhysicsMode.Physics2D));
            }
            var method=typeof(DuskRally).GetMethod("FixedUpdate",BindingFlags.Instance|BindingFlags.NonPublic);
            for(int trial=0;trial<data.stops.Length;trial++)
            {
                var row=data.stops[trial]=new Stop{drive=trial+60};
                DuskRally game;
                if(instantiated){
                    var copy=Object.Instantiate(source.gameObject);
                    SceneManager.MoveGameObjectToScene(copy,lab);
                    game=copy.GetComponent<DuskRally>();
                    copy.SetActive(true);
                }else{
                    lab=EditorSceneManager.LoadSceneInPlayMode(PathToCourse,mode);
                    yield return null;
                    game=FindGame(lab);
                }
                var world=lab.GetPhysicsScene2D();
                Assert.IsTrue(world.IsValid()&&world!=Physics2D.defaultPhysicsScene);
                game.enabled=false;
                var step=(Action)method.CreateDelegate(typeof(Action),game);
                game.Restart();
                Physics2D.SyncTransforms();
                for(int i=0;i<data.settle;i++)world.Simulate(data.dt);
                game.SetDrive(1);
                bool record=trial==data.stops.Length-1;
                if(record)data.forward[0]=new Pose(game);
                for(int i=1;i<=row.drive;i++){
                    step();
                    world.Simulate(data.dt);
                    if(record)data.forward[i]=new Pose(game);
                }
                row.inZone=game.inZone;
                game.SetDrive(0);
                for(int i=1;i<=data.brake;i++){
                    step();
                    world.Simulate(data.dt);
                    if(game.station==1&&row.arrival==0)row.arrival=i;
                }
                row.station=game.station;
                row.rest=new Pose(game);
                if(instantiated){
                    Object.Destroy(game.gameObject);
                    yield return null;
                }else yield return SceneManager.UnloadSceneAsync(lab);
            }
            var dir=Path.GetFullPath("Builds/Captures");
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir,instantiated?"rally-clone.json":"rally.json"),JsonUtility.ToJson(data));
            Assert.IsTrue(data.stops.Any(r=>r.station==1)&&data.stops.Any(r=>r.station==0));
        }
    }
}
#endif
