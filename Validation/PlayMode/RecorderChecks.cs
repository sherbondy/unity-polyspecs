#if UNITY_EDITOR
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    // Drive Unity's existing R / P shortcuts without changing the scene or
    // subscribing to the recorder. Empty updates are part of the recording.
    public sealed class RecorderChecks : InputTestFixture
    {
        [UnityTest]
        public IEnumerator OriginalScene()
        {
            var host = "Assets/Recorder/InputRecorderSample.unity";
            using var data = new MemoryStream();
            using var result = new BinaryWriter(data);
            var keys = InputSystem.AddDevice<Keyboard>();
            var operation = EditorSceneManager.LoadSceneAsyncInPlayMode(host, new LoadSceneParameters(LoadSceneMode.Additive));
            yield return operation;
            try
            {
                var scene = SceneManager.GetSceneByPath(host);
                var target = GameObject.Find("InputRecorder").GetComponent<InputRecorder>();
                Assert.AreEqual(host, target.gameObject.scene.path);
                Assert.IsTrue(scene.isLoaded);
                Assert.AreEqual("<Keyboard>/r", target.recordButtonPath);
                Assert.AreEqual("<Keyboard>/p", target.playButtonPath);
                int checks = 0;
                void Verify(bool expected) { checks++; Assert.IsTrue(expected, "Step " + checks); }
                void Step(Key? key = null)
                {
                    if (key.HasValue)
                        InputSystem.QueueStateEvent(keys, key == Key.None ? default : new KeyboardState(key.Value));
                    InputSystem.Update();
                    result.Write(target.captureIsRunning ? 1f : 0);
                    result.Write((float)target.eventCount);
                    result.Write((float)target.totalEventSizeInBytes);
                    result.Write(target.replayIsRunning ? 1f : 0);
                    result.Write((float)target.replayPosition);
                    result.Write(keys.aKey.isPressed ? 1f : 0);
                    result.Write(keys.rKey.isPressed ? 1f : 0);
                    result.Write(keys.pKey.isPressed ? 1f : 0);
                }
                Step(Key.R);
                Verify(target.captureIsRunning && keys.rKey.isPressed);
                Step(Key.None);
                Step(Key.A);
                Verify(keys.aKey.isPressed && target.eventCount >= 4);
                Step();
                Step(Key.None);
                Verify(!keys.aKey.isPressed);
                Step(Key.R);
                Verify(!target.captureIsRunning && keys.rKey.isPressed);
                Step(Key.None);
                Step(Key.P);
                Verify(target.replayIsRunning && keys.pKey.isPressed);
                Step();
                Verify(!keys.aKey.isPressed);
                Step();
                Verify(keys.aKey.isPressed);
                Step();
                Verify(keys.aKey.isPressed);
                Step();
                Verify(!keys.aKey.isPressed);
                Step();
                Verify(!target.replayIsRunning);
                Step();
                Verify(!target.captureIsRunning && !target.replayIsRunning && !keys.aKey.isPressed);
                Assert.AreEqual(11, checks);
                Assert.AreEqual(112 * sizeof(float), data.Length);
                Debug.Log("Recorder checks " + checks + ", measurements " + data.Length / sizeof(float));
                if (Application.isBatchMode && Application.productName == "PolySpecsEvents")
                {
                    Directory.CreateDirectory("Builds");
                    using var output = new BinaryWriter(File.Create("Builds/recorder.values"));
                    output.Write(checks);
                    output.Write(data.ToArray());
                }
            }
            finally
            {
                InputSystem.RemoveDevice(keys);
                if (SceneManager.GetSceneByPath(host).isLoaded) SceneManager.UnloadSceneAsync(host);
            }
        }
    }
}
#endif
