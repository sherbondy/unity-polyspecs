using System;
using UnityEngine;
using UnityEngine.InputSystem;

public sealed class RosterTrial : MonoBehaviour
{
    public PlayerInput template;
    public string summary = "";
    public int checks;
    public bool done;
    PlayerInput first, second;
    public string events = "";
    string Describe(PlayerInput p)
    {
        var k = p.GetDevice<Keyboard>();
        var g = p.GetDevice<Gamepad>();
        return p.playerIndex + "/" + p.splitScreenIndex + " " + p.currentControlScheme + " " + p.user.valid + " " +
            p.devices.Count + " " + (k == null ? "-" : "K") + (g == null ? "-" : "G") + " " + p.inputIsActive + " " +
            (p.currentActionMap == null ? "-" : p.currentActionMap.name) + " " + p.actions.enabled + " " + p.hasMissingRequiredDevices;
    }
    void Mark(string label)
    {
        summary += label + " " + PlayerInput.all.Count + " " + PlayerInput.isSinglePlayer +
            (first == null ? "" : " " + Describe(first)) + (second == null ? "" : ";" + Describe(second)) + " " + events + "|";
        events = "";
        checks++;
    }
    void Listen(PlayerInput p)
    {
        p.onControlsChanged += Changed;
        p.onDeviceLost += Lost;
        p.onDeviceRegained += Regained;
    }
    void Changed(PlayerInput p)
    {
        events += "C" + p.playerIndex;
    }
    void Lost(PlayerInput p)
    {
        events += "L" + p.playerIndex;
    }
    void Regained(PlayerInput p)
    {
        events += "R" + p.playerIndex;
    }
    public void Begin()
    {
        first = PlayerInput.Instantiate(template.gameObject, 4, "Keyboard", 2, Keyboard.current);
        Listen(first);
        Mark("one");
        second = PlayerInput.Instantiate(template.gameObject, 1, "Pad", 3, Gamepad.current);
        Listen(second);
        Mark("two");
        Mark((first.actions == template.actions ? "T" : "t") + (second.actions == first.actions ? "D" : "d") +
            (PlayerInput.GetPlayerByIndex(1) == second ? "B" : "b") + (PlayerInput.FindFirstPairedToDevice(Keyboard.current) == first ? "F" : "f"));
        first.DeactivateInput();
        Mark("pause");
        first.ActivateInput();
        Mark("resume");
        second.enabled = false;
        Mark("disabled");
        first.SwitchCurrentControlScheme("Pad", Gamepad.current);
        Mark("changed");
        Mark(first.SwitchCurrentControlScheme(Keyboard.current) ? "yes" : "no");
        first.neverAutoSwitchControlSchemes = true;
        second.enabled = true;
        Mark("again");
        first.enabled = false;
        Mark("other");
        first.enabled = true;
        Mark("reenable");
        first.enabled = second.enabled = false;
        Mark("empty");
        done = true;
    }
    void Update()
    {
        if (!done && Keyboard.current != null && Gamepad.current != null)
            Begin();
    }
    void OnDestroy()
    {
        if (first != null)
            Destroy(first.gameObject);
        if (second != null)
            Destroy(second.gameObject);
    }
}
