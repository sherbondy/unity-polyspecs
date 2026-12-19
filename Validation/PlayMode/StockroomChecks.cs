using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class StockroomChecks
    {
        [UnityTest]
        public IEnumerator ComputedKeysAndLocations()
        {
            var client = new GameObject("Stockroom");
            try
            {
                var probe = client.AddComponent<StockroomTrial>();
                float end = Time.realtimeSinceStartup + 25;
                while (!probe.complete && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Stockroom checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "After " + probe.checks + " checks " + probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                Assert.AreEqual(16, probe.checks);
                Assert.AreEqual(21, probe.count);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "Catalog")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/stockroom.values"));
                    output.Write(probe.checks);
                    for (int i = 0; i < probe.count; i++) output.Write(probe.samples[i]);
                }
            }
            finally { Object.Destroy(client); }
        }
    }
}
