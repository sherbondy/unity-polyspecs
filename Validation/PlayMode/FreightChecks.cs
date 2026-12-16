using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class FreightChecks
    {
        [UnityTest]
        public IEnumerator HttpBundles()
        {
            var client=new GameObject("Client");
            var trial=client.AddComponent<FreightTrial>();
            var ports=File.ReadAllText("Inputs/http-ports.txt").Trim().Split(' ');
            trial.origins=System.Array.ConvertAll(ports,p=>"http://127.0.0.1:"+int.Parse(p));
            try{
                for(int i=0;i<3600&&!trial.complete&&string.IsNullOrEmpty(trial.failure);i++)yield return null;
                Assert.IsTrue(trial.complete,"After "+trial.checks+" checks "+trial.failure);
                Debug.Log("Freight checks "+trial.checks+", measurements "+trial.count);
                Assert.Greater(trial.count,70);
                Assert.Greater(trial.checks,20);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/freight.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.Destroy(client);}
        }
    }
}
