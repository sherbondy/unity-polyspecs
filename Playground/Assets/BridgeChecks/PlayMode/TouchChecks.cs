using System;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;
using UnityEngine.InputSystem.EnhancedTouch;
using UnityEngine.InputSystem.LowLevel;
using Contact = UnityEngine.InputSystem.EnhancedTouch.Touch;
using Phase = UnityEngine.InputSystem.TouchPhase;

namespace PolySpecs.Checks
{
    public class TouchChecks : InputTestFixture
    {
        [Serializable] class Capture
        {
            public int slots, history;
            public float tapRadius, tapTime, multiTapDelay;
            public List<Frame> frames = new List<Frame>();
        }
        [Serializable] class Frame
        {
            public double time;
            public List<Row> actions = new List<Row>();
            public List<Row> events = new List<Row>(), changes = new List<Row>(), active = new List<Row>(),
                fingers = new List<Row>(), controls = new List<Row>();
        }
        [Serializable] class Row
        {
            public double[] values;
            public Row(params double[] v) => values = v;
        }
        static Row State(TouchControl c) => new Row(
            c.touchId.ReadValue(), (int)c.phase.ReadValue(), c.position.x.ReadValue(), c.position.y.ReadValue(),
            c.delta.x.ReadValue(), c.delta.y.ReadValue(), c.press.isPressed ? 1 : 0,
            c.startPosition.x.ReadValue(), c.startPosition.y.ReadValue(), c.startTime.ReadValue(), c.pressure.ReadValue(),
            c.tapCount.ReadValue(), c.tap.wasPressedThisFrame ? 1 : 0, c.press.wasPressedThisFrame ? 1 : 0, c.press.wasReleasedThisFrame ? 1 : 0);
        static Row Record(Contact t) => new Row(
            t.touchId, (int)t.phase, t.screenPosition.x, t.screenPosition.y, t.delta.x, t.delta.y,
            t.finger.index, t.startScreenPosition.x, t.startScreenPosition.y, t.startTime, t.pressure,
            t.tapCount, t.isTap ? 1 : 0, t.time, t.history.Count);

