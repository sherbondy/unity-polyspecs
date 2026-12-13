using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;
using UnityEngine.InputSystem.EnhancedTouch;
using Contact = UnityEngine.InputSystem.EnhancedTouch.Touch;
using Legacy = UnityEngine.Input;

namespace PolySpecs.Checks
{
    public class TouchProbe : MonoBehaviour
    {
        public int frame, count, events, checks, mouse, legacyCount;
        public double[] active, changed, controls, fingers;
        public int fingerCount, anyHeld, secondId;
        public int actionCount;
        public double[] actions;
        private InputAction whole, pass, any;
        private bool saved;
        void OnEnable()
        {
            EnhancedTouchSupport.Enable();
            Contact.onFingerDown += Changed;
            Contact.onFingerUp += Changed;
            Contact.onFingerMove += Changed;
            active = new double[16*15];
            changed = new double[16*15];
            controls = new double[4*15];
            fingers = new double[10*8];
            actions = new double[40*11];
            whole = new InputAction("Whole", InputActionType.Value, "<Touchscreen>/touch*");
            pass = new InputAction("Pass", InputActionType.PassThrough, "<Touchscreen>/touch*");
            any = new InputAction("All fingers", InputActionType.Button, "<Touchscreen>/touch*/press");
            foreach (var a in new[] {whole, pass, any}) {
                a.started += Action;
                a.performed += Action;
                a.canceled += Action;
                a.Enable();
            }
            saved = Legacy.simulateMouseWithTouches;
            Legacy.simulateMouseWithTouches = false;
        }
        void OnDisable()
        {
            Contact.onFingerDown -= Changed;
            Contact.onFingerUp -= Changed;
            Contact.onFingerMove -= Changed;
            EnhancedTouchSupport.Disable();
            Legacy.simulateMouseWithTouches = saved;
            foreach (var a in new[] {whole, pass, any}) {
                a.started -= Action;
                a.performed -= Action;
                a.canceled -= Action;
                a.Dispose();
            }
        }
        void Action(InputAction.CallbackContext ctx)
        {
            if (actionCount >= 40) return;
            int offset = actionCount++ * 11;
            var t = ctx.control as TouchControl ?? (TouchControl)ctx.control.parent;
            actions[offset++] = ctx.action == whole ? 0 : ctx.action == pass ? 1 : 2;
            actions[offset++] = (int)ctx.phase;
            actions[offset++] = t.touchId.ReadValue();
            actions[offset++] = (int)t.phase.ReadValue();
            actions[offset++] = t.position.x.ReadValue();
            actions[offset++] = t.position.y.ReadValue();
            actions[offset++] = ctx.action.IsPressed() ? 1 : 0;
            actions[offset++] = t.delta.x.ReadValue();
            actions[offset++] = t.delta.y.ReadValue();
            actions[offset++] = t.tap.isPressed ? 1 : 0;
            actions[offset] = t.tapCount.ReadValue();
        }
        void Changed(Finger f)
        {
            if (events < 16) Store(f.currentTouch, changed, events++ * 15);
        }
        void Store(Contact t, double[] values, int i)
        {
            values[i++] = t.touchId;
            values[i++] = (int)t.phase;
            values[i++] = t.screenPosition.x;
            values[i++] = t.screenPosition.y;
            values[i++] = t.delta.x;
            values[i++] = t.delta.y;
            values[i++] = t.finger.index;
            values[i++] = t.startScreenPosition.x;
            values[i++] = t.startScreenPosition.y;
            values[i++] = t.startTime;
            values[i++] = t.pressure;
            values[i++] = t.tapCount;
            values[i++] = t.isTap ? 1 : 0;
            values[i++] = t.time;
            values[i] = t.history.Count;
        }
        void Read(TouchControl c, int i)
        {
            controls[i++] = c.touchId.ReadValue();
            controls[i++] = (int)c.phase.ReadValue();
            controls[i++] = c.position.x.ReadValue();
            controls[i++] = c.position.y.ReadValue();
            controls[i++] = c.delta.x.ReadValue();
            controls[i++] = c.delta.y.ReadValue();
            controls[i++] = c.press.isPressed ? 1 : 0;
            controls[i++] = c.startPosition.x.ReadValue();
            controls[i++] = c.startPosition.y.ReadValue();
            controls[i++] = c.startTime.ReadValue();
            controls[i++] = c.pressure.ReadValue();
            controls[i++] = c.tapCount.ReadValue();
            controls[i++] = c.tap.wasPressedThisFrame ? 1 : 0;
            controls[i++] = c.press.wasPressedThisFrame ? 1 : 0;
            controls[i] = c.press.wasReleasedThisFrame ? 1 : 0;
        }
        void Update()
        {
            frame++;
            count = 0;
            fingerCount = 0;
            var display = Touchscreen.current;
            if (display == null) return;
            if (EnhancedTouchSupport.enabled && display.touches.Count == 10 && Contact.fingers.Count == 10 &&
                Contact.maxHistoryLengthPerFinger == 64) checks++;
            foreach (var t in Contact.activeTouches)
            {
                if (count < 16 && t.valid && t.screen == display && t.inProgress != t.ended)
                    Store(t, active, count++ * 15);
            }
            foreach (var f in Contact.activeFingers)
            {
                if (f.screen != display || !f.isActive) continue;
                int i = fingerCount++ * 8;
                fingers[i++] = f.index;
                fingers[i++] = f.currentTouch.touchId;
                fingers[i++] = (int)f.currentTouch.phase;
                fingers[i++] = f.touchHistory.Count;
                fingers[i++] = f.screenPosition.x;
                fingers[i++] = f.screenPosition.y;
                fingers[i++] = f.currentTouch.delta.x;
                fingers[i] = f.currentTouch.delta.y;
            }
            Read(display.primaryTouch, 0);
            for (int i = 0; i < 3; i++) Read(display.touches[i], (i+1)*15);
            anyHeld = any.IsPressed() ? 1 : 0;
            mouse = Legacy.GetMouseButton(0) ? 1 : 0;
            legacyCount = Legacy.touchCount;
            if (legacyCount > 1)
            {
                var first = Legacy.GetTouch(0);
                var second = Legacy.touches[1];
                if (second.fingerId != first.fingerId && first.position != second.position)
                    secondId = second.fingerId;
            }
        }
    }
}
