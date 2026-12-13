using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.EventSystems;

namespace PolySpecs.Checks
{
    public sealed class SelectionChecks
    {
        [UnityTest] public IEnumerator NavigationSelectionEventsAndText()
        {
            var original=EventSystem.current;
            var probe=SelectionFixture.Create();
            EventSystem.current=probe.system;
            try{
                yield return null;
                Assert.IsTrue(probe.focused,"Focus");
                Assert.IsTrue(probe.clear,"Deselect");
                Assert.IsTrue(probe.first,"First");
                Assert.IsTrue(probe.automatic,"Automatic");
                Assert.IsTrue(probe.unchanged,"Value copy");
                Assert.IsTrue(probe.explicitLink,"Explicit");
                Assert.IsTrue(probe.wrap,"Wrap");
                Assert.IsTrue(probe.restored,"Default");
                Assert.IsTrue(probe.filtered,"TMP SetTextWithoutNotify");
                Assert.AreEqual(1,probe.changed);
                Assert.AreEqual(1,probe.entered);
                Assert.AreEqual(1,probe.exited);
            }finally{
                if(original)EventSystem.current=original;
                Object.Destroy(probe.transform.root.gameObject);
            }
            yield return null;
        }
    }
}
