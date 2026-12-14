using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Checks
{
    public sealed class TypePanelChecks
    {
        [UnityTest] public IEnumerator TextMetricsLayoutAndEffects()
        {
            var p=TypePanelFixture.Create();
            try{
                yield return null;
                Assert.AreEqual(9,p.checks);
            }finally{Object.Destroy(p.gameObject);}
            yield return null;
        }
    }
}
