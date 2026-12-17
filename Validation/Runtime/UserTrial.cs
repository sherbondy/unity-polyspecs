using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Users;

public sealed class UserTrial : MonoBehaviour
{
    const string Source = @"{""name"":""Time Trial"",""maps"":[{""name"":""Drive"",""actions"":[{""name"":""Go"",""type"":""Value"",""expectedControlType"":""Axis""}],""bindings"":[{""action"":""Go"",""path"":""<Keyboard>/w"",""groups"":""Keys""},{""action"":""Go"",""path"":""<Gamepad>/buttonSouth"",""groups"":""Pad""}]}],""controlSchemes"":[{""name"":""Keyboard"",""bindingGroup"":""Keys"",""devices"":[{""devicePath"":""<Keyboard>""}]},{""name"":""Pad"",""bindingGroup"":""Pad"",""devices"":[{""devicePath"":""<Gamepad>""}]}]}";
    InputUser pilot, guest;
    InputActionAsset asset, second;
    public int checks;
    public int stage;
    public float one, two;
    public string summary = "";
    public string events = "";
    public int firstIndex;
    void Check(bool ok)
    {
        if (!ok)
            throw new InvalidOperationException("Pairing check " + checks);
        checks++;
    }
    void Changed(InputUser user, InputUserChange change, InputDevice device)
    {
        events += ((int)change).ToString() + ":" + user.pairedDevices.Count + ",";
    }
    void Begin()
    {
        var k = Keyboard.current;
        var g = Gamepad.current;
        firstIndex = InputUser.all.Count;
        asset = InputActionAsset.FromJson(Source);
        second = InputActionAsset.FromJson(Source);
        InputUser.onChange += Changed;
        pilot = InputUser.CreateUserWithoutPairedDevices();
        var copy = pilot;
        Check(pilot.valid && pilot.index == firstIndex && pilot.pairedDevices.Count == 0);
        Check(copy == pilot && copy.id != 0 && copy.GetHashCode() == (int)copy.id);
        pilot.AssociateActionsWithUser(asset);
        Check(pilot.actions == asset && asset.devices.Value.Count == 0);
        InputUser.PerformPairingWithDevice(k, pilot);
        Check(InputUser.FindUserPairedToDevice(k).Value == copy);
        Check(copy.pairedDevices.Count == 1 && copy.pairedDevices[0] == k);
        pilot.ActivateControlScheme("keyboard");
        Check(asset.bindingMask.Value.groups == "Keys" && pilot.controlScheme.Value.name == "Keyboard");
        var match = pilot.controlSchemeMatch;
        Check(match.isSuccessfulMatch && match.score == 2 && match.devices.Count == 1);
        Check(match[0].control == k && match[0].device == k && match[0].requirementIndex == 0);
        Check(!match[0].isOptional && match[0].requirement.controlPath == "<Keyboard>");
        asset.Enable();
        pilot.ActivateControlScheme("Keyboard");
        InputUser.PerformPairingWithDevice(k, pilot);
        Check(copy.pairedDevices.Count == 1);
        InputUser.PerformPairingWithDevice(g, pilot);
        Check(asset.devices.Value.Count == 2);
        copy.UnpairDevice(k);
        Check(!copy.controlSchemeMatch.isSuccessfulMatch && pilot.hasMissingRequiredDevices);
        pilot.ActivateControlScheme("Pad");
        Check(copy.controlScheme.Value.bindingGroup == "Pad" && !pilot.hasMissingRequiredDevices);
        guest = InputUser.PerformPairingWithDevice(k);
        guest.AssociateActionsWithUser(second);
        guest.ActivateControlScheme("Keyboard");
        second.Enable();
        Check(InputUser.all.Count == firstIndex + 2 && InputUser.all[firstIndex + 1] == guest);
        Check(asset.devices.Value[0] == g && second.devices.Value[0] == k);
        using (var available = InputUser.GetUnpairedInputDevices())
        {
            Check(!available.Contains(k) && !available.Contains(g));
        }
        var requirement = new InputControlScheme.DeviceRequirement { controlPath = "<Gamepad>" };
        var optional = new InputControlScheme.DeviceRequirement { controlPath = "<Mouse>", isOptional = true };
        var scheme = new InputControlScheme("Race", new[] { requirement, optional }, "Swift");
        using (var selection = scheme.PickDevicesFrom(new InputDevice[] { g, k }))
        {
            Check(selection.isSuccessfulMatch && selection.hasMissingOptionalDevices && selection.score == 2);
            Check(selection.devices.Count == 1 && selection.devices[0] == g);
        }
        Check(InputControlScheme.FindControlSchemeForDevice(g, asset.controlSchemes).Value.name == "Pad");
        Check(InputControlScheme.FindControlSchemeForDevices(new InputDevice[] { k }, asset.controlSchemes).Value.name == "Keyboard");
        summary = "Users ready";
        stage = 1;
    }
    void Update()
    {
        if (stage == 0 && Keyboard.current != null && Gamepad.current != null)
            Begin();
        if (stage == 0 || stage > 3)
            return;
        one = asset["Go"].ReadValue<float>();
        two = second["Go"].ReadValue<float>();
        if (stage == 1 && pilot.lostDevices.Count != 0)
        {
            Check(pilot.hasMissingRequiredDevices && pilot.lostDevices.Count == 1);
            Check(pilot.pairedDevices.Count == 0 && guest.pairedDevices.Count == 1);
            stage = 2;
        }
        if (stage == 2 && pilot.pairedDevices.Count != 0)
        {
            Check(!pilot.hasMissingRequiredDevices && pilot.lostDevices.Count == 0);
            Check(pilot.pairedDevices.Count == 1 && InputUser.FindUserPairedToDevice(Gamepad.current) == pilot);
            stage = 3;
        }
        if (stage == 3 && one == 1 && two == 1)
        {
            var stale = pilot;
            pilot.UnpairDevicesAndRemoveUser();
            Check(!stale.valid && !pilot.valid && pilot.id == 0 && stale.id != 0);
            Check(guest.index == firstIndex);
            bool threw = false;
            try
            {
                firstIndex = stale.index;
            }
            catch (InvalidOperationException) { threw = true; }
            Check(threw);
            guest.UnpairDevicesAndRemoveUser();
            Check(InputUser.all.Count == firstIndex);
            InputUser.onChange -= Changed;
            summary = "Users PASS";
            stage = 4;
        }
    }
    void OnDestroy()
    {
        InputUser.onChange -= Changed;
        if (pilot.valid)
            pilot.UnpairDevicesAndRemoveUser();
        if (guest.valid)
            guest.UnpairDevicesAndRemoveUser();
        if (asset != null)
        {
            asset.Disable();
            Destroy(asset);
        }
        if (second != null)
        {
            second.Disable();
            Destroy(second);
        }
    }
}
