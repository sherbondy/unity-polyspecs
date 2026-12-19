using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class LandfallChecks
    {
        [UnityTest]
        public IEnumerator SceneOwnership()
        {
            var client = new GameObject("Landfall");
            try
            {
                var probe = client.AddComponent<LandfallTrial>();
#if UNITY_EDITOR
                probe.jetty = new UnityEngine.AddressableAssets.AssetReference(
                    UnityEditor.AssetDatabase.AssetPathToGUID("Assets/PolySpecsLevels/Jetty.unity"));
#endif
                float end = Time.realtimeSinceStartup + 40;
                while (!probe.complete && probe.failure == null && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Landfall checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "After " + probe.checks + " checks " + probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                Assert.AreEqual(116, probe.checks);
                Assert.AreEqual(88, probe.count);
                Assert.AreEqual(9, probe.loads);
                Assert.AreEqual(9, probe.unloads);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "Levels")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/landfall.values"));
                    output.Write(probe.checks);
                    for (int i = 0; i < probe.count; i++) output.Write(probe.samples[i]);
                }
            }
            finally { Object.Destroy(client); }
        }
    }
}
