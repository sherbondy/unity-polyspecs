using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class ProducersChecks
    {
        [UnityTest]
        public IEnumerator JobContracts()
        {
            var obj=new GameObject("Producers");
            try{
                var test=obj.AddComponent<ProducersTrial>();
                yield return null;
                Assert.IsTrue(test.complete,"Stopped after "+test.checks+" checks");
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(82,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
