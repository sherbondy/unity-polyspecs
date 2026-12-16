using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class TransitionChecks
    {
        [UnityTest]
        public IEnumerator CoverLifecycle()
        {
            var settings=ScriptableObject.CreateInstance<PanelSettings>();
            var host=new GameObject("Client");
            try{
                host.SetActive(false);
                var doc=host.AddComponent<UIDocument>();
                doc.panelSettings=settings;
                var trial=host.AddComponent<TransitionTrial>();
#if UNITY_EDITOR
                trial.sheet=UnityEditor.AssetDatabase.LoadAssetAtPath<StyleSheet>("Assets/CanvasLab/Transition.uss");
                Assert.IsTrue(trial.sheet);
#else
                Assert.Ignore("Requires the editor validation fixture");
#endif
                host.SetActive(true);
                var until=Time.realtimeSinceStartup+12;
                while(!trial.complete && Time.realtimeSinceStartup<until)yield return null;
                var history=trial.history.Take(trial.visit).ToArray();
                Debug.Log($"Transitions at phase {trial.phase}, checks {trial.checks}, first failure {trial.firstFailure}, event order {string.Join(",",history)}");
                Assert.AreEqual(0,trial.firstFailure);
                Assert.IsTrue(trial.complete);
                Assert.AreEqual(12,trial.visit);
                CollectionAssert.AreEqual(new[]{1,2,4,1,2,3,1,2,4,1,2,4},history);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    Debug.Log("Transition checks "+trial.checks+", measurements "+trial.count);
                    using var output=new BinaryWriter(File.Create("Builds/transition.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                Object.DestroyImmediate(host);
                Object.DestroyImmediate(settings);
            }
        }
    }
}
