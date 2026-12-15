using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
namespace PolySpecs.Measurements
{
    public sealed class LocalRequestChecks
    {
        [UnityTest]
        public IEnumerator OfflineContent()
        {
            var obj=new GameObject("Archive");
            try{
                var test=obj.AddComponent<LocalRequestTrial>();
                float end=Time.realtimeSinceStartup+15;
                while(!test.complete&&test.failure==null&&Time.realtimeSinceStartup<end)yield return null;
                Assert.IsTrue(test.complete,"File check "+test.checks+" stopped at "+test.failure);
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(5,test.transfers);
                Assert.AreEqual(12,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
