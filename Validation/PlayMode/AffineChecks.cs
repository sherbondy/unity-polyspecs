using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class AffineChecks
    {
        [UnityTest]
        public IEnumerator TransformHierarchy()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<AffineTrial>();
            trial.inputs=AffineTrial.Cases();
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Affine checks "+trial.checks+", measurements "+trial.count);
                Assert.AreEqual(4896,trial.count);
                Assert.AreEqual(240,trial.checks);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/affine.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(client);}
        }
    }
}
