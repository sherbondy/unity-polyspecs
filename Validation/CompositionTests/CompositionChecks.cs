#if UNITY_EDITOR
using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class CompositionChecks : InputTestFixture
    {
        Scene scene;

        [Serializable]
        public class Frame
        {
            public string operation, payload, composing, committed, combined;
        }

        [Serializable]
        public class KeyInfo
        {
            public int index, byLayout;
            public string name, display, path, shortDisplay, layout;
        }

        [Serializable]
        public class Callback
        {
            public int changes, length, commits;
            public bool canceled;
            public string text, preedit;
        }

        [Serializable]
        public class Run
        {
            public string unity = Application.unityVersion;
            public List<Frame> frames = new List<Frame>();
            public List<KeyInfo> keys = new List<KeyInfo>();
            public List<Callback> events = new List<Callback>();
        }

        [UnityTearDown]
        public IEnumerator Close()
        {
            if(scene.isLoaded&&SceneManager.sceneCount>1)yield return SceneManager.UnloadSceneAsync(scene);
        }

        [UnityTest]
        public IEnumerator ComposeAndCommit()
        {
            var run=new Run();
            var keyboard=InputSystem.AddDevice<Keyboard>();
            Assert.AreSame(keyboard,Keyboard.current);
            foreach(var key in keyboard.allKeys){
                Assert.AreSame(key,keyboard[key.keyCode]);
                var found=keyboard.FindKeyOnCurrentKeyboardLayout(key.displayName);
                run.keys.Add(new KeyInfo{
                    index=(int)key.keyCode,name=key.name,display=key.displayName,path=key.path,
                    shortDisplay=key.shortDisplayName,layout=key.layout,byLayout=found==null?0:(int)found.keyCode
                });
            }
            int changes=0,length=0,commits=0;
            string value="",preedit="";
            void Typed(char c){commits++;value+=c;}
            void Combining(IMECompositionString input){
                changes++;
                length=input.Count;
                preedit=input.ToString();
                var pieces="";
                for(int i=0;i<input.Count;i++)pieces+=input[i];
                Assert.AreEqual(pieces,preedit);
            }
            void Snapshot(bool canceled=false){
                run.events.Add(new Callback{
                    changes=changes,length=length,commits=commits,canceled=canceled,text=value,preedit=preedit
                });
            }
            keyboard.onTextInput+=Typed;
            keyboard.onIMECompositionChange+=Combining;
            keyboard.OnIMECompositionChanged(new IMECompositionString("にほ"));
            Snapshot();
            keyboard.OnIMECompositionChanged(new IMECompositionString(""));
            keyboard.OnTextInput('日');
            keyboard.OnTextInput('本');
            Snapshot();
            keyboard.onTextInput-=Typed;
            keyboard.onIMECompositionChange-=Combining;
            keyboard.OnTextInput('!');
            keyboard.OnIMECompositionChanged(new IMECompositionString("canceled"));
            Assert.AreEqual("日本",value);
            Assert.AreEqual(2,changes);
            Snapshot(true);

            var path=AssetDatabase.FindAssets("IMEInputScene t:Scene",new[]{"Assets/Samples"}).Select(AssetDatabase.GUIDToAssetPath)
                .Single(s=>s.EndsWith("/IMEInputScene.unity",StringComparison.Ordinal));
            scene=EditorSceneManager.LoadSceneInPlayMode(path,new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            yield return null;
            var original=scene.GetRootGameObjects().SelectMany(o=>o.GetComponentsInChildren<MonoBehaviour>())
                .Single(b=>b&&b.GetType().FullName=="UnityEngine.InputSystem.Samples.IMEInput.IMEInputHandler");
            InputField Field(string name)=>(InputField)original.GetType().GetField(name,BindingFlags.Instance|BindingFlags.NonPublic).GetValue(original);
            var composing=Field("m_CompositionField");
            var committed=Field("m_TextField");
            var combined=Field("m_CombinedField");
            var source=Field("m_InputField");
            void Record(string op,string value){
                run.frames.Add(new Frame{operation=op,payload=value,composing=composing.text,committed=committed.text,combined=combined.text});
            }
            void Draft(string text){
                var ev=IMECompositionEvent.Create(keyboard.deviceId,text,-1);
                InputSystem.QueueEvent(ref ev);
                InputSystem.Update();
                Record("compose",text);
            }
            void Confirm(string text){
                var end=IMECompositionEvent.Create(keyboard.deviceId,"",-1);
                InputSystem.QueueEvent(ref end);
                foreach(char c in text){
                    var ev=TextEvent.Create(keyboard.deviceId,c);
                    InputSystem.QueueEvent(ref ev);
                }
                InputSystem.Update();
                Record("commit",text);
            }
            Record("start","");
            Draft("に");Draft("にほ");Draft("にほん");
            Assert.AreEqual("にほん",composing.text);
            Assert.AreEqual("",committed.text);
            Confirm("日本");
            Assert.AreEqual("日本",combined.text);
            Draft("ㅎ");Draft("한");Confirm("한글");
            Draft("cafe\u0301");Confirm("café");
            Draft("שלום");Confirm("שלום");
            Assert.AreEqual("日本한글caféשלום",committed.text);
            Draft("取消");Draft("");
            source.text="sent";source.text="";
            Record("clear","");
            Assert.AreEqual("",combined.text);
            Assert.AreEqual("",committed.text);
            original.enabled=false;
            Record("disable","");
            Draft("off");Confirm("X");
            Assert.AreEqual("",committed.text);
            original.enabled=true;
            Record("enable","");
            Draft("🏮");Confirm("🏮");
            Assert.AreEqual("🏮",committed.text);
            Assert.AreEqual("",composing.text);
            var dir="Builds/Captures";
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir,"composition.json"),JsonUtility.ToJson(run,true));
        }
    }
}
#endif
