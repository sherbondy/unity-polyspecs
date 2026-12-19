using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class LifelineChecks
    {
        [UnityTest]
        public IEnumerator IteratorContracts()
        {
            var client = new GameObject("Lifeline");
            try
            {
                var probe = client.AddComponent<LifelineTrial>();
                float end = Time.realtimeSinceStartup + 40;
                while (!probe.complete && probe.failure == null && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Lifeline checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "After " + probe.checks + " checks " + probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                Assert.AreEqual(18, probe.checks);
                Assert.AreEqual(26, probe.count);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "Levels")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/lifeline.values"));
                    output.Write(probe.checks);
                    for (int i = 0; i < probe.count; i++) output.Write(probe.samples[i]);
                }
            }
            finally { Object.Destroy(client); }
        }
    }
}
