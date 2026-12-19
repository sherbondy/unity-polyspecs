using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.OnScreen;

public sealed class RallyTrial : MonoBehaviour, Rally.ICockpitActions
{
    public OnScreenStick stick;
    public OnScreenButton boost;
    public int checks, pressed, released, resets, updates;
    public Vector2 drive, observed, raw;
    public float magnitude, axis;
    public string summary = "";
    public string unityJson;
    public bool ready, boosting;
    Rally controls;

    void Check(bool ok)
    {
        if (!ok)
            throw new InvalidOperationException("Rally check " + checks);
        checks++;
    }
    void Start()
    {
        controls = new Rally();
        var cockpit = controls.Cockpit;
        var drive = cockpit.Drive;
        Check(controls.asset.actionMaps.Count == 1 && cockpit.Get().actions.Count == 3);
        Check(controls.Contains(drive) && controls.FindAction("Cockpit/Drive") == drive);
        Check(controls.asset.FindAction(drive.id) == drive);
        Check(controls.asset.FindActionMap(cockpit.Get().id) == cockpit.Get());
        Check(cockpit.Get().bindings.Count == 10 && drive.bindings.Count == 6);
        Check(controls.PadScheme.name == "Pad" && controls.KeysScheme.bindingGroup == "Keys");
        Check(controls.FindBinding(new InputBinding("<Gamepad>/buttonSouth"), out var found) == 0 && found == cockpit.Boost);
        var saved = controls.asset.ToJson();
        var restored = InputActionAsset.FromJson(saved);
        Check(restored.ToJson() == saved);
        Check(!string.IsNullOrEmpty(unityJson) && saved == unityJson);
        Check(restored.FindAction("Recover").id == cockpit.Recover.id);
        Destroy(restored);
        Check(stick.controlPath == "<Gamepad>/leftStick" && boost.controlPath == "<Gamepad>/buttonSouth");
        Check(stick.control != null && boost.control != null && stick.control.device == boost.control.device);
        Check(stick.movementRange == 150);
        cockpit.AddCallbacks(this);
        cockpit.AddCallbacks(this);
        cockpit.RemoveCallbacks(this);
        cockpit.SetCallbacks(this);
        cockpit.Enable();
        Check(cockpit.enabled && drive.enabled);
        ready = true;
    }
    public void OnDrive(InputAction.CallbackContext c)
    {
        observed = c.ReadValue<Vector2>();
        if (c.performed)
            updates++;
    }
    public void OnBoost(InputAction.CallbackContext c)
    {
        if (c.performed)
            pressed++;
        if (c.canceled)
            released++;
    }
    public void OnRecover(InputAction.CallbackContext c)
    {
        if (c.performed)
            resets++;
    }
    void Update()
    {
        drive = controls.Cockpit.Drive.ReadValue<Vector2>();
        var pad = Gamepad.current;
        if (pad != null)
        {
            raw = pad.leftStick.ReadUnprocessedValue();
            axis = pad.leftStick.x.ReadValue();
            magnitude = pad.leftStick.EvaluateMagnitude();
        }
        boosting = controls.Cockpit.Boost.IsPressed();
    }
    void OnDestroy()
    {
        if (controls == null)
            return;
        controls.Cockpit.RemoveCallbacks(this);
        controls.Disable();
        controls.Dispose();
    }
}
