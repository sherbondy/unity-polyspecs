#if UNITY_6000_7_OR_NEWER
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class ProtocolChecks
    {
        [UnityTest]
        public IEnumerator TrailingFields()
        {
            var ports = File.ReadAllText("Inputs/http-ports.txt").Trim().Split(' ');
            Assert.AreEqual(2, ports.Length);
            int port = int.Parse(ports[1]);
            Assert.That(port, Is.InRange(1024, 65535));
            var client = new GameObject("Client");
            var trial = client.AddComponent<ProtocolTrial>();
            trial.origin = "http://127.0.0.1:" + port;
            try
            {
                float end = Time.realtimeSinceStartup + 60;
                while (!trial.complete && Time.realtimeSinceStartup < end) yield return null;
                Assert.IsTrue(trial.complete, "After " + trial.checks + " checks " + trial.failure);
                Assert.IsTrue(string.IsNullOrEmpty(trial.failure), trial.failure);
                Debug.Log("Protocol checks " + trial.checks + ", measurements " + trial.count);
                Assert.AreEqual(655, trial.count);
                Assert.AreEqual(58, trial.checks);
                Assert.AreEqual(5, trial.completions);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "SampleLab")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/protocol.values"));
                    output.Write(trial.checks);
                    for (int i = 0; i < trial.count; i++) output.Write(trial.samples[i]);
                }
            }
            finally { Object.Destroy(client); }
        }
    }
}
#endif
