#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Samples.RebindUI;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Checks
{
    public sealed class RemappingChecks : InputTestFixture
    {
        Scene scene;
        float scale;
        CursorLockMode cursor;
        bool visible;
        bool hasValue, prepared;
        string value;
        InputActionAsset actions;
        bool hadSensitivity;
        float sensitivity;
        const string SensitivityKey = "lookSensitivity";
        const string Preference = "rebinds";

        [Serializable]
        public sealed class Frame
        {
            public string step, firePath, moveKeys, fireDisplay, moveDisplay, prompt, focus;
            public int level, x, y, sliderValue, resetNotifications, resetRefreshes;
            public bool menu, overlay, firing, shot, gameplayEnabled, uiEnabled;
        }

        [Serializable]
        public sealed class Run
        {
            public string unity = Application.unityVersion;
            public List<Frame> frames = new List<Frame>();
        }

        [UnityTearDown]
        public IEnumerator Close()
        {
            if (!prepared) yield break;
            if (scene.isLoaded && SceneManager.sceneCount > 1) yield return SceneManager.UnloadSceneAsync(scene);
            if (actions) actions.RemoveAllBindingOverrides();
            if (hasValue) PlayerPrefs.SetString(Preference, value);
            else PlayerPrefs.DeleteKey(Preference);
            if (hadSensitivity) PlayerPrefs.SetFloat(SensitivityKey, sensitivity);
            else PlayerPrefs.DeleteKey(SensitivityKey);
            Time.timeScale = scale;
            Cursor.lockState = cursor;
            Cursor.visible = visible;
        }

        [UnityTest]
        public IEnumerator RebindAndPlay()
        {
            scale = Time.timeScale;
            cursor = Cursor.lockState;
            visible = Cursor.visible;
            hasValue = PlayerPrefs.HasKey(Preference);
            value = PlayerPrefs.GetString(Preference);
            Assert.IsTrue(Application.isBatchMode, "Use a disposable project with an empty sample preference");
            Assert.IsFalse(hasValue, "Use an empty project for this capture");
            hadSensitivity = PlayerPrefs.HasKey(SensitivityKey);
            sensitivity = PlayerPrefs.GetFloat(SensitivityKey, 1f);
            prepared = true;
            PlayerPrefs.SetFloat(SensitivityKey, 1f);
            var run = new Run();
            currentTime = 5;
            var board = InputSystem.AddDevice<Keyboard>();
            InputSystem.AddDevice<Mouse>();
            var pad = InputSystem.AddDevice<Gamepad>();
            var path = AssetDatabase.FindAssets("RebindingUISampleScene t:Scene", new[] { "Assets/Samples" })
                .Select(AssetDatabase.GUIDToAssetPath).Single(s => s.EndsWith("/RebindingUISampleScene.unity", StringComparison.Ordinal));
            scene = EditorSceneManager.LoadSceneInPlayMode(path, new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;
            yield return null;
            var manager = scene.GetRootGameObjects().SelectMany(o => o.GetComponentsInChildren<RebindUIGameManager>(true)).Single();
            var pilot = manager.gameplayManager.GetComponentInChildren<Player>(true);
            Assert.IsNotNull(pilot);
            actions = manager.actions;
            var fire = actions.FindAction("Gameplay/Fire", true);
            var move = actions.FindAction("Gameplay/Move", true);
            var ui = actions.FindActionMap("UI", true);
            var controls = manager.menu.GetComponentsInChildren<RebindActionUI>(true);
            RebindActionUI Pick(InputAction a, string binding) => controls.Single(v =>
                v.ResolveActionAndBinding(out var item, out int ix) && item == a && item.bindings[ix].path == binding);
            var shoot = Pick(fire, "<Mouse>/leftButton");
            var axes = Pick(move, "2DVector");

            var system = scene.GetRootGameObjects().SelectMany(o => o.GetComponentsInChildren<UnityEngine.EventSystems.EventSystem>(true)).Single();
            var slider = manager.menu.GetComponentsInChildren<UnityEngine.UI.Slider>(true).Single(s => s.transform.parent.name == "Sensitivity");

            int refreshes = 0, resolves = 0;
            void Record(string step)
            {
                var overlay = shoot.rebindOverlay && shoot.rebindOverlay.activeInHierarchy;
                bool nav = step == "menu" || step.StartsWith("nav-", StringComparison.Ordinal);
                var selected = system.currentSelectedGameObject;
                run.frames.Add(new Frame {
                    focus = nav && selected ? selected.transform.parent.name + "/" + selected.name : "",
                    sliderValue = nav ? Mathf.RoundToInt(slider.value * 1000f) : 0,
                    step = step,
                    resetNotifications = step == "reset" ? resolves : 0,
                    resetRefreshes = step == "reset" ? refreshes : 0,
                    menu = manager.menu.activeInHierarchy,
                    overlay = overlay,
                    gameplayEnabled = fire.enabled,
                    uiEnabled = ui.enabled,
                    prompt = overlay ? shoot.rebindPrompt.text : "",
                    firePath = fire.bindings[0].effectivePath,
                    moveKeys = string.Join(" ", move.bindings.Where(b => b.isPartOfComposite).Select(b => b.effectivePath)),
                    fireDisplay = shoot.bindingText ? shoot.bindingText.text : "",
                    moveDisplay = axes.bindingText ? axes.bindingText.text : "",
                    firing = pilot.firing,
                    shot = step == "shot" && Resources.FindObjectsOfTypeAll<Bullet>().Any(b => b.gameObject.scene.IsValid() && b.gameObject.activeInHierarchy),
                    level = manager.gameplayManager.level,
                    x = Mathf.RoundToInt(pilot.move.x * 1000f),
                    y = Mathf.RoundToInt(pilot.move.y * 1000f)
                });
            }
            void Assign(UnityEngine.InputSystem.Controls.KeyControl key)
            {
                var operation = shoot.ongoingRebind ?? axes.ongoingRebind;
                Assert.IsNotNull(operation, key.path);
                Assert.IsTrue(operation.started, key.path);
                currentTime += 0.1;
                // InputTestFixture queues key events in coroutine tests. Process
                // the press before starting the wait for competing candidates.
                Press(key);
                InputSystem.Update();
                Assert.AreSame(key, operation.selectedControl,
                    $"Assignment {key.path}, expected {operation.expectedControlType}, {operation.candidates.Count} candidates at {currentTime}");
                currentTime += 0.2;
                InputSystem.Update();
                Assert.AreNotSame(operation, shoot.ongoingRebind ?? axes.ongoingRebind,
                    $"Unresolved {key.path} at {currentTime} after {operation.startTime}");
                Release(key);
                InputSystem.Update();
            }

            // The batch Editor has no focused game window. Give the sample the
            // same focus state it gets when a player enters the foreground.
            manager.gameplayManager.paused = false;
            for (int frame = 0; frame < 12 && manager.gameplayManager.level == 0; ++frame)
                yield return null;
            Assert.AreEqual(1, manager.gameplayManager.level);
            Record("play");
            Press(board.wKey);
            yield return null;
            Assert.AreEqual(1f, pilot.move.y);
            Record("move");
            Release(board.wKey);
            yield return null;
            Press(board.escapeKey);
            yield return null;
            Release(board.escapeKey);
            InputSystem.Update();
            Assert.IsTrue(manager.menu.activeInHierarchy);
            Record("menu");
            Press(board.downArrowKey);
            yield return null;
            Release(board.downArrowKey);
            yield return null;
            Record("nav-slider");
            Assert.AreSame(slider.gameObject, system.currentSelectedGameObject, run.frames.Last().focus);
            Press(board.rightArrowKey);
            yield return null;
            Release(board.rightArrowKey);
            yield return null;
            Record("nav-value");
            Assert.AreEqual(1200, run.frames.Last().sliderValue);
            Press(pad.dpad.down);
            yield return null;
            Release(pad.dpad.down);
            yield return null;
            Record("nav-fire");
            Assert.IsTrue(system.currentSelectedGameObject.transform.IsChildOf(shoot.transform), run.frames.Last().focus);
            Press(pad.buttonSouth);
            yield return null;
            Release(pad.buttonSouth);
            yield return null;
            Assert.IsNotNull(shoot.ongoingRebind);
            Record("fire-wait");
            Press(pad.leftShoulder);
            InputSystem.Update();
            currentTime += 0.2;
            InputSystem.Update();
            Assert.IsNotNull(shoot.ongoingRebind);
            Assert.IsNull(shoot.ongoingRebind.selectedControl);
            Record("wrong-device");
            Release(pad.leftShoulder);
            InputSystem.Update();
            Assign(board.fKey);
            yield return null;
            Record("fire-bound");
            Assert.AreEqual("<Keyboard>/f", fire.bindings[0].effectivePath);
            axes.StartInteractiveRebind();
            Record("up");
            Assign(board.iKey);
            Record("down");
            Assign(board.kKey);
            Record("left");
            Assign(board.jKey);
            Record("right");
            Assign(board.lKey);
            yield return null;
            Assert.IsNull(axes.ongoingRebind);
            Assert.AreEqual("<Keyboard>/l", move.bindings[5].effectivePath);
            Record("move-bound");
            var save = scene.GetRootGameObjects().SelectMany(o => o.GetComponentsInChildren<RebindSaveLoad>(true)).Single();
            save.Save();
            var reset = manager.menu.GetComponentsInChildren<UnityEngine.UI.Button>(true).Single(b => b.name == "ResetAll");
            foreach (var item in controls)
                item.updateBindingUIEvent.AddListener((_, __, ___, ____) => ++refreshes);
            void Count(object obj, InputActionChange change)
            {
                if (change == InputActionChange.BoundControlsChanged) ++resolves;
            }
            InputSystem.onActionChange += Count;
            try { reset.onClick.Invoke(); }
            finally { InputSystem.onActionChange -= Count; }
            Assert.AreEqual(12, resolves);
            Assert.AreEqual(117, refreshes);
            Assert.AreEqual("<Mouse>/leftButton", fire.bindings[0].effectivePath);
            Assert.AreEqual("<Keyboard>/w", move.bindings[2].effectivePath);
            Record("reset");
            save.Load();
            Record("load");
            Assert.AreEqual("<Keyboard>/i", move.bindings[2].effectivePath);
            shoot.StartInteractiveRebind();
            Record("cancel-wait");
            shoot.rebindCancelButton.onClick.Invoke();
            Assert.IsNull(shoot.ongoingRebind);
            Record("cancel");
            Press(board.escapeKey);
            yield return null;
            Release(board.escapeKey);
            InputSystem.Update();
            manager.gameplayManager.paused = false;
            Record("resume");
            Assert.IsFalse(manager.menu.activeInHierarchy);
            Press(board.fKey);
            yield return null;
            Record("shot");
            Assert.IsTrue(pilot.firing);
            Assert.IsTrue(run.frames.Last().shot);
            Release(board.fKey);
            yield return null;
            Record("release");
            Assert.IsFalse(pilot.firing);
            Press(board.wKey);
            yield return null;
            Record("old-key");
            Assert.AreEqual(Vector2.zero, pilot.move);
            Release(board.wKey);
            Press(board.lKey);
            yield return null;
            Record("new-key");
            Assert.AreEqual(1f, pilot.move.x);
            Release(board.lKey);
            yield return null;
            Press(board.escapeKey);
            yield return null;
            Release(board.escapeKey);
            InputSystem.Update();
            axes.ResetToDefault();
            shoot.ResetToDefault();
            Record("defaults");
            Assert.AreEqual("<Mouse>/leftButton", fire.bindings[0].effectivePath);
            Assert.AreEqual("<Keyboard>/d", move.bindings[5].effectivePath);
            Press(board.escapeKey);
            yield return null;
            Release(board.escapeKey);
            InputSystem.Update();
            manager.gameplayManager.paused = false;
            Press(board.dKey);
            yield return null;
            Record("original");
            Assert.AreEqual(1f, pilot.move.x);
            Release(board.dKey);
            Directory.CreateDirectory("Builds/Captures");
            File.WriteAllText("Builds/Captures/remapping.json", JsonUtility.ToJson(run, true));
        }
    }
}
#endif
