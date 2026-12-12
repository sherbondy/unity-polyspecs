using UnityEngine;
using UnityEngine.InputSystem;

namespace PolySpecs
{
    /// <summary>Unified tap, pinch or mouse input. Coordinates are bottom-left normalized Unity viewport units.</summary>
    public static class SpecsInput
    {
        static bool remote, held;
        internal static bool IsRemote=>remote;
        static Vector2 point;
        static int pressed = -1, released = -1;
        /// <summary>Most recent targeting position, or the center when pointing is unavailable.</summary>
        public static Vector2 Pointer
        {
            get
            {
                if (remote) return point;
                if (UnityEngine.InputSystem.Pointer.current == null) return Vector2.one * .5f;
                var p = UnityEngine.InputSystem.Pointer.current.position.ReadValue();
                return new Vector2(Mathf.Clamp01(p.x / Mathf.Max(1, Screen.width)), Mathf.Clamp01(p.y / Mathf.Max(1, Screen.height)));
            }
        }
        /// <summary>True during the first frame of a tap, pinch or spacebar press.</summary>
        public static bool Down => pressed == Time.frameCount ||
            Mouse.current?.leftButton.wasPressedThisFrame == true || Keyboard.current?.spaceKey.wasPressedThisFrame == true ||
            Touchscreen.current?.primaryTouch.press.wasPressedThisFrame == true;
        /// <summary>True while the user holds the primary action.</summary>
        public static bool Held => held || Mouse.current?.leftButton.isPressed == true ||
            Keyboard.current?.spaceKey.isPressed == true || Touchscreen.current?.primaryTouch.press.isPressed == true;
        /// <summary>True during the first frame after a release.</summary>
        public static bool Up => released == Time.frameCount ||
            Mouse.current?.leftButton.wasReleasedThisFrame == true || Keyboard.current?.spaceKey.wasReleasedThisFrame == true ||
            Touchscreen.current?.primaryTouch.press.wasReleasedThisFrame == true;
        /// <summary>Arrow keys, WASD or a gamepad. On SPECS this follows the pointer relative to the center.</summary>
        public static Vector2 Move
        {
            get
            {
                if (remote) return point * 2f - Vector2.one;
                var k = Keyboard.current;
                if (k == null) return Gamepad.current?.leftStick.ReadValue() ?? Vector2.zero;
                float x = (k.rightArrowKey.isPressed || k.dKey.isPressed ? 1 : 0) - (k.leftArrowKey.isPressed || k.aKey.isPressed ? 1 : 0);
                float y = (k.upArrowKey.isPressed || k.wKey.isPressed ? 1 : 0) - (k.downArrowKey.isPressed || k.sKey.isPressed ? 1 : 0);
                if (x==0 && y==0 && Gamepad.current!=null) return Gamepad.current.leftStick.ReadValue();
                return Vector2.ClampMagnitude(new Vector2(x,y),1);
            }
        }
        /// <summary>Feed an input sample from an interop provider on Unity's main thread before Update.</summary>
        public static void Submit(Vector2 viewport, bool active)
        {
            if (!float.IsFinite(viewport.x) || !float.IsFinite(viewport.y)) return;
            remote = true;
            point = new Vector2(Mathf.Clamp01(viewport.x),Mathf.Clamp01(viewport.y));
            if (active && !held) pressed = Time.frameCount;
            if (!active && held) released = Time.frameCount;
            held = active;
        }
        /// <summary>Release the remote input provider and return control to the local player.</summary>
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        public static void Disconnect() { held = remote = false; pressed = released = -1; }
    }
}
