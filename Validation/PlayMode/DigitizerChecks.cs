using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class DigitizerChecks : UnityEngine.InputSystem.InputTestFixture
    {
        [UnityTest]
        public IEnumerator RecordAndReplay()
        {
            var client = new GameObject("Digitizer");
            try
            {
                var probe = client.AddComponent<DigitizerTrial>();
                float end = Time.realtimeSinceStartup + 40;
                while (!probe.complete && probe.failure == null && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Digitizer checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "After " + probe.checks + " checks " + probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                Assert.AreEqual(162, probe.checks);
                Assert.AreEqual(347, probe.count);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "ContactGame")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/digitizer.values"));
                    output.Write(probe.checks);
                    for (int i = 0; i < probe.count; i++) output.Write(probe.samples[i]);
                }
            }
            finally { Object.Destroy(client); }
        }
    }
}
