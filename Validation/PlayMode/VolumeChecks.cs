using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class VolumeChecks
    {
        [UnityTest]
        public IEnumerator VolumeTransfer()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<VolumeTrial>();
            trial.shader=UnityEditor.AssetDatabase.LoadAssetAtPath<ComputeShader>("Assets/CanvasLab/Signals.compute");
            trial.Populate();
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Volume checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,70);
                Assert.Greater(trial.checks,20);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/volume.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(client);}
        }
    }
}
