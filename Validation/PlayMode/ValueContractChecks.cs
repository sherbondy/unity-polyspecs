using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class ValueContractChecks
    {
        [UnityTest]
        public IEnumerator ObjectBoundaries()
        {
            var obj=new GameObject("Values");
            try{
                var test=obj.AddComponent<ValueContractTrial>();
                test.Configure();
                yield return null;
                Assert.IsTrue(test.complete,"Stopped after "+test.checks+" checks");
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(50,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
