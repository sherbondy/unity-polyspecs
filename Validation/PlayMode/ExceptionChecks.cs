using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class ExceptionChecks
    {
        [UnityTest]
        public IEnumerator SearchBeforeUnwind()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<ExceptionTrial>();
            try{
                for(int i=0;i<180&&!trial.complete&&string.IsNullOrEmpty(trial.failure);i++)yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Exception checks "+trial.checks+", measurements "+trial.count);
                Assert.AreEqual(trial.checks,trial.count);
                Assert.Greater(trial.count,100);
                for(int i=0;i<trial.count;i++)Assert.GreaterOrEqual(trial.samples[i],0);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/exception.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(client);}
        }
    }
}
