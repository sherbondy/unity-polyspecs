using UnityEngine;
using UnityEngine.InputSystem;

public sealed class SwitchTrial : MonoBehaviour
{
    public PlayerInput template;
    public int checks;
    public string summary = "", events = "";
    public bool done;
    PlayerInput pilot;
    InputActionAsset generation;
    public void Changed(PlayerInput p)
    {
        events += "C" + p.devices.Count;
    }
    public void Drive(InputAction.CallbackContext a)
    {
        events += ((int)a.phase).ToString();
    }
    void Mark(string label)
    {
        var p = pilot;
        summary += label + " " + p.user.valid + " " + p.user.id + " " + p.devices.Count + " " + p.currentControlScheme + " " +
            (p.currentActionMap == null ? "-" : p.currentActionMap.name) + " " + p.inputIsActive + " " +
            (p.actions == null ? "-" : p.actions.enabled.ToString()) + " " + events + "|";
        events = "";
        checks++;
    }
    public void Begin()
    {
        pilot = new GameObject("Controller").AddComponent<PlayerInput>();
        pilot.notificationBehavior = PlayerNotifications.InvokeCSharpEvents;
        pilot.onControlsChanged += Changed;
        pilot.defaultActionMap = "Drive";
        pilot.defaultControlScheme = "Pad";
        pilot.neverAutoSwitchControlSchemes = true;
        Mark("empty");
        pilot.actions = template.actions;
        Mark("bound");
        var a = pilot.actions;
        generation = InputActionAsset.FromJson(a.ToJson());
        pilot.actions = generation;
        Mark("replace");
        pilot.DeactivateInput();
        Mark("pause");
        pilot.actions = a;
        Mark("swap");
        pilot.ActivateInput();
        Mark("awake");
        pilot.notificationBehavior = PlayerNotifications.InvokeUnityEvents;
        var go = a.FindAction("Go");
        var ev = new PlayerInput.ActionEvent(go);
        ev.AddListener(Drive);
        pilot.actionEvents = new[] { ev };
        Mark(ev.actionName + " " + (ev.actionId == go.id.ToString()) + " " + pilot.actionEvents.Count);
    }
    public void Finish()
    {
        Mark("event");
        pilot.enabled = false;
        Mark("off");
        Destroy(pilot.gameObject);
        Destroy(generation);
        done = true;
    }
    void Update()
    {
        if (done || Gamepad.current == null)
            return;
        if (!pilot)
            Begin();
        else if (Gamepad.current.buttonSouth.isPressed)
            Finish();
    }
}
