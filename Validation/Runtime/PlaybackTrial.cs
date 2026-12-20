using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.InputSystem.Utilities;
using UnityEngine.InputSystem.XR;
using UnityEngine.XR.Hands;

// Exercise Unity's Input Recorder sample and a second, independent trace.
// The signed run and Play Mode both receive the same synthetic state changes.
public sealed class PlaybackTrial : MonoBehaviour
{
    public InputRecorder recorder;
    public bool complete;
    [System.NonSerialized] public string failure;
    public int checks, count;
    public float[] samples = new float[384];
    Keyboard keys;
    Mouse mouse;
    Gamepad pad;
    int changes, played, recorded, started, stopped, transitions;
    int pressesB, releasesB;
    int pressed, released, states, masked, frames, deltas, before, after;
    InputAction move;

    void Measure(float value) => samples[count++] = value;
    void Check(bool ok, string what)
    {
        checks++;
        if (!ok && failure == null) failure = what;
    }

    void Change(InputRecorder.Change kind)
    {
        changes++;
        if (kind == InputRecorder.Change.EventCaptured) recorded++;
        if (kind == InputRecorder.Change.EventPlayed) played++;
        if (kind == InputRecorder.Change.CaptureStarted) started++;
        if (kind == InputRecorder.Change.CaptureStopped) stopped++;
        Measure((int)kind);
    }

    void OnInput(InputEventPtr e, InputDevice d)
    {
        if (d != keys && d != mouse && d != pad) return;
        if (e.IsA<DeltaStateEvent>()) deltas++;
        if (!e.IsA<StateEvent>()) return;
        states++;
        if (d != keys) return;
        if (keys.bKey.ReadValueFromEvent(e) > 0)
        {
            e.handled = true;
            masked++;
        }
    }

    void Press(InputAction.CallbackContext context) { pressed++; Measure(context.ReadValue<float>()); }
    void Release(InputAction.CallbackContext context) { released++; Measure(context.ReadValue<float>()); }
    void PressB(InputAction.CallbackContext context) { pressesB++; }
    void ReleaseB(InputAction.CallbackContext context) { releasesB++; }
    void Begin() { before++; }
    void End() { after++; }
    void PlayStep(InputEventPtr e) { transitions++; Measure(e.sizeInBytes); }

    void KeyStep(params Key[] buttons)
    {
        InputSystem.QueueStateEvent(keys, new KeyboardState(buttons));
        InputSystem.Update();
    }

