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
    public sealed class ProjectorChecks
    {
        // A 160 × 90 source on a 160 × 144 target leaves 27 blank
        // rows at either edge. Check the image, independent of the API.
        static bool HasFrame(RenderTexture target)
        {
            var old = RenderTexture.active;
            var copy = new Texture2D(160, 144, TextureFormat.RGBA32, false, true);
            try
            {
                RenderTexture.active = target;
                copy.ReadPixels(new Rect(0, 0, 160, 144), 0, 0, false);
                int bright = 0;
                foreach (int x in new[] { 12, 40, 66, 94, 120, 148 })
                {
                    foreach (int y in new[] { 5, 20, 124, 138 })
                        if (copy.GetPixel(x, y).maxColorComponent > 0.08f) return false;
                    foreach (int y in new[] { 34, 72, 109 })
                        if (copy.GetPixel(x, y).maxColorComponent > 0.2f) bright++;
                }
                return bright >= 9;
            }
            finally
            {
                RenderTexture.active = old;
                Object.Destroy(copy);
            }
        }

        [UnityTest]
        public IEnumerator PlayUrls()
        {
            var panel = GameObject.CreatePrimitive(PrimitiveType.Quad);
            var controller = new GameObject("Projector");
            var camera = new GameObject("View");
            camera.AddComponent<Camera>();
            try
            {
                var probe = controller.AddComponent<ProjectorTrial>();
                var port = int.Parse(File.ReadAllText("Inputs/film-port.txt"));
                if (port < 1024 || port > 65535) throw new System.Exception("Start the film lab on loopback first.");
                probe.origin = "http://127.0.0.1:" + port;
                probe.screen = panel.GetComponent<Renderer>();
                var v = probe.video = panel.AddComponent<VideoPlayer>();
                v.playOnAwake = false;
                v.renderMode = VideoRenderMode.RenderTexture;
                v.audioOutputMode = VideoAudioOutputMode.None;
                v.url = probe.origin + "/Crossing.mp4";
                float end = Time.realtimeSinceStartup + 45;
                bool image = false;
                while (!probe.complete && probe.failure == null && Time.realtimeSinceStartup < end)
                {
                    yield return null;
                    if (!image && probe.phase < 3 && v.targetTexture && v.frame >= 2)
                        image = HasFrame(v.targetTexture);
                }
                Debug.Log("Projector checks " + probe.checks + ", measurements " + probe.count);
                Assert.IsTrue(probe.complete, "Phase " + probe.phase + " after " + probe.checks + " checks " + probe.failure);
                Assert.IsTrue(image, "Expected color bars within the fitted video and black outside it.");
                Assert.AreEqual(28, probe.checks);
                Assert.AreEqual(59, probe.count);
                Assert.IsTrue(string.IsNullOrEmpty(probe.failure), probe.failure);
                if (Application.isBatchMode && Application.productName == "PolySpecsFilms")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/projector.values"));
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
