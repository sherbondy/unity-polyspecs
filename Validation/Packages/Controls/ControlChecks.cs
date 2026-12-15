#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using NUnit.Framework;
using TMPro;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    // This observer lives in a test assembly. The installed sample scripts,
    // scene and prefabs do not reference it and are opened read-only.
    public sealed class ControlChecks
    {
        static string Hash(string path)
        {
            using var h=SHA256.Create();
            return BitConverter.ToString(h.ComputeHash(File.ReadAllBytes(path))).Replace("-","").ToLowerInvariant();
        }

        [Serializable] sealed class Record
        {
            public string source,unity,kind;
            public int width,height,selection,messages;
            public float[] taps;
        }
        static Vector2 Point(RectTransform rect)
        {
            var screen=RectTransformUtility.WorldToScreenPoint(null,rect.TransformPoint(rect.rect.center));
            return new Vector2(Mathf.Clamp(screen.x/Screen.width,.035f,.965f),Mathf.Clamp(screen.y/Screen.height,.035f,.965f));
        }
        static void Click(Vector2 point,List<float> taps)
        {
            var events=EventSystem.current;
            Assert.IsTrue(events);
            var data=new PointerEventData(events){position=Vector2.Scale(point,new Vector2(Screen.width,Screen.height)),
                button=PointerEventData.InputButton.Left,clickCount=1,pointerId=-1};
            var results=new List<RaycastResult>();
            events.RaycastAll(data,results);
            Assert.IsNotEmpty(results,"Pointer missed at "+point);
            data.pointerCurrentRaycast=data.pointerPressRaycast=results[0];
            var target=results[0].gameObject;
            var press=ExecuteEvents.ExecuteHierarchy(target,data,ExecuteEvents.pointerDownHandler);
            data.pointerPress=press;
            if(press)ExecuteEvents.Execute(press,data,ExecuteEvents.pointerUpHandler);
            Assert.IsTrue(ExecuteEvents.ExecuteHierarchy(target,data,ExecuteEvents.pointerClickHandler),"No click target "+target.name);
            taps.Add(point.x);taps.Add(point.y);
        }

        [UnityTest]
        public IEnumerator PointerAndText()
        {
            var original=SceneManager.GetActiveScene();
            var rate=Time.captureDeltaTime;
            var files=AssetDatabase.FindAssets("t:Scene",new[]{"Assets"}).Select(AssetDatabase.GUIDToAssetPath).ToArray();
            try{
                Time.captureDeltaTime=1f/60;
                foreach(var entry in File.ReadAllLines("Inputs/package-controls.txt")){
                    var fields=entry.Split('|');
                    string kind=fields[0];
                    Assert.IsTrue(kind=="chat"||kind=="menu");
                    var path=files.Single(p=>Path.GetFileNameWithoutExtension(p)==fields[1]);
                    var rec=new Record{kind=kind,source=Hash(path),unity=Application.unityVersion};
                    var taps=new List<float>();
                    yield return EditorSceneManager.LoadSceneAsyncInPlayMode(path,new LoadSceneParameters(LoadSceneMode.Additive));
                    var scene=SceneManager.GetSceneByPath(path);
                    SceneManager.SetActiveScene(scene);
                    try{
                        for(int i=0;i<4;i++)yield return null;
                        Canvas.ForceUpdateCanvases();
                        rec.width=Screen.width;rec.height=Screen.height;
                        var roots=scene.GetRootGameObjects();
                        if(kind=="menu"){
                            var widgets=roots.SelectMany(g=>g.GetComponentsInChildren<TMP_Dropdown>()).ToArray();
                            var first=widgets.Single(w=>!w.placeholder);
                            var second=widgets.Single(w=>w.placeholder);
                            Assert.AreEqual(0,first.value);
                            Assert.AreEqual(3,first.options.Count);
                            Click(Point((RectTransform)first.transform),taps);
                            for(int i=0;i<17;i++)yield return null;
                            Assert.IsTrue(first.IsExpanded);
                            var rows=first.GetComponentsInChildren<UnityEngine.UI.Toggle>();
                            Assert.AreEqual(3,rows.Length);
                            Click(Point((RectTransform)rows[2].transform),taps);
                            Assert.AreEqual(2,first.value,"Click did not select the third item");
                            // The popup closes on a real-time fade, even when
                            // Time.captureDeltaTime advances the scene faster.
                            yield return new WaitForSecondsRealtime(.25f);
                            Assert.IsFalse(first.IsExpanded);
                            Assert.AreEqual(2,first.value);
                            Assert.AreEqual(first.options[2].text,first.captionText.text);
                            rec.selection=first.value;
                            Click(Point((RectTransform)second.transform),taps);
                            for(int i=0;i<17;i++)yield return null;
                            Assert.IsTrue(second.IsExpanded);
                            Click(new Vector2(.02f,.04f),taps);
                            yield return new WaitForSecondsRealtime(.25f);
                            Assert.IsFalse(second.IsExpanded);
                            Assert.AreEqual(-1,second.value);
                        }else{
                            var field=roots.SelectMany(g=>g.GetComponentsInChildren<TMP_InputField>()).Single(w=>w.text=="");
                            Click(Point((RectTransform)field.transform),taps);
                            for(int i=0;i<4;i++)yield return null;
                            Assert.IsTrue(field.isFocused);
                            var messages=new[]{"Hello SPECS","Welcome 42"};
                            foreach(var message in messages){
                                // Batch-mode Unity has no OS keyboard. Submit
                                // through the public text control API here.
                                field.text=message;
                                yield return null;
                                field.onSubmit.Invoke(field.text);
                                for(int i=0;i<5;i++)yield return null;
                                Assert.IsEmpty(field.text);
                                Assert.AreEqual(1,roots.SelectMany(g=>g.GetComponentsInChildren<TMP_Text>()).Count(x=>x.text.Contains(message)));
                                rec.messages++;
                            }
                        }
                    }finally{SceneManager.SetActiveScene(original);}
                    yield return SceneManager.UnloadSceneAsync(scene);
                    Assert.AreEqual(rec.source,Hash(path));
                    rec.taps=taps.ToArray();
                    File.WriteAllText("Builds/PackageAudit/"+kind+".control",JsonUtility.ToJson(rec));
                }
            }finally{Time.captureDeltaTime=rate;}
        }
    }
}
#endif