    void RecordKeys()
    {
        recorder.changeEvent.AddListener(Change);
        recorder.devicePath = "<Keyboard>{PlaybackTrial}";
        recorder.recordFrames = true;
        recorder.recordStateEventsOnly = false;
        recorder.simulateOriginalTimingOnReplay = false;
        recorder.replayOnNewDevices = false;
        recorder.StartCapture();
        Check(recorder.captureIsRunning && recorder.capture.enabled && !recorder.replayIsRunning, "start");
        KeyStep(Key.A);
        Check(keys.aKey.isPressed && move.IsPressed(), "press");
        InputSystem.QueueStateEvent(pad, new GamepadState(GamepadButton.South));
        InputSystem.QueueStateEvent(mouse, new MouseState { position=new Vector2(25, 26) });
        InputSystem.Update();
        KeyStep();
        Check(!keys.aKey.isPressed && !move.IsPressed(), "release");
        recorder.StopCapture();
        Check(!recorder.captureIsRunning && started == 1 && stopped == 1, "stop");
        Measure(recorder.eventCount);
        Measure(recorder.totalEventSizeInBytes);
        Check(recorder.eventCount == 5 && recorder.totalEventSizeInBytes == 140, "filtered capture");
        Check(recorder.allocatedSizeInBytes >= 140 && recorded == 5, "capture notifications");
        Check(recorder.capture.deviceInfos.Count == 1 && recorder.capture.deviceInfos[0].deviceId == keys.deviceId, "source");
        Check(pressed == 1 && released == 1, "action");
        recorder.StartReplay();
        Check(recorder.replayIsRunning && recorder.replayPosition == 0, "schedule");
        InputSystem.Update();
        Measure(recorder.replayPosition);
        Check(pressed == 2 && move.IsPressed() && recorder.replayPosition == 2, "first frame");
        recorder.PauseReplay();
        InputSystem.Update();
        Check(recorder.replay.paused && recorder.replayPosition == 2 && move.IsPressed(), "pause");
        recorder.StartReplay();
        InputSystem.Update();
        Measure(recorder.replayPosition);
        Check(!recorder.replay.paused && recorder.replayPosition == 3 && move.IsPressed(), "empty frame");
        InputSystem.Update();
        Check(!move.IsPressed() && released == 2 && !recorder.replayIsRunning, "last frame");
        Check(played == 2 && recorder.replay == null, "finish");
        Measure(changes);
        var path = Path.Combine(Application.temporaryCachePath, "polyspecs-input-" + Guid.NewGuid().ToString("N") + ".inputtrace");
        try
        {
            recorder.SaveCaptureToFile(path);
            Check(File.Exists(path), "saved");
            var bytes = File.ReadAllBytes(path);
            Measure(bytes.Length);
            Check(bytes.Length > 140 && bytes[0] == 84 && bytes[1] == 86 && bytes[2] == 69 && bytes[3] == 73, "trace format");
            recorder.ClearCapture();
            Check(recorder.eventCount == 0 && recorder.totalEventSizeInBytes == 0, "clear");
            recorder.LoadCaptureFromFile(path);
            Check(recorder.eventCount == 5 && recorder.totalEventSizeInBytes == 140, "file restore");
        }
        finally { if (File.Exists(path)) File.Delete(path); }
        recorder.changeEvent.RemoveListener(Change);
    }

