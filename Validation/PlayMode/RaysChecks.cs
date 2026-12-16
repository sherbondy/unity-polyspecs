using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class RaysChecks
    {
        [UnityTest]
        public IEnumerator CastSurfaces()
        {
            var client=new GameObject("Client");
            var resources=RaysTrial.Author(client);
            var trial=client.AddComponent<RaysTrial>();
            try{
                yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Rays checks "+trial.checks+", measurements "+trial.count);
                Assert.AreEqual(4852,trial.count);
                Assert.AreEqual(1415,trial.checks);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/rays.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{
                Object.Destroy(client);
                foreach(var item in resources)Object.Destroy(item);
            }
        }
    }
}
