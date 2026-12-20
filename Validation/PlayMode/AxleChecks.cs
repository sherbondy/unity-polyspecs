using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class AxleChecks
    {
        [UnityTest]
        public IEnumerator DriveAndStop()
        {
            var mode = Physics.simulationMode;
            var gravity = Physics.gravity;
            var trial = AxleTrial.Create();
            try
            {
                float end = Time.realtimeSinceStartup + 40;
                while (!trial.complete && trial.failure == null && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Axle checks " + trial.checks + ", measurements " + trial.count);
                Assert.IsTrue(trial.complete, "After " + trial.checks + " checks " + trial.failure);
                Assert.IsTrue(string.IsNullOrEmpty(trial.failure), trial.failure);
                Assert.AreEqual(97, trial.checks);
                Assert.AreEqual(882, trial.count);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "Rigs")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/axle.values"));
                    output.Write(trial.checks);
                    for (int i = 0; i < trial.count; i++) output.Write(trial.samples[i]);
                }
            }
            finally
            {
                Object.Destroy(trial.gameObject);
                Physics.simulationMode = mode;
                Physics.gravity = gravity;
            }
        }
    }
}
