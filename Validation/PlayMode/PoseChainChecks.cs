using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class PoseChainChecks
    {
        [UnityTest]
        public IEnumerator MirroredHierarchies()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<PoseChainTrial>();
            try{
                for(int i=0;i<16&&!trial.complete&&string.IsNullOrEmpty(trial.failure);i++)yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Assert.AreEqual(6912,trial.count);
                Assert.AreEqual(384,trial.checks);
                Debug.Log("PoseChain checks "+trial.checks+", measurements "+trial.count);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/posechain.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(client);}
        }
    }
}