    void MultipleDevices()
    {
        using var trace = new InputEventTrace(256, true, 2048, 128);
        trace.recordFrameMarkers = true;
        trace.onFilterEvent = (e, d) => d == null || d == keys || d == pad || d == mouse;
        Check(trace.allocatedSizeInBytes == 0 && trace.maxSizeInBytes == 2048, "lazy");
        trace.Enable();
        var k = new KeyboardState(Key.Space);
        k.Press(Key.A);
        k.Release(Key.Space);
        k.Set(Key.RightShift, true);
        var p = new GamepadState(GamepadButton.South, GamepadButton.DpadUp) {
            leftStick = new Vector2(.4f, -.5f), rightTrigger = .25f
        }.WithButton(GamepadButton.East);
        var m = new MouseState {
            position = new Vector2(130, 70), delta = new Vector2(-1, 3), scroll = new Vector2(0, 1)
        }.WithButton(MouseButton.Left);
        InputSystem.QueueStateEvent(keys, k);
        InputSystem.QueueStateEvent(pad, p);
        InputSystem.QueueStateEvent(mouse, m);
        InputSystem.Update();
        Measure(pad.leftStick.ReadUnprocessedValue().x);
        Measure(pad.leftStick.ReadValue().y);
        Measure(pad.rightTrigger.ReadValue());
        Measure(mouse.position.ReadValue().x);
        Measure(mouse.delta.ReadValue().y);
        Measure(mouse.scroll.ReadValue().y);
        Check(keys.aKey.isPressed && keys.rightShiftKey.isPressed && !keys.spaceKey.isPressed, "key state");
        Check(pad.buttonSouth.isPressed && pad.buttonEast.isPressed && pad.dpad.up.isPressed, "buttons");
        Check(mouse.leftButton.isPressed && mouse.position.ReadValue().x == 130, "mouse");
        InputSystem.QueueStateEvent(keys, default(KeyboardState));
        InputSystem.QueueStateEvent(pad, default(GamepadState));
        InputSystem.QueueStateEvent(mouse, default(MouseState));
        InputSystem.Update();
        trace.Disable();
        Check(!keys.aKey.isPressed && !pad.buttonEast.isPressed && !mouse.leftButton.isPressed, "clear state");
        Measure(trace.eventCount);
        Measure(trace.totalEventSizeInBytes);
        Measure(trace.allocatedSizeInBytes);
        Measure(trace.maxSizeInBytes);
        Check(trace.eventCount == 8 && trace.totalEventSizeInBytes == 336, "multi size");
        Check(trace.deviceInfos.Count == 3, "devices");
        foreach (var device in trace.deviceInfos)
        {
            var source = InputSystem.GetDeviceById(device.deviceId);
            Check(device.layout == source.layout && device.stateSizeInBytes != 0, "description");
            Measure(device.stateSizeInBytes);
            Check(device.stateFormat == (source == keys ? KeyboardState.Format :
                source == pad ? GamepadState.Format : MouseState.Format), "format");
        }
        int statesRead = 0;
        foreach (var entry in trace)
        {
            Check(entry.valid && !entry.handled, "event");
            Measure(entry.sizeInBytes);
            if (entry.type == InputEventTrace.FrameMarkerEvent) frames++;
            if (entry.IsA<StateEvent>()) statesRead++;
            if (entry.deviceId == keys.deviceId) Measure(keys.aKey.ReadValueFromEvent(entry));
            if (entry.deviceId == pad.deviceId) Measure(pad.rightTrigger.ReadValueFromEvent(entry));
        }
        Check(statesRead == 6 && frames == 2, "enumerate");
        var ptr = default(InputEventPtr);
        int consumed = 0;
        while (trace.GetNextEvent(ref ptr)) consumed++;
        Check(consumed == trace.eventCount, "pointer");
        using var stream = new MemoryStream();
        trace.WriteTo(stream);
        Measure(stream.Length);
        stream.Position = 0;
        using var loaded = InputEventTrace.LoadFrom(stream);
        Measure(stream.Position);
        Check(loaded.totalEventSizeInBytes == 336 && loaded.deviceInfos.Count == 3, "stream");
        Check(loaded.allocatedSizeInBytes == 336, "reader allocation");
        using (var reuse = new InputEventTrace(1024))
        {
            reuse.Enable();
            reuse.Disable();
            stream.Position = 0;
            reuse.ReadFrom(stream);
            Check(reuse.eventCount == 8 && reuse.allocatedSizeInBytes == 1024, "reuse buffer");
            reuse.Clear();
            Check(reuse.eventCount == 0 && reuse.deviceInfos.Count == 0 && reuse.allocatedSizeInBytes == 1024, "clear buffer");
        }
        using var playback = loaded.Replay().WithAllDevicesMappedToNewInstances().OnEvent(PlayStep);
        var total = InputSystem.devices.Count;
        playback.PlayOneEvent();
        InputSystem.Update();
        Check(playback.position == 2 && playback.createdDevices.Count() == 1, "single");
        var copy = (Keyboard)playback.createdDevices.First();
        Check(copy != keys && copy.aKey.isPressed && !keys.aKey.isPressed, "isolated");
        playback.PlayAllEvents();
        InputSystem.Update();
        Check(playback.finished && transitions == 6 && playback.createdDevices.Count() == 3, "all");
        Check(!copy.aKey.isPressed && InputSystem.devices.Count == total + 3, "copy released");
        playback.Rewind();
        playback.PlayAllFramesOneByOne();
        InputSystem.Update();
        Check(copy.aKey.isPressed && !playback.finished, "rewind");
        InputSystem.Update();
        Check(!copy.aKey.isPressed && playback.finished, "second run");
        playback.Dispose();
        Check(!copy.added && InputSystem.devices.Count == total, "cleanup");
        Check(trace.Resize(96, 512) && trace.eventCount == 1 && trace.totalEventSizeInBytes == 56, "shrink");
    }

