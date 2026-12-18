#if UNITY_EDITOR
using System;
using System.IO;
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEditor;
using Object=UnityEngine.Object;
namespace PolySpecs.Checks
{
    public sealed class CueSheetChecks
    {
        [Serializable] sealed class Reading
        {
            public string unity;
            public string trial;
            public string capture;
            public int callbacks;
            public int[] trace;
        }
        [UnityTest] public IEnumerator FollowEvents()
        {
            var host=new GameObject("Cue sheet");
            var key="Sheet-"+Guid.NewGuid().ToString("N");
            var guid=AssetDatabase.CreateFolder("Assets",key);
            var directory="Assets/"+key;
            Assert.AreEqual(directory,AssetDatabase.GUIDToAssetPath(guid));
            try{
                var lead=CueSheetFactory.Create(host,directory);
                // Invoke the scene entry point synchronously. In a Play Mode test,
                // the runner can tick a newly created Animator before Start.
                lead.Begin();
                Assert.That(lead.failure,Is.Null.Or.Empty);
                Assert.IsTrue(lead.complete);
                Assert.AreEqual(6,lead.phase);
                Assert.Greater(lead.callbacks,32);
                Assert.Greater(lead.used,1200);
                var data=new Reading{
                    unity=Application.unityVersion,callbacks=lead.callbacks,trace=new int[lead.used],
                    trial=CueSheetFactory.Hash("Assets/BridgeChecks/Runtime/CueSheetTrial.cs"),
                    capture=CueSheetFactory.Hash("Assets/BridgeChecks/PlayMode/CueSheetChecks.cs")
                };
                Array.Copy(lead.trace,data.trace,lead.used);
                Directory.CreateDirectory("Builds/Captures");
                File.WriteAllText("Builds/Captures/cue-sheet.json",JsonUtility.ToJson(data));
            }
            finally{
                Object.DestroyImmediate(host);
                if(directory==AssetDatabase.GUIDToAssetPath(guid))AssetDatabase.DeleteAsset(directory);
            }
            yield return null;
        }
    }
}
#endif
