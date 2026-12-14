using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class WebChecks
    {
        [UnityTest]
        public IEnumerator WebReadInPlayMode()
        {
            var obj = new GameObject("Catalog");
            try
            {
                var trial = obj.AddComponent<RequestTrial>();
                float finish = Time.realtimeSinceStartup + 65;
                while (!trial.complete && Time.realtimeSinceStartup < finish) yield return null;
                Assert.IsTrue(trial.complete, "Web check timed out at " + trial.checks);
                Assert.IsTrue(string.IsNullOrEmpty(trial.failure), trial.failure);
                Assert.AreEqual(22, trial.checks);
                Assert.AreEqual(1, trial.callbacks);
                Assert.Greater(trial.bytes, 100);
            }
            finally
            {
                Object.Destroy(obj);
            }
        }
    }
}
