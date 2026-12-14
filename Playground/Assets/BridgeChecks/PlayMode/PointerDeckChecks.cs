using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.EventSystems;

namespace PolySpecs.Checks
{
    public sealed class PointerDeckChecks
    {
        [UnityTest] public IEnumerator GeometryRoundTripAndFilteredRaycasts()
        {
            var original=EventSystem.current;
            var probe=PointerDeckFixture.Create();
            EventSystem.current=probe.system;
            try{
                for(int i=0;i<10&&!probe.done;i++)yield return null;
                Assert.IsTrue(probe.done);
                yield return null;
                Assert.AreEqual(4,probe.ribbon.corners);
                Assert.AreEqual(5,probe.streams,"VertexHelper and Mesh");
                Assert.AreEqual(10,probe.queries,"EventSystem and raycaster order");
            }finally{
                if(original)EventSystem.current=original;
                Object.Destroy(probe.gameObject);
            }
            yield return null;
        }
    }
}
