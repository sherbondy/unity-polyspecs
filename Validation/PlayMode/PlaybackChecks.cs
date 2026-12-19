using System.Linq;
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class PlaybackChecks : UnityEngine.InputSystem.InputTestFixture
    {
        [UnityTest]
        public IEnumerator RecordAndReplay()
        {
            // InputTestFixture resets the layout registry for each Play Mode test.
            var layouts = UnityEngine.InputSystem.InputSystem.ListLayouts();
            if (!layouts.Contains("XRHandDevice")) UnityEngine.InputSystem.InputSystem.RegisterLayout<UnityEngine.XR.Hands.XRHandDevice>();
            if (!layouts.Contains("MetaAimHand")) UnityEngine.InputSystem.InputSystem.RegisterLayout<UnityEngine.XR.Hands.MetaAimHand>();
            if (!layouts.Contains("XRController")) UnityEngine.InputSystem.InputSystem.RegisterLayout<UnityEngine.InputSystem.XR.XRController>();
            if (!layouts.Contains("XRHMD")) UnityEngine.InputSystem.InputSystem.RegisterLayout<UnityEngine.InputSystem.XR.XRHMD>();
            var client = new GameObject("Playback");
            try
            {
                var recorder = client.AddComponent<UnityEngine.InputSystem.InputRecorder>();
                var probe = client.AddComponent<PlaybackTrial>();
                probe.recorder = recorder;
                float end = Time.realtimeSinceStartup + 40;
                while (!probe.complete && probe.failure == null && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Playback checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "After " + probe.checks + " checks " + probe.failure);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                Assert.AreEqual(119, probe.checks);
                Assert.AreEqual(130, probe.count);
                if (Application.isBatchMode && new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name == "Events")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/playback.values"));
                    output.Write(probe.checks);
                    for (int i = 0; i < probe.count; i++) output.Write(probe.samples[i]);
                }
            }
            finally { Object.Destroy(client); }
        }
    }
}
