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
    // Run separately from the interactive tests. Let Unity dispatch genuine
    // OnCollisionEnter messages, while stepping one fresh crane at a time.
    public sealed class PortCaptureChecks
    {
        Scene template,lab;
        [Serializable] sealed class Row
        {
            public int step,contact,score;
            public float hint;
            public bool aligned;
            public Vector2 launch,arrival;
            public float angle,finalAngle;
        }
        [Serializable] sealed class Capture
        {
            public string version=Application.unityVersion;
            public bool instantiated;
            public float dt=Time.fixedDeltaTime;
            public Row[] rows=new Row[240];
        }

        [UnityTearDown]
        public IEnumerator Close()
        {
            if(lab.isLoaded)yield return SceneManager.UnloadSceneAsync(lab);
            if(template.isLoaded)yield return SceneManager.UnloadSceneAsync(template);
        }

        static Action Call(PortShift game,string method)
        {
            return (Action)typeof(PortShift).GetMethod(method,BindingFlags.Instance|BindingFlags.NonPublic).CreateDelegate(typeof(Action),game);
        }

        [UnityTest] public IEnumerator TimedReleases()=>CaptureReleases(true);
        [UnityTest] public IEnumerator LoadedCourse()=>CaptureReleases(false);

        static PortShift Find(Scene scene)=>scene.GetRootGameObjects()
            .Select(o=>o.GetComponent<PortShift>()).Single(c=>c);

        IEnumerator CaptureReleases(bool instantiated)
        {
            var course=new CourseCapture("port","Port Shift");
            var result=new Capture{instantiated=instantiated};
            Assert.That(result.dt,Is.EqualTo(.02f).Within(1e-6f));
            var mode=new LoadSceneParameters(LoadSceneMode.Additive,LocalPhysicsMode.Physics3D);
            PortShift source=null;
            if(instantiated){
                template=EditorSceneManager.LoadSceneInPlayMode(course.scene,mode);
                yield return null;
                source=Find(template);
                source.gameObject.SetActive(false);
                // The source's Start may already have made its transient latch.
                foreach(var joint in source.cargo.GetComponents<FixedJoint>())Object.Destroy(joint);
                yield return null;
                lab=SceneManager.CreateScene("Port release trials",new CreateSceneParameters(LocalPhysicsMode.Physics3D));
            }
            for(int trial=0;trial<result.rows.Length;trial++){
                var row=result.rows[trial]=new Row{step=trial+5};
                GameObject go;
                if(instantiated){
                    go=Object.Instantiate(source.gameObject);
                    SceneManager.MoveGameObjectToScene(go,lab);
                }else{
                    lab=EditorSceneManager.LoadSceneInPlayMode(course.scene,mode);
                    yield return null;
                    go=Find(lab).gameObject;
                }
                var physics=lab.GetPhysicsScene();
                Assert.IsTrue(physics.IsValid()&&physics!=Physics.defaultPhysicsScene);
                var game=go.GetComponent<PortShift>();
                // Drive the actual game script below. Prevent double ticks and
                // avoid registering an extra XR rig or rendering the batches.
                foreach(var behaviour in go.GetComponentsInChildren<MonoBehaviour>(true))
                    if(!(behaviour is PortCargo))behaviour.enabled=false;
                foreach(var r in go.GetComponentsInChildren<Renderer>(true))r.enabled=false;
                game.output.mute=true;
                go.SetActive(true);
                game.Restart();
                var step=Call(game,"FixedUpdate");
                var present=Call(game,"Update");
                Physics.SyncTransforms();
                for(int i=0;i<row.step;i++){
                    step();
                    physics.Simulate(result.dt);
                }
                present();
                row.hint=game.guide.localPosition.x;
                row.aligned=game.aligned;
                row.launch=game.cargo.position;
                row.angle=game.cargo.rotation.eulerAngles.z;
                game.Drop();
                yield return null; // flush Destroy(latch) before the next simulation
                Assert.IsFalse(game.cargo.GetComponent<FixedJoint>());
                while(game.falling&&row.contact<48){
                    step();
                    if(!game.falling)break;
                    physics.Simulate(result.dt);
                    row.contact++;
                    // Measure the last simulated pose, before FixedUpdate
                    // deactivates a successful delivery. An inactive body can
                    // report a zero position and identity rotation in 6.7.
                    Assert.IsTrue(game.cargo.gameObject.activeInHierarchy);
                    row.arrival=game.cargo.position;
                    row.finalAngle=game.cargo.rotation.eulerAngles.z;
                }
                Assert.Greater(row.contact,0);
                Assert.Greater(row.arrival.sqrMagnitude,0);
                row.score=game.count;
                Assert.IsFalse(game.falling);
                Assert.AreEqual(1,game.attempts);
                if(instantiated){
                    Object.Destroy(go);
                    yield return null;
                }else yield return SceneManager.UnloadSceneAsync(lab);
            }
            course.Write(instantiated?"port-clone.json":"port.json",result);
            Assert.IsTrue(result.rows.Any(r=>r.score==1)&&result.rows.Any(r=>r.score==0));
        }
    }
}
#endif
