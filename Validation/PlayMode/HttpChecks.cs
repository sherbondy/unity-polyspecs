using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class HttpChecks
    {
        [UnityTest] public IEnumerator BasicGameTraffic() => Run(false);
        [UnityTest] public IEnumerator ExtendedGameTraffic() => Run(true);

        static IEnumerator Run(bool extended)
        {
            var ports = File.ReadAllText("Inputs/http-ports.txt").Trim().Split(' ');
            var obj = new GameObject("Service");
            try
            {
                var trial = obj.AddComponent<HttpTrial>();
                trial.origin = "http://127.0.0.1:" + int.Parse(ports[extended ? 1 : 0]);
                trial.extended = extended;
                float end = Time.realtimeSinceStartup + 65;
                while (!trial.complete && Time.realtimeSinceStartup < end) yield return null;
                Assert.IsTrue(trial.complete, "HTTP trial stopped at " + trial.stage);
                Assert.IsTrue(string.IsNullOrEmpty(trial.failure), trial.failure);
                Assert.AreEqual(extended ? 65 : 21, trial.transfers);
                Assert.AreEqual(extended ? 662 : 202, trial.checks);
                Assert.AreEqual(trial.transfers, trial.callbacks);
                Debug.Log("HTTP reference " + trial.transfers + " transfers " + trial.checks + " checks");
            }
            finally { Object.Destroy(obj); }
        }
    }
}
