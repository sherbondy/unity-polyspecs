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

        [Serializable] sealed class CaptureSource
        {
            public string courseSha256,packageSha256,captureSha256;
        }

        static string Fingerprint(string path)
        {
            using(var file=File.OpenRead(path))
            using(var digest=System.Security.Cryptography.SHA256.Create())
                return BitConverter.ToString(digest.ComputeHash(file)).Replace("-","").ToLowerInvariant();
        }

        // A newly generated scene can have the same name yet a different
        // contact order. Bind each measurement to the exact installed export.
        static CaptureSource InstalledSource()
        {
            if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab")return null;
            var root=Path.GetFullPath(File.ReadAllText("Builds/latest-consumer.txt").Trim());
            var key=Path.GetFileName(root);
            if(Path.GetDirectoryName(root)!=Path.GetFullPath("Builds")||
               !key.StartsWith("Consumer-",StringComparison.Ordinal)||!Guid.TryParseExact(key.Substring(9),"N",out _))
                throw new InvalidDataException("Expected a local ConsumerTrials export.");
            var package=Path.Combine(root,"kit-rally","PolySpecs.spk");
            var course=PathToCourse;
            if(File.GetLastWriteTimeUtc(course)>File.GetLastWriteTimeUtc(package))
                throw new InvalidDataException("The course changed after export. Run ConsumerTrials again.");
            return new CaptureSource{courseSha256=Fingerprint(course),packageSha256=Fingerprint(package)};
        }

        [UnityTest] public IEnumerator LoadedCourse() => CaptureBrakes(false);
        [UnityTest] public IEnumerator InstantiatedCourse() => CaptureBrakes(true);

        static DuskRally FindGame(Scene scene) =>
            scene.GetRootGameObjects().Select(o=>o.GetComponent<DuskRally>()).Single(c=>c);

        // Reproduce the last-brake decision at 24 Hz. Until step 576 the
        // two input tapes are identical. Capture one full lap per decision
        // with the normal fixed update and Unity's isolated physics scene.
        [Serializable] sealed class Course
        {
            public string version=Application.unityVersion;
            public float dt=Time.fixedDeltaTime;
            public int[] controls={19,157,298,332,434,471,576};
            public int[] gears={1,-1,0,1,0,1,0};
            public int[] stations=new int[3];
            public int tenths;
            public Pose[] poses=new Pose[624];
        }

        [UnityTest]
        public IEnumerator CompleteLaps()
        {
            const string key="rally.tenths";
            var prior=PlayerPrefs.GetInt(key,0);
            bool hadValue=PlayerPrefs.HasKey(key);
            var mode=new LoadSceneParameters(LoadSceneMode.Additive,LocalPhysicsMode.Physics2D);
            var method=typeof(DuskRally).GetMethod("FixedUpdate",BindingFlags.Instance|BindingFlags.NonPublic);
            try{
                foreach(int brake in new[]{576,578}){
                    var data=new Course();
                    data.controls[6]=brake;
                    lab=EditorSceneManager.LoadSceneInPlayMode(PathToCourse,mode);
                    yield return null;
                    var game=FindGame(lab);
                    var world=lab.GetPhysicsScene2D();
                    Assert.IsTrue(world.IsValid()&&world!=Physics2D.defaultPhysicsScene);
                    game.enabled=false;
                    var step=(Action)method.CreateDelegate(typeof(Action),game);
                    game.Restart();
                    game.best=0;
                    Physics2D.SyncTransforms();
                    int index=0;
                    for(int i=0;i<data.poses.Length;i++){
                        if(index<data.controls.Length&&data.controls[index]==i)game.SetDrive(data.gears[index++]);
                        int at=game.station;
                        step();
                        Assert.IsTrue(world.Simulate(data.dt));
                        if(at!=game.station)data.stations[at]=i+1;
                        data.poses[i]=new Pose(game);
                    }
                    data.tenths=game.best;
                    var dir=Path.GetFullPath("Builds/Captures");
                    Directory.CreateDirectory(dir);
                    File.WriteAllText(Path.Combine(dir,"lap-"+brake+".json"),JsonUtility.ToJson(data));
                    Assert.AreEqual(7,index);
                    Assert.IsTrue(game.finished&&game.station==3&&data.tenths>0);
                    yield return SceneManager.UnloadSceneAsync(lab);
                }
            }finally{
                if(hadValue)PlayerPrefs.SetInt(key,prior);
                else PlayerPrefs.DeleteKey(key);
            }
        }

        IEnumerator CaptureBrakes(bool instantiated)
        {
            var input=InstalledSource();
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
            var path=Path.Combine(dir,instantiated?"rally-clone.json":"rally.json");
            File.WriteAllText(path,JsonUtility.ToJson(data));
            if(input!=null){
                input.captureSha256=Fingerprint(path);
                File.WriteAllText(path+".source",JsonUtility.ToJson(input));
            }
            Assert.IsTrue(data.stops.Any(r=>r.station==1)&&data.stops.Any(r=>r.station==0));
        }
    }
}
#endif