    void MoreInput()
    {
        using var small = new InputEventTrace(keys, 120);
        using var consumed = new InputAction("Consumed", InputActionType.Button, "<Keyboard>{PlaybackTrial}/b");
        consumed.performed += PressB;
        consumed.canceled += ReleaseB;
        consumed.Enable();
        small.Enable();
        KeyStep(Key.B);
        Check(masked == 1 && keys.bKey.isPressed && small.eventCount == 0, "consume");
        Measure(pressesB);
        Check(consumed.IsPressed() && consumed.ReadValue<float>() == 1, "handled state");
        Check(!consumed.triggered && !consumed.WasPressedThisFrame() && !consumed.WasPerformedThisFrame() && pressesB == 0, "handled action");
        KeyStep(Key.Space);
        Measure(releasesB);
        Check(!consumed.IsPressed() && consumed.WasReleasedThisFrame() && releasesB == 1, "unmasked action");
        KeyStep(Key.A);
        KeyStep();
        KeyStep(Key.RightArrow);
        small.Disable();
        Measure(small.totalEventSizeInBytes);
        Check(small.eventCount == 3 && small.totalEventSizeInBytes == 120, "wrap");
        var e = default(InputEventPtr);
        Check(small.GetNextEvent(ref e) && keys.aKey.ReadValueFromEvent(e) > 0, "oldest");
        KeyStep();
        int entered = pressed, left = released;
        InputSystem.QueueStateEvent(keys, new KeyboardState(Key.A));
        InputSystem.QueueStateEvent(keys, new KeyboardState());
        InputSystem.Update();
        Check(pressed == entered + 1 && released == left + 1, "quick tap");
        InputSystem.QueueDeltaStateEvent(pad.rightTrigger, .75f);
        InputSystem.QueueDeltaStateEvent(mouse.position, new Vector2(90, 18));
        InputSystem.Update();
        Measure(pad.rightTrigger.ReadValue());
        Measure(mouse.position.ReadValue().y);
        Check(deltas == 2 && pad.rightTrigger.ReadValue() == .75f && mouse.position.ReadValue().y == 18, "delta");
        Check(before > 0 && before == after, "updates");
        Measure(before);
        Measure(states);
        Measure(pressed);
        Measure(released);
    }

