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
    public sealed class PortChecks
    {
        Scene scene;
        PortShift crane;

        [UnitySetUp]
        public IEnumerator Open()
        {
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode("Assets/PolySpecs Arcade/Port Shift/Port Shift.unity",
                new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            crane=scene.GetRootGameObjects().Select(o=>o.GetComponent<PortShift>()).First(c=>c);
        }

        [UnityTearDown]
        public IEnumerator Close()
        {
            SpatialInput.Reset();
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }

        [UnityTest]
        public IEnumerator SameStepDockContactsScoreOnceInEitherOrder()
        {
            for(int pass=0;pass<3;pass++){
                crane.Restart();
                crane.Drop();
                crane.cargo.position=crane.docks[0].transform.position+Vector3.up*.21f+Vector3.right*(pass==2 ? .111f : .095f);
                crane.SendMessage("Arrived",crane.docks[pass%2]);
                crane.SendMessage("Arrived",crane.docks[1-pass%2]);
                crane.SendMessage("Arrived",crane.docks[0]);
                Assert.IsTrue(crane.falling);
                yield return new WaitForFixedUpdate();
                Assert.IsFalse(crane.falling);
                Assert.AreEqual(pass==2?0:1,crane.count);
                yield return null;
            }
        }

        [UnityTest]
        public IEnumerator DropMissRecoverAndDeliverThreeLoads()
        {
            Assert.AreEqual(crane.trolley,crane.hinge.connectedBody);
            Assert.AreEqual(crane.pendant,crane.cargo.GetComponent<FixedJoint>().connectedBody);
            crane.Drop();
            crane.Drop();
            Assert.AreEqual(1,crane.attempts);
            yield return new WaitForSeconds(1.65f);
            Assert.AreEqual(0,crane.count);
            Assert.IsTrue(crane.cargo.GetComponent<FixedJoint>());
            float start=Time.time;
            while(!crane.complete&&Time.time-start<20f){
                if(crane.aligned&&!crane.falling&&crane.guide.gameObject.activeInHierarchy){
                    int dock=crane.count==0?0:crane.count==1?2:1;
                    if(Mathf.Abs(crane.guide.position.x-crane.docks[dock].transform.position.x)<.05f){
                        Assert.AreSame(crane.ready,crane.arrow.sharedMaterial);
                        crane.Drop();
                    }
                }
                yield return null;
            }
            Assert.IsTrue(crane.complete,"Delivered "+crane.count+" in "+crane.attempts+" attempts");
            Assert.AreEqual(3,crane.count);
            Assert.IsTrue(crane.delivered.All(o=>o.activeSelf));
            Assert.IsFalse(crane.cargo.gameObject.activeSelf);
            crane.Restart();yield return new WaitForFixedUpdate();
            Assert.AreEqual(0,crane.attempts);
            Assert.AreEqual(0,crane.count);
            Assert.IsTrue(crane.markers[0].activeInHierarchy);
            Assert.AreEqual(crane.pendant,crane.cargo.GetComponent<FixedJoint>().connectedBody);
        }
    }
}
#endif
