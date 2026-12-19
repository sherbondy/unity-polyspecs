#if UNITY_EDITOR
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.Video;

namespace PolySpecs.Measurements
{
    public sealed class ReelChecks
    {
        [UnityTest]
        public IEnumerator ChangeClips()
        {
            var panel = GameObject.CreatePrimitive(PrimitiveType.Quad);
            var controller = new GameObject("Reel");
            var camera = new GameObject("View");
            try
            {
                var probe = controller.AddComponent<ReelTrial>();
                probe.view = camera.AddComponent<Camera>();
                probe.pattern = AssetDatabase.LoadAssetAtPath<VideoClip>("Assets/Patterns/Crossing.mp4");
                probe.tone = AssetDatabase.LoadAssetAtPath<VideoClip>("Assets/Patterns/Echo.mp4");
                probe.speaker = panel.AddComponent<AudioSource>();
                probe.speaker.playOnAwake = false;
                probe.speaker.mute = true;
                probe.panel = panel.GetComponent<Renderer>();
                var v = probe.screen = panel.AddComponent<VideoPlayer>();
                v.playOnAwake = false;
                v.renderMode = VideoRenderMode.MaterialOverride;
                v.targetMaterialRenderer = probe.panel;
                v.targetMaterialProperty = "_MainTex";
                v.audioOutputMode = VideoAudioOutputMode.None;
                v.clip = probe.pattern;
                var standby = probe.standby = panel.AddComponent<VideoPlayer>();
                standby.playOnAwake = false;
                standby.renderMode = VideoRenderMode.APIOnly;
                standby.audioOutputMode = VideoAudioOutputMode.None;
                standby.clip = probe.tone;
                float end = Time.realtimeSinceStartup + 45;
                while (!probe.complete && probe.failure == null && Time.realtimeSinceStartup < end)
                    yield return null;
                Debug.Log("Reel checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "Phase " + probe.phase + " after " + probe.checks + " checks " + probe.failure);
                Assert.AreEqual(54, probe.checks);
                Assert.AreEqual(120, probe.count);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                if (Application.isBatchMode && Application.productName == "PolySpecsFilms")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/reel.values"));
                    output.Write(probe.checks);
                    for (int i = 0; i < probe.count; i++) output.Write(probe.samples[i]);
                }
            }
            finally
            {
                var player = panel.GetComponent<VideoPlayer>();
                if (player) player.Stop();
                Object.Destroy(panel);
                Object.Destroy(controller);
                Object.Destroy(camera);
            }
        }
    }
}
#endif