    int notifyCount, expired, changesSeen, fakeChanges, textCode, stableIndex;
    void Changed(InputControl control, double time, InputEventPtr source, long index)
    {
        notifyCount++;
        if (control == pad.rightTrigger && index == 37 && time == source.time) stableIndex++;
        if (source.type == new FourCC("FAKE")) fakeChanges++;
        Measure(pad.rightTrigger.ReadValue());
    }
    void Expired(InputControl control, double time, long index, int timer)
    {
        if (control == pad.rightTrigger && index == 37 && timer == 18) expired++;
        Measure(timer);
    }
    void StateChange(InputDevice device, InputEventPtr e)
    {
        if (device == pad)
        {
            changesSeen++;
            Measure(e.valid ? 1 : 0);
        }
    }
    void Character(char item) { textCode = item; }
    void Observe()
    {
        var control = pad.rightTrigger;
        var monitor = InputState.AddChangeMonitor(control, Changed, 37, Expired);
        InputState.onChange += StateChange;
        try
        {
            var previous = InputState.updateCount;
            InputState.Change(control, .5f);
            Check(control.ReadValue() == .5f && notifyCount == 1 && fakeChanges == 1, "direct change");
            float value = .25f;
            InputState.Change(control, ref value);
            Check(control.ReadValue() == .25f && notifyCount == 2 && changesSeen == 2, "by reference");
            InputState.AddChangeMonitorTimeout(control, monitor, InputState.currentTime, 37, 12);
            InputState.AddChangeMonitorTimeout(control, monitor, InputState.currentTime, 37, 18);
            InputState.RemoveChangeMonitorTimeout(monitor, 37, 12);
            InputSystem.QueueDeltaStateEvent(control, .875f);
            InputSystem.Update();
            Check(notifyCount == 3 && expired == 1 && stableIndex == 3, "monitor and timer");
            InputSystem.QueueDeltaStateEvent(control, .875f);
            InputSystem.Update();
            Check(notifyCount == 3 && changesSeen == 4, "unchanged event");
            InputState.Change(pad, new GamepadState());
            Check(notifyCount == 4 && fakeChanges == 3 && changesSeen == 5, "device change");
            Check(InputState.updateCount == previous + 2, "update count");
            Measure(changesSeen);
            Measure(notifyCount);
            Measure(fakeChanges);
            Measure(stableIndex);
            Measure(expired);
        }
        finally
        {
            InputState.onChange -= StateChange;
            InputState.RemoveChangeMonitor(control, monitor, 37);
        }
        InputState.Change(control, .125f);
        Check(notifyCount == 4 && changesSeen == 5, "removed");
        int calls = 0, samplesSeen = 0, keysChanged = 0, any = 0, presses = 0;
        using (InputSystem.onEvent.ForDevice(keys).Where(ev => ev.IsA<StateEvent>())
            .Select(ev => keys.aKey.ReadValueFromEvent(ev)).Take(3).Call(v => { calls++; Measure(v); }))
        using (InputSystem.onEvent.ForDevice<Keyboard>().CallOnce(ev => { samplesSeen++; Measure(ev.sizeInBytes); }))
        using (InputSystem.onAnyButtonPress.Call(c => { if (c == keys.aKey || c == keys.spaceKey) any++; }))
        using (InputSystem.onEvent.ForDevice(keys).Call(ev =>
        {
            if (!ev.IsA<StateEvent>()) return;
            var changed = ev.EnumerateChangedControls();
            Check(changed.eventPtr == ev, "event origin");
            foreach (var c in changed) if (c == keys.spaceKey || c == keys.aKey) keysChanged++;
            if (ev.HasButtonPress()) presses++;
        }))
        {
            KeyStep(Key.A);
            KeyStep(Key.A, Key.Space);
            KeyStep(Key.Space);
            KeyStep();
            Check(calls == 3 && samplesSeen == 1, "query callbacks");
            Check(keysChanged == 4 && any == 2 && presses == 2, "button edges");
            keys.onTextInput += Character;
            try
            {
                InputSystem.QueueTextEvent(keys, '\u03a9');
                InputSystem.Update();
                Check(textCode == 937, "unicode text");
            }
            finally { keys.onTextInput -= Character; }
        }
        KeyStep(Key.Space);
        KeyStep();
        Measure(calls);
        Measure(samplesSeen);
        Measure(keysChanged);
        Measure(any);
        Measure(presses);
        Measure(textCode);
        Check(any == 2 && keysChanged == 4 && samplesSeen == 1 && calls == 3, "disposed subscriptions");
    }

    struct TwinStickState : IInputStateTypeInfo
    {
        public uint buttons;
        public Vector2 left, right;
        public float primary, secondary;
        public FourCC format => GamepadState.Format;
    }
    struct Marker : IInputEventTypeInfo
    {
        public InputEvent header;
        public int sequence;
        public FourCC typeStatic => new FourCC("MARK");
    }

    int sequences, configurations, removedDevices, resets, characters;
    string composition;
    void ObserveEvent(InputEventPtr e, InputDevice d)
    {
        if (d == pad && e.IsA<Marker>()) { sequences++; Measure(e.sizeInBytes); }
    }
    void ObserveDevice(InputDevice d, InputDeviceChange change)
    {
        if (change == InputDeviceChange.ConfigurationChanged) configurations++;
        if (change == InputDeviceChange.Removed) removedDevices++;
        if (change == InputDeviceChange.HardReset) resets++;
    }
    void Composition(IMECompositionString message) { composition = message.ToString(); }
    void Code(char c) { characters++; Measure(c); }

