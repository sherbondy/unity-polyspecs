using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class ResourceChecks
    {
        [UnityTest]
        public IEnumerator FilesAndRequests()
        {
            var obj=new GameObject("Quay");
            try
            {
                var probe=obj.AddComponent<QuayData>();
                probe.chart=Resources.Load<TextAsset>("Quay/Chart");
                float end=Time.realtimeSinceStartup+15;
                while(!probe.complete&&Time.realtimeSinceStartup<end)yield return null;
                Assert.IsTrue(probe.complete,"Stopped after "+probe.checks+" checks. "+probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure),probe.failure);
                Assert.AreEqual(22,probe.checks);
            }
            finally
            {
                Object.Destroy(obj);
            }
        }
    }
}
