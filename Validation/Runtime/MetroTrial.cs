using UnityEngine;
using UnityEngine.UIElements;
using Unity.MegacityMetro.UI;
using System;

// Runs the UI components locally. This scene never connects to a server.
public sealed class MetroTrial : MonoBehaviour
{
    [NonSerialized] public MatchMakingLoadingBar gauge;
    [NonSerialized] public int confirmed, canceled, hidden;
    [NonSerialized] public VisualElement spinner, spinnerB, modal, window, notice;
    [NonSerialized] public Button confirm, cancel, send;

    // Keep the private trial deterministic in both preview engines.
    void Awake() { Time.captureFramerate = 60; }

    public void Start()
    {
        var root = GetComponent<UIDocument>().rootVisualElement;
        modal = root.Q("modal-window-container");
        window = root.Q("modal-window-panel");
        notice = root.Q("top-message-container");
        spinner = root.Q("matchmaking-loading-bar-0");
        spinnerB = root.Q("matchmaking-loading-bar-1");
        confirm = root.Q<Button>("modal-confirm-button");
        cancel = root.Q<Button>("modal-cancel-button");
        send = root.Q<Button>("Launch");
        gauge = new MatchMakingLoadingBar(root);
        gauge.Enable(true);
        GetComponent<ModalWindow>().OnHideModal += Closed;
        send.clicked += Show;
    }

    void Show()
    {
        gauge.Enable(false);
        send.SetEnabled(false);
        GetComponent<ModalWindow>().Show("Signal the ferry?", "Signal", "Wait", Confirm, Cancel);
    }

    void Confirm() { ++confirmed; }
    void Cancel() { ++canceled; }
    void Closed()
    {
        hidden++;
        GetComponent<Notification>().Message(confirmed > 0 ? "Signal received" : "Waiting at the pier");
    }
}
