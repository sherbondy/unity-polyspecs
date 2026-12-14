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
    public sealed class BufferChecks
    {
        [Serializable] class Oracle { public float[] facts; }
        GameObject root;

        [TearDown] public void Close()
        {
            if (root) Object.DestroyImmediate(root);
        }

        [UnityTest] public IEnumerator BuffersOwnDataAcrossFramesAndFeedMeshAndLine()
        {
            root = new GameObject("Buffers");
            var probe = root.AddComponent<BufferProbe>();
            probe.filter = root.AddComponent<MeshFilter>();
            var path = new GameObject("Outline");
            path.transform.SetParent(root.transform, false);
            probe.path = path.AddComponent<LineRenderer>();
            yield return null;
            yield return null;
            Assert.AreEqual(184, probe.used);
            Assert.AreEqual(3, probe.filter.sharedMesh.vertexCount);
            Assert.AreEqual(4, probe.path.positionCount);
            var reference = new Oracle { facts = probe.facts.Take(probe.used).ToArray() };
            Assert.IsTrue(reference.facts.All(float.IsFinite));
            Directory.CreateDirectory("Builds/Tests");
            File.WriteAllText("Builds/Tests/buffers-reference.json", JsonUtility.ToJson(reference));
        }
    }
}
