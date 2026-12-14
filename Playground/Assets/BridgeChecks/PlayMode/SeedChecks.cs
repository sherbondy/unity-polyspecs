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
    public sealed class SeedChecks
    {
        [Serializable] class Oracle { public float[] values; public int[] words; public string[] labels; }
        [UnityTest] public IEnumerator RecoverSeededJobResultsAndDegenerateMatrices()
        {
            var root=new GameObject("Seed field");
            try {
                var probe=root.AddComponent<SeedProbe>();
                yield return null;
                yield return null;
                var data=new Oracle{values=probe.values.Take(probe.used).ToArray(),
                    words=probe.words.Take(probe.marked).ToArray(),labels=probe.labels};
                Assert.AreEqual(SeedProbe.Count,root.transform.childCount);
                Assert.IsTrue(data.values.All(float.IsFinite));
                Assert.IsTrue(data.labels.All(s=>!string.IsNullOrEmpty(s)));
                Assert.AreEqual(data.words[0],data.words[2]);
                Assert.AreEqual(data.words[1],data.words[3]);
                Assert.AreNotEqual(data.words[0],data.words[4]);
                for(int j=0;j<SeedProbe.Count;j++){
                    var p=root.transform.GetChild(j);
                    int k=data.values.Length+(j-SeedProbe.Count)*8;
                    Assert.AreEqual(p.localPosition.x,data.values[k]);
                    Assert.AreEqual(p.localPosition.y,data.values[k+1]);
                    Assert.AreEqual(p.localPosition.z,data.values[k+2]);
                    var r=data.values;
                    Assert.Less(Quaternion.Angle(p.localRotation,new Quaternion(r[k+3],r[k+4],r[k+5],r[k+6])),.1f);
                }
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/seed-reference.json",JsonUtility.ToJson(data));
            } finally { Object.DestroyImmediate(root); }
        }
    }
}
