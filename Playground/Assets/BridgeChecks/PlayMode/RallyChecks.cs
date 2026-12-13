#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using NUnit.Framework;
using PolySpecs.Arcade;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Checks
{
    public sealed class RallyChecks
    {
        const string Record="rally.tenths";
        Scene scene;
        DuskRally game;
        int original;
        bool existed;
        float scale;

        [UnitySetUp]
        public IEnumerator Open()
        {
            existed=PlayerPrefs.HasKey(Record);
            original=PlayerPrefs.GetInt(Record);
            PlayerPrefs.DeleteKey(Record);
            scale=Time.timeScale;
            Time.timeScale=2;
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Dusk Rally/Dusk Rally.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            game=scene.GetRootGameObjects().Select(o=>o.GetComponent<DuskRally>()).Single(c=>c);
        }

        [UnityTearDown]
        public IEnumerator Close()
        {
            Time.timeScale=scale;
            if(existed)PlayerPrefs.SetInt(Record,original);
            else PlayerPrefs.DeleteKey(Record);
            SpatialInput.Reset();
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }

        [UnityTest]
        public IEnumerator CloneKeepsLiveSettingsWithFreshMassAndWheelLinks()
        {
            var body=game.chassis;
            body.linearVelocity=new Vector2(1,2);
            body.angularVelocity=31;
            body.centerOfMass=new Vector2(.03f,.06f);
            body.mass=1.375f;
            body.inertia=.044f;
            body.linearDamping=.31f;
            game.SetDrive(-1);
            var rig=body.transform.parent;
            var duplicate=Object.Instantiate(rig,rig.parent);
            var copy=duplicate.GetComponentInChildren<Rigidbody2D>();
            Assert.Zero(copy.linearVelocity.sqrMagnitude);
            Assert.Zero(copy.angularVelocity);
            Assert.AreEqual(1.375f,copy.mass);
            Assert.AreEqual(.31f,copy.linearDamping);
            Assert.That(copy.inertia,Is.EqualTo(.1888924f).Within(.00001f));
            Assert.That(copy.centerOfMass.y,Is.EqualTo(.015f).Within(.00001f));
            var motors=copy.GetComponents<WheelJoint2D>();
            Assert.AreEqual(2,motors.Length);
            foreach(var joint in motors){
                Assert.That(joint.motor.motorSpeed,Is.EqualTo(316.8f).Within(.0001f));
                Assert.AreSame(duplicate,joint.connectedBody.transform.parent);
            }
            Object.Destroy(duplicate.gameObject);
            yield return null;
        }

        [UnityTest]
        public IEnumerator DrivePastFirstStopReverseParkAndRestart()
        {
            Assert.AreSame(game.front,game.frontAxle.connectedBody);
            Assert.AreSame(game.rear,game.rearAxle.connectedBody);
            Assert.AreEqual(0,game.station);
            Assert.AreEqual(0,game.direction);
            game.SetDrive(1);
            bool passed=false,reversing=false;
            int stopped=-1;
            float start=Time.time;
            var wait=new WaitForFixedUpdate();
            while(!game.finished&&Time.time-start<23)
            {
                yield return wait;
                if(game.finished)break;
                float dx=game.chassis.position.x-game.stops[game.station].position.x;
                if(!passed&&dx>.9f){
                    Assert.AreEqual(0,game.station);
                    Assert.AreEqual("Reverse to the marker",game.prompt.text);
                    game.SetDrive(-1);
                    passed=true;
                }
                else if(passed&&game.direction==-1&&dx<.1f){
                    Assert.Less(game.chassis.linearVelocity.x,0);
                    reversing=true;
                    game.SetDrive(0);
                    stopped=0;
                }
                else if(game.station>0&&game.direction==1&&dx>-.16f){
                    game.SetDrive(0);
                    stopped=game.station;
                }
                else if(game.station>0&&game.direction==0&&game.station>stopped){
                    Assert.IsTrue(game.stamps[stopped].activeSelf);
                    Assert.IsTrue(game.lamps[game.station].activeSelf);
                    game.SetDrive(1);
                }
            }
            Assert.IsTrue(passed&&reversing&&game.finished,
                "gear="+game.direction+" stops="+game.station+" chassis="+game.chassis.position);
            Assert.AreEqual(3,game.station);
            Assert.Greater(game.best,0);
            Assert.AreEqual("Again",game.driveLabel.text);
            Assert.AreEqual(game.best,PlayerPrefs.GetInt(Record));
            game.Restart();
            yield return wait;
            Assert.AreEqual(0,game.station);
            Assert.AreEqual(0,game.direction);
            Assert.IsTrue(game.modeLights[1].activeSelf&&game.lamps[0].activeSelf);
            Assert.That(game.chassis.position.x,Is.EqualTo(game.home.x).Within(.025f));
            Assert.AreEqual(game.best,PlayerPrefs.GetInt(Record));
        }
    }
}
#endif
