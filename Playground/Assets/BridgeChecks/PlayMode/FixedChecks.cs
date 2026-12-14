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
    public sealed class FixedChecks
    {
        [Serializable] class Oracle { public int[] facts; public string[] labels; }

        [UnityTest] public IEnumerator InlineStorageUtf8SortingAndViewAliasing()
        {
            var root = new GameObject("Inline values");
            try
            {
                var probe = root.AddComponent<FixedProbe>();
                yield return null;
                yield return null;
                Assert.Greater(probe.used, 90);
                var reference = new Oracle { facts = probe.facts.Take(probe.used).ToArray(),labels=probe.labels.Take(probe.strings).ToArray() };
                Assert.Greater(reference.labels.Length,12);
                Assert.AreEqual("trail / 雪",reference.labels[0]);
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/fixed-reference.json", JsonUtility.ToJson(reference));
            }
            finally { Object.DestroyImmediate(root); }
        }
    }
}
