using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class KernelChecks
    {
        [UnityTest]
        public IEnumerator KernelDispatch()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<KernelTrial>();
#if UNITY_EDITOR
            trial.shader=UnityEditor.AssetDatabase.LoadAssetAtPath<ComputeShader>("Assets/CanvasLab/Signals.compute");
#else
            Assert.Ignore("Requires the editor validation fixture");
#endif
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Kernel checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,70);
                Assert.Greater(trial.checks,20);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/kernel.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                if(trial.shader!=null)trial.shader.DisableKeyword("REFLECT_SAMPLE");
                Object.Destroy(client);
            }
        }
    }
}
