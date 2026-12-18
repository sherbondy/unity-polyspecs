using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class TransferChecks
    {
        [UnityTest]
        public IEnumerator Construction()
        {
            var obj=new GameObject("Transfer");
            try{
                var test=obj.AddComponent<TransferTrial>();
                yield return null;
                Assert.IsTrue(test.complete,"Stopped after "+test.checks+" checks");
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(250,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
