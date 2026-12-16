using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class VersionsChecks
    {
        [UnityTest]
        public IEnumerator CacheVolumes()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<VersionsTrial>();
            try{
                // File and cache maintenance run outside the PlayerLoop.
                // Batch mode can advance hundreds of frames during one disk operation.
                var deadline=Time.realtimeSinceStartupAsDouble+30;
                while(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.realtimeSinceStartupAsDouble<deadline)
                    yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Versions checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,70);
                Assert.Greater(trial.checks,20);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/versions.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(client);}
        }
    }
}
