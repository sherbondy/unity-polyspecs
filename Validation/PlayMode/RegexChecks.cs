using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class RegexChecks
    {
        [UnityTest]
        public IEnumerator PatternsAndGroups()
        {
            var obj=new GameObject("Regex");
            try{
                var test=obj.AddComponent<RegexTrial>();
                yield return null;
                Assert.IsTrue(test.complete,"Stopped after "+test.checks+" checks");
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(53,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
