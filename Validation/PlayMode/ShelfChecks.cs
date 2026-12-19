using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class ShelfChecks
    {
        [UnityTest]
        public IEnumerator LabelsAndLifetime()
        {
            var client = new GameObject("Shelf");
            try
            {
                var probe = client.AddComponent<ShelfTrial>();
                float end = Time.realtimeSinceStartup + 25;
                while (!probe.complete && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Shelf checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "After " + probe.checks + " checks " + probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                Assert.AreEqual(34, probe.checks);
                Assert.AreEqual(49, probe.count);
                Assert.AreEqual(3, probe.callbacks);
                Assert.AreEqual(3, probe.asynchronous);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "Catalog")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/shelf.values"));
                    output.Write(probe.checks);
                    for (int i = 0; i < probe.count; i++) output.Write(probe.samples[i]);
                }
            }
            finally { Object.Destroy(client); }
        }
    }
}
