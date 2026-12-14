using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object = UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class TableChecks
    {
        [Serializable] class Oracle { public int[] facts; }

        [UnityTest] public IEnumerator NativeCollectionsWritersSnapshotsAndQueueWrap()
        {
            var root = new GameObject("Tables");
            try
            {
                var probe = root.AddComponent<TableProbe>();
                yield return null;
                yield return null;
                Assert.Greater(probe.used, 90);
                var reference = new Oracle { facts = probe.facts.Take(probe.used).ToArray() };
                Assert.AreEqual(1,reference.facts[0]);
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/table-reference.json", JsonUtility.ToJson(reference));
            }
            finally { Object.DestroyImmediate(root); }
        }
    }
}
