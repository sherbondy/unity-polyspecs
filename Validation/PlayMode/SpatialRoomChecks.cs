#if UNITY_EDITOR
using System.Collections;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using PolySpecs;
using PICO.SpatialDemo;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using Contact=UnityEngine.InputSystem.EnhancedTouch.Touch;

namespace PolySpecs.Measurements
{
    public sealed class SpatialRoomChecks : InputTestFixture
    {
        const string Path="Assets/SpatialRoomPrepared/SpatialUI.unity";
        object source;
        const BindingFlags Flags=BindingFlags.NonPublic|BindingFlags.Instance;
        SpatialRoomInput injector;
        Scene room;
        int begins;
        readonly bool[] linked=new bool[3];

        public override void Setup()
        {
            base.Setup();
            InputSystem.actions?.Disable();
            source=System.Activator.CreateInstance(System.Type.GetType("PolySpecs.Editor.LiveTouchscreen, PolySpecs.Editor",true),true);
            EnhancedTouchSupport.Enable();
            Contact.onFingerDown+=Pressed;
        }
        void Pressed(Finger finger)
        {
            if(SpatialInput.TryGetSource(finger.currentTouch,out var side)){
                linked[(int)side]=true;
                begins++;
            }
        }
        void Send(int slot,Vector3 target,bool held,float x=.5f)
        {
            injector.aim[slot]=target;
            injector.pressed[slot]=held;
            var msg=new JObject {
                ["e"]=1,
                ["rows"]=new JArray{new JArray(slot,x,.5f,held,held?1:0,false)}
            };
            bool accepted=(bool)source.GetType().GetMethod("Receive",Flags).Invoke(source,new object[]{msg,1});
            Assert.IsTrue(accepted);
        }

        [TearDown] public void ReleaseInputs()
        {
            if(EnhancedTouchSupport.enabled)Contact.onFingerDown-=Pressed;
            if(source!=null)source.GetType().GetMethod("Close",Flags).Invoke(source,null);
            SpatialInput.Reset();
            SpecsSurface.Clear();
            if (room.isLoaded) foreach (var go in room.GetRootGameObjects()) go.SetActive(false);
            // Release the fixture and the two scene owners.
            for(int i=0;i<3&&EnhancedTouchSupport.enabled;i++)EnhancedTouchSupport.Disable();
        }

        [UnityTearDown] public IEnumerator Close()
        {
            if(room.isLoaded&&SceneManager.sceneCount>1)yield return SceneManager.UnloadSceneAsync(room);
        }

        [UnityTest] public IEnumerator PlaceSelectDragHome()
        {
            Assert.AreEqual(0,SceneUtility.GetBuildIndexByScenePath(Path),"Use the private room as the only level in the temporary test configuration.");
            room=EditorSceneManager.LoadSceneInPlayMode(Path,new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            yield return null;
            var placement=room.GetRootGameObjects().Select(go=>go.GetComponent<SpatialRoomPlacement>()).Single(t=>t);
            var game=UIManager.Instance;
            var bar=game.sliderElement;
            var select=game.selectElement;
            var menu=select.selctorItemContainer.gameObject;
            var add=game.GetComponentInChildren<AddButton>();
            var home=placement.room.GetComponentInChildren<ButtonVisual>();
            Assert.IsFalse(menu.activeSelf);
            Assert.AreEqual(2,bar.CurrentCount);
            Assert.AreEqual(0,select.CurrentIndex);
            Assert.AreEqual(0,game.target.childCount);
            Assert.IsFalse(SpatialInput.TryGetSource(default,out _));
            injector=placement.gameObject.AddComponent<SpatialRoomInput>();
            injector.aim=new Vector3[3];
            injector.pressed=new bool[3];
            injector.eye=placement.GetComponent<Camera>();
            var gap=new Vector3(-4,10,0);
            injector.normal=Vector3.right;
            Send(1,gap,true);yield return null;yield return null;
            Assert.IsFalse(placement.placed);
            Send(1,gap,false);yield return null;yield return null;
            injector.normal=Vector3.up;
            Send(1,gap,true);yield return null;yield return null;
            Assert.IsTrue(placement.placed);
            Assert.Less(Vector3.Distance(placement.room.position,new Vector3(.8f,1.85f+placement.height,1.1f)),.001f);
            Send(1,gap,false);yield return null;yield return null;
            Physics.SyncTransforms();
            Send(2,select.transform.position,true);yield return null;yield return null;
            Assert.IsTrue(menu.activeSelf,"selector opens from a captured hand");
            Send(2,select.transform.position,false);yield return null;yield return null;
            var last=select.optionList[2].transform.position;
            Send(2,bar.transform.position,true);
            Send(1,last,true);yield return null;yield return null;
            Assert.AreEqual(2,select.CurrentIndex);
            Assert.AreEqual("Cylinder",select.displayText.text);
            Send(1,last,false);
            var right=bar.transform.position+Vector3.right*1.4f;
            Send(2,right,true,.58f);yield return null;yield return null;
            Send(2,right,false,.58f);yield return null;yield return null;
            Assert.AreEqual(3,bar.CurrentCount);
            Assert.AreEqual("3",bar.amount.text);
            Send(1,add.transform.position,true);yield return null;yield return null;
            Assert.AreEqual(3,game.target.childCount);
            Assert.AreEqual("Cylinder(Clone)",game.target.GetChild(0).name);
            Assert.IsNotNull(game.target.GetChild(0).GetComponent<Rigidbody>());
            Send(1,add.transform.position,false);yield return null;yield return null;
            var middle=select.optionList[1].transform.position;
            Send(2,middle,true);yield return null;yield return null;
            Assert.AreEqual(1,select.CurrentIndex);
            Send(2,middle,false);yield return null;yield return null;
            Send(2,add.transform.position,true);yield return null;yield return null;
            Assert.AreEqual(6,game.target.childCount);
            Assert.AreEqual("Cube(Clone)",game.target.GetChild(5).name);
            Send(2,add.transform.position,false);yield return null;yield return null;
            Send(1,home.transform.position,true);yield return null;yield return null;
            Send(1,home.transform.position,false);yield return null;yield return null;
            Assert.AreEqual(9,begins);
            Assert.IsTrue(linked[1]&&linked[2]&&!linked[0]);
            float until=Time.realtimeSinceStartup+8;
            while(game&&Time.realtimeSinceStartup<until)yield return null;
            yield return null;
            Assert.IsFalse(game,"Home should unload the first instance.");
            room=SceneManager.GetActiveScene();
            Assert.AreEqual(Path,room.path);
            var fresh=UIManager.Instance;
            Assert.AreEqual(0,fresh.target.childCount);
            Assert.AreEqual(0,fresh.selectElement.CurrentIndex);
            Assert.AreEqual(2,fresh.sliderElement.CurrentCount);
        }
    }
}
#endif