        [Test] public void RecordEnhancedAndRawTouches()
        {
            InputSystem.actions?.Disable();
            var display = InputSystem.AddDevice<Touchscreen>();
            EnhancedTouchSupport.Enable();
            EnhancedTouchSupport.Enable();
            EnhancedTouchSupport.Disable();
            Assert.That(EnhancedTouchSupport.enabled);
            var c = new Capture {
                slots = display.touches.Count, history = Contact.maxHistoryLengthPerFinger,
                tapRadius = InputSystem.settings.tapRadius, tapTime = InputSystem.settings.defaultTapTime,
                multiTapDelay = InputSystem.settings.multiTapDelayTime
            };
            var frame = new Frame();
            using var whole = new InputAction("Whole", InputActionType.Value, "<Touchscreen>/touch*");
            using var pass = new InputAction("Pass", InputActionType.PassThrough, "<Touchscreen>/touch*");
            using var presses = new InputAction("Press", InputActionType.Button, "<Touchscreen>/touch*/press");
            void Event(InputAction.CallbackContext ctx)
            {
                var t = ctx.control as TouchControl ?? (TouchControl)ctx.control.parent;
                frame.actions.Add(new Row(ctx.action == whole ? 0 : ctx.action == pass ? 1 : 2,
                    (int)ctx.phase, t.touchId.ReadValue(), (int)t.phase.ReadValue(),
                    t.position.x.ReadValue(), t.position.y.ReadValue(),
                    ctx.action.IsPressed() ? 1 : 0, t.delta.x.ReadValue(), t.delta.y.ReadValue(),
                    t.tap.isPressed ? 1 : 0, t.tapCount.ReadValue()));
            }
            foreach (var a in new[] {whole, pass, presses}) {
                a.started += Event;
                a.performed += Event;
                a.canceled += Event;
                a.Enable();
            }
            void Changed(Finger f) => frame.changes.Add(Record(f.currentTouch));
            Contact.onFingerDown += Changed;
            Contact.onFingerMove += Changed;
            Contact.onFingerUp += Changed;
            try {
                currentTime = 0;
                void Send(int id, Phase phase, int x, int y, float pressure = 1)
                {
                    var state = new TouchState { touchId = id, phase = phase, position = new Vector2(x,y), pressure = pressure };
                    InputSystem.QueueStateEvent(display, state, currentTime);
                    frame.events.Add(new Row(id, (int)phase, x, y, pressure));
                }
                void Read(double dt = .05)
                {
                    frame.time = currentTime;
                    InputSystem.Update();
                    foreach (var t in Contact.activeTouches) frame.active.Add(Record(t));
                    foreach (var f in Contact.activeFingers) frame.fingers.Add(new Row(
                        f.index, f.currentTouch.touchId, (int)f.currentTouch.phase, f.touchHistory.Count,
                        f.screenPosition.x, f.screenPosition.y, f.currentTouch.delta.x, f.currentTouch.delta.y));
                    frame.controls.Add(State(display.primaryTouch));
                    for (int i = 0; i < 3; ++i) frame.controls.Add(State(display.touches[i]));
                    c.frames.Add(frame);
                    frame = new Frame();
                    currentTime += dt;
                }
                Read();
                Send(1,Phase.Began,72,160,.5f); Read();
                Send(1,Phase.Moved,80,160); Send(1,Phase.Moved,100,155); Read();
                Read();
                Send(2,Phase.Began,512,256); Read();
                Send(2,Phase.Moved,502,254); Send(1,Phase.Moved,120,154); Read();
                Send(1,Phase.Ended,121,153,0); Read();
                Send(2,Phase.Moved,500,260); Read();
                Send(3,Phase.Began,192,132); Send(2,Phase.Canceled,500,260,0); Read();
                Send(3,Phase.Ended,195,130,0); Read();
                Read();
                Send(4,Phase.Began,200,190); Send(4,Phase.Ended,200,191,0); Read();
                Read();
                Read();
                Send(5,Phase.Began,202,192); Send(5,Phase.Moved,212,196); Read();
                Read();
                Send(5,Phase.Moved,214,204); Send(5,Phase.Ended,240,210,0); Read();
                Read();
                Send(6,Phase.Began,30,60); Send(7,Phase.Began,270,92); Read();
                Send(7,Phase.Ended,270,92,0); Send(8,Phase.Began,272,93); Read();
                Send(6,Phase.Ended,30,60,0); Send(8,Phase.Ended,272,93,0); Read();
                Read(.9);
                Read();
                Send(9,Phase.Began,100,80); Send(9,Phase.Canceled,100,80,0); Read();
                Read();
                Read();
                Send(10,Phase.Began,90,90); Send(10,Phase.Ended,91,91,0);
                Send(11,Phase.Began,90,90); Send(11,Phase.Ended,91,91,0); Read();
                Read();
                Read();
#if UNITY_EDITOR
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/touch-reference.json", JsonUtility.ToJson(c));
#endif
                Assert.That(c.frames[3].active[0].values[1], Is.EqualTo((int)Phase.Stationary));
                Assert.That(c.frames[4].active.Count, Is.EqualTo(2));
                Assert.That(c.frames[11].active[0].values[1], Is.EqualTo((int)Phase.Began));
                Assert.That(c.frames[12].active[0].values[1], Is.EqualTo((int)Phase.Ended));
                Assert.That(c.frames[13].active, Is.Empty);
            }
            finally {
                foreach (var a in new[] {whole, pass, presses}) {
                    a.started -= Event;
                    a.performed -= Event;
                    a.canceled -= Event;
                    a.Disable();
                }
                Contact.onFingerDown -= Changed;
                Contact.onFingerMove -= Changed;
                Contact.onFingerUp -= Changed;
                EnhancedTouchSupport.Disable();
                InputSystem.RemoveDevice(display);
            }
        }
    }
}
