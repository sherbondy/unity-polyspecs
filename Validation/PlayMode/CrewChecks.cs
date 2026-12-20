#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using Unity.Cinemachine;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.UIElements;
using Object = UnityEngine.Object;

namespace PolySpecs.Measurements
{
    // Keep the sample scene, prefab, persistent listeners, Cinemachine
    // scripts and control maps unchanged. Inject two virtual controllers.
    public sealed class CrewChecks : InputTestFixture
    {
        readonly List<float> values = new();
        int checks;

        void Check(bool valid, string label)
        {
            checks++;
            Assert.IsTrue(valid, label);
        }
        void Record(params float[] readings) => values.AddRange(readings);
        static void Move(Gamepad pad, float x=0, float z=0, float trigger=0)
        {
            InputSystem.QueueStateEvent(pad, new GamepadState {
                leftStick=new Vector2(x,z), rightTrigger=trigger
            });
            InputSystem.Update();
        }
        static void Join(Gamepad pad)
        {
            Move(pad, trigger:1);
            Move(pad);
        }
        void Read(PlayerInputManager manager, params InputDevice[] pads)
        {
            Check(PlayerInputManager.instance == manager, "manager");
            Check(manager.playerCount == pads.Length && PlayerInput.all.Count == pads.Length, "players");
            Check(manager.splitScreen && manager.joiningEnabled, "split screen");
            Record(manager.playerCount);
            var cameras = new HashSet<Camera>();
            var actions = new HashSet<InputActionAsset>();
            foreach (var pad in pads)
            {
                var p = PlayerInput.FindFirstPairedToDevice(pad);
                var mouse = pad is Mouse;
                Check(p != null && p.devices.Count == (mouse ? 2 : 1) && p.devices.Any(d=>d==pad)
                    && (!mouse || p.devices.Any(d=>d is Keyboard)), "device pairing");
                Check(p.currentControlScheme == (mouse ? "Keyboard&Mouse" : "Gamepad") && p.currentActionMap.name == "CM Default", "action map");
                Check(actions.Add(p.actions), "per-player action assets");
                Check(p.camera && cameras.Add(p.camera), "per-player camera");
                var brain = p.camera.GetComponent<CinemachineBrain>();
                var rig = p.transform.root.GetComponentInChildren<CinemachineCamera>();
                Check(brain && rig && rig.OutputChannel == brain.ChannelMask, "channels");
                Check(ReferenceEquals(brain.ActiveVirtualCamera, rig), "active virtual camera");
                var stick = p.actions["Move"].ReadValue<Vector2>();
                var r = p.camera.rect;
                Record(p.playerIndex, p.splitScreenIndex, r.x, r.y, r.width, r.height,
                    (int)brain.ChannelMask, (int)rig.OutputChannel, stick.x, stick.y);
            }
        }

        [UnityTest]
        public IEnumerator JoinAndSplit()
        {
            checks=0;values.Clear();
            var original=SceneManager.GetActiveScene();
            var path=Directory.GetFiles("Assets/Samples/Cinemachine","Split Screen Multiplayer.unity",
                SearchOption.AllDirectories).Single();
            var left=InputSystem.AddDevice<Gamepad>();
            var right=InputSystem.AddDevice<Gamepad>();
            var mouse=InputSystem.AddDevice<Mouse>();
            InputSystem.AddDevice<Keyboard>();
            var scene=EditorSceneManager.LoadSceneAsyncInPlayMode(path,new LoadSceneParameters(LoadSceneMode.Additive));
            while(!scene.isDone) yield return null;
            var game=SceneManager.GetSceneByPath(path);
            Check(game.isLoaded && SceneManager.SetActiveScene(game), "scene");
            yield return null;
            var document = Object.FindFirstObjectByType<UIDocument>();
            Check(document && document.rootVisualElement != null, "help document");
            var close = document.rootVisualElement.Q<Button>("HelpTextBox__CloseButton");
            Check(close != null && close.visible, "help");
            using (var click = ClickEvent.GetPooled())
            {
                click.target = close;
                close.SendEvent(click);
            }
            yield return null;
            var manager=PlayerInputManager.instance;
            Check(manager != null, "scene manager");
            Debug.Log("Join through " + manager.joinAction.action + " on " +
                string.Join(", ", manager.joinAction.action.bindings.Select(b=>b.effectivePath)));
            Read(manager);
            Join(left);
            for(int i=0;i<5;i++)yield return null;
            Read(manager,left);
            Join(left);
            yield return null;
            Check(manager.playerCount==1,"already joined");
            Join(right);
            for(int i=0;i<5;i++)yield return null;
            Read(manager,left,right);
            Move(left,1);Move(right,0,-1);
            yield return null;
            Read(manager,left,right);
            Move(left);Move(right);
            // The same left-button event used for the Help button is bound
            // to Player/Fire. It legitimately joins a third local player.
            Press(mouse.leftButton);
            yield return null;
            Release(mouse.leftButton);
            for(int i=0;i<5;i++)yield return null;
            Read(manager,left,right,mouse);
            Object.Destroy(PlayerInput.FindFirstPairedToDevice(left).transform.root.gameObject);
            for(int i=0;i<3;i++)yield return null;
            Read(manager,right,mouse);
            Check(PlayerInput.FindFirstPairedToDevice(left)==null,"left is unpaired");
            Assert.AreEqual(84,checks);
            Assert.AreEqual(106,values.Count);
            Debug.Log("Crew checks " + checks + ", measurements " + values.Count);
            if (Application.isBatchMode && Application.productName=="Rigs")
            {
                Directory.CreateDirectory("Builds");
                using var output = new BinaryWriter(File.Create("Builds/crew.values"));
                output.Write(checks);
                foreach(var value in values) output.Write(value);
            }
            SceneManager.SetActiveScene(original);
            yield return SceneManager.UnloadSceneAsync(game);
        }
    }
}
#endif
