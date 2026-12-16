using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class CoordinateChecks
    {
        [UnityTest]
        public IEnumerator CheckGrid()
        {
            var host=new GameObject("Client");
            try{
                var trial=host.AddComponent<CoordinateTrial>();
                yield return null;
                Assert.IsTrue(trial.complete);
                Assert.AreEqual(0,trial.firstFailure);
                Assert.AreEqual(3974,trial.checks);
                Assert.AreEqual(60,trial.count);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="SampleLab"){
                    Directory.CreateDirectory("Builds");
                    Debug.Log("Coordinate checks "+trial.checks+", measurements "+trial.count);
                    using var output=new BinaryWriter(File.Create("Builds/coordinate.values"));
                    output.Write(trial.checks);
                    for(int i=0;i<trial.count;i++)output.Write(trial.samples[i]);
                }
            }finally{Object.DestroyImmediate(host);}
        }
    }
}
