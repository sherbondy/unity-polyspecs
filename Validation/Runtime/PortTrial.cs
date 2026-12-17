using UnityEngine;
using UnityEngine.InputSystem;
public sealed class PortTrial : MonoBehaviour
{
    public string notes = "";
    public void OnDeviceLost(PlayerInput p)
    {
        notes += "L" + p.devices.Count;
    }
    public void OnDeviceRegained(PlayerInput p)
    {
        notes += "R" + p.devices.Count;
    }
    public void OnControlsChanged(PlayerInput p)
    {
        notes += "C" + p.devices.Count;
    }
    public void OnGo(InputValue value)
    {
        notes += value.isPressed ? "X" : "x";
    }
}