    void Packets()
    {
        uint bit = 1u << (int)GamepadButton.West;
        InputSystem.QueueStateEvent(pad, new TwinStickState
        {
            buttons = bit, left = new Vector2(.2f, .8f), right = new Vector2(-.4f, 0),
            primary = .75f, secondary = .375f
        });
        InputSystem.Update();
        Check(pad.buttonWest.isPressed && pad.leftTrigger.ReadValue() == .75f, "custom state");
        using (var bytes = StateEvent.From(pad, out var e))
        {
            Check(e.valid && bytes.Length == 52 && e.IsA<StateEvent>(), "native state allocation");
            Check(e.sizeInBytes == StateEvent.GetEventSizeWithPayload<GamepadState>(), "payload length");
            var original = StateEvent.GetState<GamepadState>(e);
            var second = StateEvent.GetState<TwinStickState>(e);
            Check(second.buttons == bit && original.buttons == bit && original.leftStick == second.left, "typed state");
            Measure(second.secondary);
            Measure(second.left.y);
            Measure(original.rightStick.x);
            Check(e.deviceId == pad.deviceId && e.type == StateEvent.Type, "header");
            e.id = 128;
            e.handled = true;
            Check(bytes[16] == 128 && bytes[19] == 128, "id bytes");
            e.handled = false;
            Check(e.id == 128 && bytes[19] == 0, "id flags");
            var writable = bytes;
            writable[24] = 0;
            Check(pad.buttonWest.ReadValueFromEvent(e) == 0, "byte write");
            pad.buttonSouth.WriteValueIntoEvent(1f, e);
            Check(bytes[24] == 1 << (int)GamepadButton.South, "button bytes");
            pad.leftTrigger.WriteValueIntoEvent(.875f, e);
            var found = pad.leftTrigger.ReadValueFromEvent(e, out var v);
            Check(pad.leftTrigger.HasValueChangeInEvent(e) && found && v == .875f, "control write");
            Measure(v);
            Check(pad.rightTrigger.ResetToDefaultStateInEvent(e), "control reset");
            InputSystem.QueueEvent(e);
            pad.buttonSouth.WriteValueIntoEvent(0f, e);
        }
        InputSystem.Update();
        Check(pad.buttonSouth.isPressed && !pad.buttonWest.isPressed && pad.rightTrigger.ReadValue() == 0, "queued copy");
        using (var bytes = DeltaStateEvent.From(pad.leftTrigger, out var e))
        {
            Check(bytes.Length == 32 && e.IsA<DeltaStateEvent>() && e.sizeInBytes == 32, "delta allocation");
            Check(pad.leftTrigger.ReadValueFromEvent(e) == .875f && !pad.rightTrigger.ReadValueFromEvent(e, out _), "delta bounds");
            pad.leftTrigger.WriteValueIntoEvent(.5f, e);
            InputState.Change(pad, e);
            Check(pad.buttonSouth.isPressed && pad.leftTrigger.ReadValue() == .5f, "immediate delta");
            Measure(bytes[24]);
            Measure(pad.leftTrigger.ReadValue());
        }
        using (var bytes = StateEvent.FromDefaultStateFor(pad, out var e))
        {
            Check(pad.buttonSouth.ReadValueFromEvent(e) == 0 && pad.buttonSouth.isPressed, "default state");
            InputSystem.QueueEvent(e);
        }
        InputSystem.Update();
        Check(!pad.buttonSouth.isPressed && pad.leftTrigger.ReadValue() == 0, "restored state");
        var extra = InputSystem.AddDevice<Keyboard>();
        InputSystem.onEvent += ObserveEvent;
        InputSystem.onDeviceChange += ObserveDevice;
        extra.onTextInput += Code;
        extra.onIMECompositionChange += Composition;
        try
        {
            var mark = new Marker { sequence = 27, header = new InputEvent(new FourCC("MARK"), 24, pad.deviceId) };
            Check(mark.header.deviceId == pad.deviceId && mark.header.sizeInBytes == 24 && !mark.header.handled, "managed header");
            InputSystem.QueueEvent(ref mark);
            var text = TextEvent.Create(extra.deviceId, 0x1F331);
            var ime = IMECompositionEvent.Create(extra.deviceId, "\u304b\u306a", InputState.currentTime);
            InputSystem.QueueEvent(ref text);
            InputSystem.QueueEvent(ref ime);
            InputSystem.Update();
            Check(sequences == 1 && characters == 2 && composition == "\u304b\u306a", "typed events");
            var config = DeviceConfigurationEvent.Create(extra.deviceId, InputState.currentTime);
            InputSystem.QueueEvent(config.ToEventPtr());
            InputSystem.QueueConfigChangeEvent(extra);
            InputSystem.QueueStateEvent(extra, new KeyboardState(Key.Space));
            InputSystem.Update();
            Check(configurations == 2 && extra.spaceKey.isPressed, "configuration");
            var reset = DeviceResetEvent.Create(extra.deviceId, true);
            InputSystem.QueueEvent(ref reset);
            InputSystem.Update();
            Check(resets == 1 && !extra.spaceKey.isPressed, "reset event");
            var unplug = DeviceRemoveEvent.Create(extra.deviceId);
            InputSystem.QueueEvent(ref unplug);
            InputSystem.Update();
            Check(removedDevices == 1 && !extra.added, "remove event");
            Measure(configurations);
            Measure(resets);
            Measure(removedDevices);
            Measure(sequences);
        }
        finally
        {
            InputSystem.onEvent -= ObserveEvent;
            InputSystem.onDeviceChange -= ObserveDevice;
            extra.onTextInput -= Code;
            extra.onIMECompositionChange -= Composition;
            if (extra.added) InputSystem.RemoveDevice(extra);
        }
    }

