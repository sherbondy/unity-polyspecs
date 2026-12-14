using UnityEngine;
using UnityEngine.UIElements;
using Unity.Netcode.Samples.MultiplayerUseCases.Common;
using System.Collections.Generic;
using System;

// Only the UI helper from the pinned multiplayer example is staged. No
// networking code, identity provider or multiplayer session participates.
public sealed class EntryTrial : MonoBehaviour
{
    [NonSerialized] public TextField pilot;
    [NonSerialized] public IntegerField deck;
    [NonSerialized] public Toggle ready;
    [NonSerialized] public Button board;
    [NonSerialized] public Label ticket;
    [NonSerialized] public int words, numbers, toggles, boards, wordBubble, numberBubble;
    [NonSerialized] public List<string> log = new List<string>();

    public void Start()
    {
        var root = GetComponent<UIDocument>().rootVisualElement;
        ticket = root.Q<Label>("Ticket");
        pilot = UIElementsUtils.SetupStringField("Pilot", "Call sign", "Map", ChangeName, root);
        deck = UIElementsUtils.SetupIntegerField("Deck", 2, ChangeDeck, root);
        ready = UIElementsUtils.SetupToggle("Ready", "", "Ready to board", false, _ => ++toggles, root);
        board = UIElementsUtils.SetupButton("Board", Board, true, root, "Board");
        pilot.isDelayed = true;
        pilot.textEdition.placeholder = "Call sign";
        pilot.RegisterCallback<InputEvent>(Edit);
        pilot.RegisterCallback<FocusInEvent>(_ => log.Add("in"));
        pilot.RegisterCallback<FocusOutEvent>(_ => log.Add("out"));
        pilot.RegisterCallback<BlurEvent>(_ => log.Add("blur"));
        root.RegisterCallback<ChangeEvent<string>>(_ => ++wordBubble);
        root.RegisterCallback<ChangeEvent<int>>(_ => ++numberBubble);
    }

    void Edit(InputEvent e)
    {
        log.Add("I " + e.previousData + ">" + e.newData + "@" + pilot.text + "/" + pilot.value);
    }

    void ChangeName(ChangeEvent<string> e)
    {
        words++;
        log.Add("V " + e.previousValue + ">" + e.newValue + "@" + pilot.text + "/" + pilot.value);
    }

    void ChangeDeck(ChangeEvent<int> e)
    {
        numbers++;
        log.Add("N " + e.previousValue + ">" + e.newValue);
    }

    void Board()
    {
        if (!ready.value || string.IsNullOrEmpty(pilot.value)) return;
        boards++;
        ticket.text = pilot.value + " / Deck " + deck.value;
    }
}
