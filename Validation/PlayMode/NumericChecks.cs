using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class NumericChecks
    {
        [UnityTest]
        public IEnumerator NumbersAndProviders()
        {
            var obj=new GameObject("Numeric");
            try{
                var test=obj.AddComponent<NumericTrial>();
                yield return null;
                Assert.IsTrue(test.complete,"Stopped after "+test.checks+" checks");
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(54,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