    void TrackedInput()
    {
        var hand = InputSystem.AddDevice<XRHandDevice>();
        var head = InputSystem.AddDevice<XRHMD>();
        var aim = InputSystem.AddDevice<MetaAimHand>();
        var controller = InputSystem.AddDevice<XRController>();
        try
        {
            InputSystem.SetDeviceUsage(hand, "RecordedHand");
            InputSystem.SetDeviceUsage(controller, "RightHand");
            Check(InputSystem.GetDevice<XRHandDevice>("RecordedHand") == hand, "named hand");
            Check(XRController.rightHand == controller, "controller usage");
            using var pinch = new InputAction("Pinch", InputActionType.Value, "<XRHandDevice>{RecordedHand}/pinchValue");
            pinch.Enable();
            using var trace = new InputEventTrace(hand);
            trace.Enable();
            var position = new Vector3(.125f, -.375f, .5f);
            var rotation = new Quaternion(.5f, .5f, -.5f, .5f);
            using (var bytes = StateEvent.From(hand, out var e))
            {
                hand.pinchIsTracked.WriteValueIntoEvent(1f, e);
                hand.pinchPosition.WriteValueIntoEvent(position, e);
                hand.pinchRotation.WriteValueIntoEvent(rotation, e);
                hand.pinchValue.WriteValueIntoEvent(.75f, e);
                hand.wristPosition.WriteValueIntoEvent(position * .5f, e);
                hand.devicePosition.WriteValueIntoEvent(position, e);
                Check(hand.pinchValue.HasValueChangeInEvent(e) && hand.pinchRotation.HasValueChangeInEvent(e), "pose changes");
                Check(hand.pinchPosition.ReadValueFromEvent(e) == position, "event position");
                Check(hand.pinchRotation.ReadValueFromEvent(e).w == .5f, "event orientation");
                Measure(e.sizeInBytes);
                InputSystem.QueueEvent(e);
            }
            InputSystem.Update();
            Check(hand.pinchIsTracked.isPressed && hand.pinchPosition.ReadValue() == position, "stored pinch");
            Check(hand.wristPosition.ReadValue() == position * .5f && hand.devicePosition.ReadValue() == position, "pose alias");
            Check(pinch.ReadValue<float>() == .75f && pinch.activeControl == hand.pinchValue, "hand action");
            Measure(pinch.ReadValue<float>());
            Measure(hand.wristPosition.ReadValue().y);
            Measure(hand.pinchRotation.ReadValue().z);
            using (var bytes = StateEvent.From(hand, out var e))
            {
                Check(!hand.pinchRotation.HasValueChangeInEvent(e), "retained orientation");
                hand.pinchRotation.WriteValueIntoEvent(new Quaternion(.5f, .5f, .5f, -.5f), e);
                Check(hand.pinchRotation.HasValueChangeInEvent(e), "zw change");
            }
            InputSystem.QueueDeltaStateEvent(hand.pinchPosition, position * 2);
            InputSystem.QueueDeltaStateEvent(hand.pinchValue, .25f);
            InputSystem.QueueDeltaStateEvent(head.centerEyePosition, position);
            InputSystem.QueueDeltaStateEvent(head.centerEyeRotation, rotation);
            InputSystem.QueueDeltaStateEvent(controller.devicePosition, position * 3);
            InputSystem.QueueDeltaStateEvent(aim.pinchStrengthIndex, .625f);
            InputSystem.Update();
            trace.Disable();
            Check(trace.eventCount == 3 && trace.deviceInfos.Count == 1, "hand trace");
            Check(trace.deviceInfos[0].stateFormat == new FourCC('X', 'R', 'H', 'D'), "hand format");
            Check(hand.pinchPosition.ReadValue() == position * 2 && pinch.ReadValue<float>() == .25f, "hand delta");
            Check(head.centerEyePosition.ReadValue() == position && head.centerEyeRotation.ReadValue().z == -.5f, "head delta");
            Check(controller.devicePosition.ReadValue() == position * 3, "controller delta");
            Check(aim.pinchStrengthIndex.ReadValue() == .625f, "aim delta");
            Measure(trace.totalEventSizeInBytes);
            Measure(trace.deviceInfos[0].stateSizeInBytes);
            Measure(hand.pinchPosition.ReadValue().z);
            Measure(pinch.ReadValue<float>());
            Measure(head.centerEyePosition.ReadValue().x);
            Measure(head.centerEyeRotation.ReadValue().z);
            Measure(controller.devicePosition.ReadValue().y);
            Measure(aim.pinchStrengthIndex.ReadValue());

            using var reader = trace.Replay().WithAllDevicesMappedToNewInstances();
            reader.PlayOneEvent();
            InputSystem.Update();
            var other = (XRHandDevice)reader.createdDevices.First();
            Check(other != hand && other.pinchPosition.ReadValue() == position, "remapped hand");
            Check(other.pinchValue.ReadValue() == .75f && pinch.ReadValue<float>() == .25f, "usage isolation");
            reader.PlayAllEvents();
            InputSystem.Update();
            Check(reader.finished && other.pinchValue.ReadValue() == .25f, "remapped delta");
            Check(other.pinchPosition.ReadValue() == position * 2 && other.pinchRotation.ReadValue().w == .5f, "pose continuity");
            Measure(other.pinchPosition.ReadValue().z);
            Measure(other.pinchRotation.ReadValue().w);
            Measure(other.pinchValue.ReadValue());
        }
        finally
        {
            InputSystem.RemoveDevice(controller);
            InputSystem.RemoveDevice(aim);
            InputSystem.RemoveDevice(head);
            InputSystem.RemoveDevice(hand);
        }
    }

    void Start()
    {
        keys = InputSystem.AddDevice<Keyboard>();
        mouse = InputSystem.AddDevice<Mouse>();
        pad = InputSystem.AddDevice<Gamepad>();
        InputSystem.SetDeviceUsage(keys, "PlaybackTrial");
        InputSystem.onEvent += OnInput;
        InputSystem.onBeforeUpdate += Begin;
        InputSystem.onAfterUpdate += End;
        move = new InputAction("Move", InputActionType.Button, "<Keyboard>{PlaybackTrial}/a");
        move.performed += Press;
        move.canceled += Release;
        move.Enable();
        try
        {
            RecordKeys();
            MultipleDevices();
            MoreInput();
            Observe();
            Packets();
            TrackedInput();
            complete = failure == null;
        }
        finally
        {
            move.Dispose();
            InputSystem.onBeforeUpdate -= Begin;
            InputSystem.onAfterUpdate -= End;
            InputSystem.onEvent -= OnInput;
            InputSystem.RemoveDevice(pad);
            InputSystem.RemoveDevice(mouse);
            InputSystem.RemoveDevice(keys);
        }
    }
}
