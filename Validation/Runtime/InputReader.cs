using UnityEngine;
using UnityEngine.Events;

// SampleLab adapter for the three input signals the upstream menu consumes.
// No game actions, input assets, controllers or cameras are required.
public sealed class InputReader : MonoBehaviour
{
    public event UnityAction MoveSelectionEvent;
    public event UnityAction MenuMouseMoveEvent;
    public bool held;
    public bool LeftMouseDown() => held;
    public void Move() => MoveSelectionEvent?.Invoke();
    public void Aim() => MenuMouseMoveEvent?.Invoke();
}
