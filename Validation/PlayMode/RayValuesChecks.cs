using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class RayValuesChecks
    {
        [UnityTest]
        public IEnumerator SampleRays()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<RayValuesTrial>();
            RayValuesTrial.Author(trial);
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("RayValues checks "+trial.checks+", measurements "+trial.count);
                Assert.AreEqual(2391,trial.count);
                Assert.AreEqual(201,trial.checks);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/rayvalues.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                Object.Destroy(client);
            }
        }
    }
}
