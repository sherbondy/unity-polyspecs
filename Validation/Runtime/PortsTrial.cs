using System;
using UnityEngine;
using UnityEngine.InputSystem;
public sealed class PortsTrial : MonoBehaviour
{
    public PlayerInput template;
    public PortTrial port, child;
    public string summary = "", events = "";
    public int checks, stage, mode;
    public bool done;
    public void Lost(PlayerInput p)
    {
        events += "L" + p.devices.Count;
    }
    public void Return(PlayerInput p)
    {
        events += "R" + p.devices.Count;
    }
    public void Changed(PlayerInput p)
    {
        events += "C" + p.devices.Count;
    }
    void Actions(InputAction.CallbackContext ctx)
    {
        events += (int)ctx.phase;
    }
    void Row(string note)
    {
        var p = template;
        var scheme = p.currentControlScheme;
        summary += mode + " " + note + " " + p.devices.Count + " " + scheme + " " + p.hasMissingRequiredDevices + " [" + port.notes + "][" + child.notes + "][" + events + "]|";
        port.notes = child.notes = events = "";
        checks++;
    }
    void Update()
    {
        if (done)
            return;
        if (stage != 0)
            Step();
        else if (Gamepad.current != null)
            Begin();
    }
    public void Begin()
    {
        template.onDeviceLost += Lost;
        template.onDeviceRegained += Return;
        template.onControlsChanged += Changed;
        template.onActionTriggered += Actions;
        template.deviceLostEvent.AddListener(Lost);
        template.deviceRegainedEvent.AddListener(Return);
        template.controlsChangedEvent.AddListener(Changed);
        StartPlayer();
    }
    public void StartPlayer()
    {
        template.notificationBehavior = (PlayerNotifications)mode;
        template.gameObject.SetActive(true);
        Row("start");
        stage = 1;
    }
    public void Step()
    {
        if (stage == 1)
        {
            Row("pressed");
            stage = 2;
        }
        else if (stage == 2)
        {
            Row("released");
            stage = 3;
        }
        else if (stage == 3)
        {
            Row("lost");
            stage = 4;
        }
        else if (stage == 4)
        {
            Row("returned");
            template.gameObject.SetActive(false);
            Row("disabled");
            mode++;
            if (mode <= 3)
                StartPlayer();
            else
            {
                stage = 5;
                done = true;
            }
        }
    }
}
