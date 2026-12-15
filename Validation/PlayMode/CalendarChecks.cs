using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class CalendarChecks
    {
        [UnityTest]
        public IEnumerator DateAndTime()
        {
            var obj=new GameObject("Calendar");
            try{
                var test=obj.AddComponent<CalendarTrial>();
                yield return null;
                Assert.IsTrue(test.complete,"Stopped after "+test.checks+" checks");
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(49,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
