#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class InputClockObserver : MonoBehaviour
    {
        internal Action<string> observe;
        void FixedUpdate()=>observe?.Invoke("fixed");
        void Update()=>observe?.Invoke("update");
    }

    // Observe Unity's actual player loop, including the state seen by callbacks.
    // Keyboard input is isolated to the device created by this test.
    public sealed class InputClockChecks
    {
        [Serializable] public sealed class Sample
        {
            public string phase;
            public int mode,frame,kind,step;
            public float fixedTime;
            public double unscaled,fixedUnscaled;
            public float scale,delta,unscaledDelta,fixedUnscaledDelta;
            public double time,real;
            public bool down,edge,render,performed;
        }

        [UnityTest] public IEnumerator ObserveInput()
        {
            var oldMode=InputSystem.settings.updateMode;
            var oldEditor=InputSystem.settings.editorInputBehaviorInPlayMode;
            var oldFocus=InputSystem.settings.backgroundBehavior;
            var oldRate=Time.captureDeltaTime;
            var oldStep=Time.fixedDeltaTime;
            var oldScale=Time.timeScale;
            var go=new GameObject("Input timing");
            var probe=go.AddComponent<InputClockObserver>();
            var samples=new List<Sample>();
            var keyboard=InputSystem.AddDevice<Keyboard>();
            using var controls=new InputActionMap("clock");
            var action=controls.AddAction("press",InputActionType.Button,"<Keyboard>/a");
            controls.devices=new InputDevice[]{keyboard};
            action.Enable();
            uint origin=InputState.updateCount;
            int start=Time.frameCount;
            void Read(string phase)
            {
                var type=InputState.currentUpdateType;
                if(type!=InputUpdateType.Dynamic&&type!=InputUpdateType.Fixed&&type!=InputUpdateType.Manual)return;
                samples.Add(new Sample{phase=phase,mode=(int)InputSystem.settings.updateMode,
                    frame=Time.frameCount-start,fixedTime=Time.fixedTime,scale=Time.timeScale,
                    time=Time.timeAsDouble,real=Time.realtimeSinceStartupAsDouble,delta=Time.deltaTime,unscaledDelta=Time.unscaledDeltaTime,fixedUnscaledDelta=Time.fixedUnscaledDeltaTime,
                    unscaled=Time.unscaledTimeAsDouble,fixedUnscaled=Time.fixedUnscaledTimeAsDouble,
                    kind=(int)type,step=(int)(InputState.updateCount-origin),
                    down=keyboard.aKey.isPressed,edge=action.WasPressedThisFrame(),
                    render=action.WasPressedThisDynamicUpdate(),performed=action.WasPerformedThisFrame()});
            }
            void Before()=>Read("before");
            void After()=>Read("after");
            try
            {
                InputSystem.settings.editorInputBehaviorInPlayMode=InputSettings.EditorInputBehaviorInPlayMode.AllDeviceInputAlwaysGoesToGameView;
                InputSystem.settings.backgroundBehavior=InputSettings.BackgroundBehavior.IgnoreFocus;
                InputSystem.EnableDevice(keyboard);
                Time.timeScale=1;
                Time.fixedDeltaTime=.02f;
                Time.captureDeltaTime=.05f;
                probe.observe=Read;
                InputSystem.onBeforeUpdate+=Before;
                InputSystem.onAfterUpdate+=After;
                foreach(var mode in new[]{InputSettings.UpdateMode.ProcessEventsInDynamicUpdate,
                    InputSettings.UpdateMode.ProcessEventsInFixedUpdate,InputSettings.UpdateMode.ProcessEventsManually}){
                    InputSystem.settings.updateMode=mode;
                    yield return null;
                    yield return null;
                    var begin=samples.Count;
                    Assert.IsTrue(keyboard.enabled);
                    InputSystem.QueueStateEvent(keyboard,new KeyboardState(Key.A));
                    if(mode==InputSettings.UpdateMode.ProcessEventsManually){
                        yield return null;
                        Assert.IsFalse(keyboard.aKey.isPressed);
                        InputSystem.Update();
                        Assert.IsTrue(action.WasPressedThisFrame());
                        Assert.IsFalse(action.WasPressedThisDynamicUpdate());
                        InputSystem.Update();
                        Assert.IsFalse(action.WasPressedThisFrame());
                        yield return null;
                        Assert.IsTrue(action.WasPressedThisDynamicUpdate());
                    }else{
                        for(int i=0;i<600&&!keyboard.aKey.isPressed;i++)yield return null;
                        Assert.IsTrue(keyboard.aKey.isPressed,mode.ToString());
                        var batch=samples.Skip(begin).ToList();
                        var press=batch.First(x=>x.phase=="after"&&x.edge);
                        var same=batch.Where(x=>x.frame==press.frame).ToList();
                        Assert.AreEqual((int)mode,press.kind);
                        Assert.AreEqual(1,same.Count(x=>x.phase=="after"&&x.edge));
                        Assert.IsTrue(same.Last(x=>x.phase=="update").render);
                        if(mode==InputSettings.UpdateMode.ProcessEventsInDynamicUpdate)
                            Assert.IsTrue(same.FindLastIndex(x=>x.phase=="fixed")<same.IndexOf(press));
                        else
                            Assert.AreEqual("fixed",same[same.IndexOf(press)+1].phase);
                    }
                    InputSystem.QueueStateEvent(keyboard,new KeyboardState());
                    if(mode==InputSettings.UpdateMode.ProcessEventsManually)InputSystem.Update();
                    for(int i=0;i<600&&keyboard.aKey.isPressed;i++)yield return null;
                    Assert.IsFalse(keyboard.aKey.isPressed,mode.ToString());
                }
                InputSystem.settings.updateMode=InputSettings.UpdateMode.ProcessEventsInFixedUpdate;
                Time.timeScale=0;
                for(int i=0;i<4;i++)yield return null;
                Time.timeScale=.5f;
                for(int i=0;i<5;i++)yield return null;
                Time.timeScale=2;
                for(int i=0;i<3;i++)yield return null;
                var fixedSamples=samples.Where(s=>s.phase=="fixed").ToList();
                Assert.IsTrue(fixedSamples.All(s=>Math.Abs(s.unscaled-s.fixedUnscaled)<1e-6));
                Sample previous=null;
                foreach(var f in fixedSamples){
                    var update=samples.FirstOrDefault(s=>s.phase=="update"&&s.frame==f.frame);
                    if(update==null||f.scale==0)continue;
                    Assert.AreEqual(update.unscaled-(update.time-f.time)/f.scale,f.unscaled,1e-6);
                    if(previous!=null)Assert.AreEqual(f.fixedUnscaled-previous.fixedUnscaled,f.unscaledDelta,1e-5);
                    previous=f;
                }
            }
            finally
            {
                InputSystem.onBeforeUpdate-=Before;
                InputSystem.onAfterUpdate-=After;
                probe.observe=null;
                Time.timeScale=oldScale;
                Time.captureDeltaTime=oldRate;
                Time.fixedDeltaTime=oldStep;
                InputSystem.settings.updateMode=oldMode;
                InputSystem.settings.editorInputBehaviorInPlayMode=oldEditor;
                InputSystem.settings.backgroundBehavior=oldFocus;
                action.Disable();
                InputSystem.RemoveDevice(keyboard);
                UnityEngine.Object.Destroy(go);
                if(Application.isBatchMode){
                    Directory.CreateDirectory("Builds");
                    File.WriteAllLines("Builds/input-clock.ndjson",samples.Select(s=>JsonUtility.ToJson(s)));
                }
            }
            Assert.Greater(samples.Count,20);
        }
    }
}
#endif
