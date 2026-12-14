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
    public sealed class NumericChecks
    {
        [Serializable] class Oracle { public float[] facts; }

        [UnityTest] public IEnumerator MatrixColumnsSwizzlesAndRotationRing()
        {
            var root = new GameObject("Geometry");
            try
            {
                var probe = root.AddComponent<NumericProbe>();
                yield return null;
                yield return null;
                Assert.AreEqual(12, root.transform.childCount);
                Assert.Greater(probe.used, 140);
                var reference = new Oracle { facts = probe.facts.Take(probe.used).ToArray() };
                Assert.IsTrue(reference.facts.All(float.IsFinite));
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/numeric-reference.json", JsonUtility.ToJson(reference));
            }
            finally { Object.DestroyImmediate(root); }
        }
    }
}
