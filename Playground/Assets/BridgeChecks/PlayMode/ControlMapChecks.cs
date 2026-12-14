using System;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class ControlMapChecks : InputTestFixture
    {
        [Serializable] class Data
        {
            public int[] facts;
            public string[] text;
            public int presses,releases,mapEvents,global,complete,abort;
        }
        [Test] public void CompareLabelsOverridesAndOperations()
        {
            InputSystem.actions?.Disable();
            var key=InputSystem.AddDevice<Keyboard>();
            var pad=InputSystem.AddDevice<Gamepad>();
            var profile=ControlMapProbe.CreateProfile();
            var go=new GameObject("Bindings");
            go.SetActive(false);
            var probe=go.AddComponent<ControlMapProbe>();probe.profile=profile;
            void Send(float delta,params Key[] keys){
                currentTime+=delta;
                InputSystem.QueueStateEvent(key,new KeyboardState(keys));
                InputSystem.Update();
            }
            try{
                go.SetActive(true);
                probe.Inspect();
                var launch=profile["Launch"];
                probe.command=1;probe.Step();
                Assert.IsFalse(launch.enabled);
                Send(.01f,Key.Enter);Send(.07f);
                Assert.IsFalse(launch.enabled,launch.bindings[0].effectivePath);
                Send(.01f,Key.Q);
                currentTime+=.06;InputSystem.Update();
                Assert.IsTrue(launch.enabled);
                Assert.IsFalse(launch.IsPressed());
                Assert.AreEqual(0,probe.presses);
                Send(.01f);Send(.01f,Key.Q);Send(.01f);
                probe.command=1;probe.Step();Send(.01f,Key.Escape);Send(.01f);
                probe.command=3;probe.Step();currentTime+=.15;InputSystem.Update();
                probe.command=1;probe.Step();probe.command=2;probe.Step();
                var data=new Data{facts=probe.facts[..probe.count],text=probe.text[..probe.used],
                    presses=probe.presses,releases=probe.releases,mapEvents=probe.mapEvents,
                    global=probe.global,complete=probe.complete,abort=probe.abort};
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/remap-reference.json",JsonUtility.ToJson(data));
                Assert.That(data.facts,Is.All.EqualTo(1));
                Assert.AreEqual(1,probe.presses);Assert.AreEqual(1,probe.releases);
                Assert.AreEqual(3,probe.mapEvents);Assert.AreEqual(1,probe.global);
                Assert.AreEqual(1,probe.complete);Assert.AreEqual(3,probe.abort);
                Assert.AreEqual("<Keyboard>/q",launch.bindings[0].effectivePath);
            }finally{
                Object.DestroyImmediate(go);
                Object.DestroyImmediate(profile);
                InputSystem.RemoveDevice(pad);InputSystem.RemoveDevice(key);
            }
        }
    }
}
