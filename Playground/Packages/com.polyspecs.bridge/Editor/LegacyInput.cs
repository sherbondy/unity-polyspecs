using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Editor
{
    internal sealed partial class ScriptCompiler
    {
        // Literal arguments guide the hand panel layout. Runtime lookups still
        // have access to every axis, including names read from serialized fields.
        internal readonly List<string> NamedAxes = new List<string>();
        internal readonly List<JToken> LegacyKeys = new List<JToken>();
        internal bool ReadsLegacyInput, ReadsInputManager, ReadsPointer, ReadsJoystick;
        internal bool ReadsMotion, ReadsLocation, ReadsPens, ReadsMouseDelta;
        internal void RequireSensors()
        {
            UsesSensors = UsesInput = true;
            RequireEventQueue();
        }

        void InputCall(MethodBase method, Instruction arg)
        {
            if (method.DeclaringType == typeof(LocationService) || method.DeclaringType == typeof(Compass)) ReadsLocation = true;
            if (method.DeclaringType == typeof(Gyroscope)) ReadsMotion = true;
            if (method.DeclaringType != typeof(Input)) return;
            string name = method.Name;
            ReadsMotion |= name is "get_gyro" or "get_acceleration" or "get_accelerationEvents" or
                "get_accelerationEventCount" or "GetAccelerationEvent" or "get_deviceOrientation" or
                "get_compensateSensors" or "set_compensateSensors" or "get_isGyroAvailable";
            ReadsLocation |= name is "get_location" or "get_compass";
            ReadsPens |= name.Contains("Pen") || name == "get_penEventCount";
            ReadsMouseDelta |= name == "get_mousePositionDelta";
            bool named = name.StartsWith("GetAxis", StringComparison.Ordinal) ||
                         name.StartsWith("GetButton", StringComparison.Ordinal);
            bool key = name.StartsWith("GetKey", StringComparison.Ordinal);
            bool mouse = name.StartsWith("GetMouseButton", StringComparison.Ordinal);
            if (!named && !key && !mouse && name != "get_anyKey" && name != "get_anyKeyDown" &&
                name != "ResetInputAxes" && name != "GetJoystickNames" && name != "IsJoystickPreconfigured") return;
            ReadsLegacyInput = true;
            ReadsInputManager |= named;
            ReadsPointer |= mouse;
            // Dynamic KeyCode and string calls can address joystick buttons
            // even when there are no literal references in the method.
            ReadsJoystick |= key || name == "GetJoystickNames" || name == "IsJoystickPreconfigured" ||
                             name == "get_anyKey" || name == "get_anyKeyDown";
            if (arg == null) return;
            if (arg.code == "ldstr" && arg.operand is string literal)
            {
                if (named && !NamedAxes.Contains(literal)) NamedAxes.Add(literal);
                if (key) LegacyKeys.Add(new JValue(literal));
            }
            if (!key && !mouse) return;
            var op = arg.code;
            int code;
            if (op == "ldc.i4" || op == "ldc.i4.s") code = (int)arg.operand;
            else if (op.Length == 8 && op.StartsWith("ldc.i4.", StringComparison.Ordinal) &&
                     op[7] >= '0' && op[7] <= '8') code = op[7] - '0';
            else return;
            if (mouse && (code < 0 || code > 6)) return;
            LegacyKeys.Add(new JValue(mouse ? (int)KeyCode.Mouse0 + code : code));
        }
    }

    internal sealed partial class SceneCompiler
    {
        void CaptureLegacyInput()
        {
            if (!scripts.ReadsLegacyInput) return;
            var axes = new JArray();
            var keys = new JArray(scripts.LegacyKeys.Distinct(new JTokenEqualityComparer()));
            var config = new JObject
            {
                { "axes", axes }, { "names", new JArray(scripts.NamedAxes) }, { "keys", keys },
                { "pointer", scripts.ReadsPointer }
            };
            data["inputManager"] = config;
            // Forward adapter channels even for projects using only Input.GetKey.
            // XRSettings is the availability check used by legacy VR projects,
            // including those that predate XR.InputDevices. Gamepad projects
            // without an XR read keep their ordinary joystick mapping.
            var handAxes = scripts.UsesXRDevices || scripts.UsesXRDisplay;
            if (handAxes || scripts.ReadsInputManager || scripts.ReadsJoystick)
            {
                config["xrControllers"] = true;
                if (handAxes) config["handAxes"] = true;
            }
            if (!scripts.ReadsInputManager) return;
            var settings = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/InputManager.asset").FirstOrDefault();
            if (!settings)
            {
                report.Error("PS457", "Input Manager", "Cannot read ProjectSettings/InputManager.asset. Restore the project settings before exporting named inputs.");
                return;
            }
            using (var serialized = new SerializedObject(settings))
            {
                var list = serialized.FindProperty("m_Axes");
                if (list == null || !list.isArray)
                {
                    report.Error("PS457", "Input Manager", "The project has no readable axis list.");
                    return;
                }
                for (int i = 0; i < list.arraySize; i++)
                {
                    var item = list.GetArrayElementAtIndex(i);
                    SerializedProperty Field(string name) => item.FindPropertyRelative(name) ??
                        throw new InvalidOperationException("Missing Input Manager field " + name);
                    string name = Field("m_Name").stringValue;
                    if (string.IsNullOrWhiteSpace(name)) continue;
                    int kind = Field("type").intValue;
                    int channel = Field("axis").intValue;
                    int joystick = Field("joyNum").intValue;
                    if (kind < 0 || kind > 2 || kind == 1 && (channel < 0 || channel > 2) ||
                        kind == 2 && (channel < 0 || channel >= 28 || joystick < 0 || joystick > 16))
                    {
                        report.Error("PS457", name, "Unknown Input Manager source at index " + i + ". Choose a key, mouse or joystick axis.");
                        continue;
                    }
                    var axis = new JObject
                    {
                        { "name", name }, { "type", kind }, { "axis", channel }, { "joy", joystick },
                        { "gravity", Field("gravity").floatValue }, { "sensitivity", Field("sensitivity").floatValue },
                        { "dead", Field("dead").floatValue }, { "invert", Field("invert").boolValue },
                        { "snap", Field("snap").boolValue }
                    };
                    if (kind == 0)
                    {
                        axis["positive"] = new JArray(Field("positiveButton").stringValue, Field("altPositiveButton").stringValue);
                        axis["negative"] = new JArray(Field("negativeButton").stringValue, Field("altNegativeButton").stringValue);
                    }
                    axes.Add(axis);
                }
            }
            var registered = new HashSet<string>(axes.Select(a => (string)a["name"]), StringComparer.Ordinal);
            foreach (var name in scripts.NamedAxes)
                if (!registered.Contains(name))
                    report.Warn("PS458", name, "A script reads an undefined Input Manager axis. Register the name, including its capitalization, before using this path.");
        }
    }
}
