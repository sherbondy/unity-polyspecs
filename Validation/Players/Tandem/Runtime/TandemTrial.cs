using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TandemTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public PlayerInputManager manager;
    readonly Gamepad[] pads = new Gamepad[3];
    int tick;
    bool sawFirst, sawThree, sawTeleport;
    Vector3 original;

    void Awake()
    {
        UnityEngine.Random.InitState(1175);
        for (int i = 0; i < pads.Length; i++) pads[i] = InputSystem.AddDevice<Gamepad>();
    }

    PlayerInput Owner(int index)
    {
        foreach (var player in PlayerInput.all)
            if (player.GetDevice<Gamepad>() == pads[index]) return player;
        return null;
    }

    void Queue(int index, bool join, bool trigger)
    {
        var next = new GamepadState { rightTrigger = trigger ? 1f : 0f };
        if (join) next = next.WithButton(GamepadButton.South);
        InputSystem.QueueStateEvent(pads[index], next);
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        if (tick == 49) manager.DisableJoining();
        if (tick == 57) manager.EnableJoining();
        if (tick == 65 && Owner(1)) Destroy(Owner(1).gameObject);
        if (tick == 81 && Owner(0)) Owner(0).DeactivateInput();
        if (tick == 89 && Owner(0)) Owner(0).ActivateInput();
        Queue(0, tick == 9, tick == 17 || tick == 43 || tick == 83 || tick == 91);
        Queue(1, tick == 25 || tick == 73, tick == 33 || tick == 43 || tick == 77);
        Queue(2, tick == 51 || tick == 59, tick == 62 || tick == 91);
    }

    void LateUpdate()
    {
        if (complete) return;
        Check(manager == PlayerInputManager.instance, "Manager changed");
        Check(manager.playerCount == PlayerInput.all.Count, "Roster count");
        Note(manager.playerCount);
        Note(manager.joiningEnabled);
        Note(manager.splitScreen);
        for (int i = 0; i < pads.Length; i++)
        {
            var player = Owner(i);
            Note(player ? player.playerIndex : -1);
            Note(player ? player.splitScreenIndex : -1);
            Note(player && player.inputIsActive);
            Note(player && player.actions["Teleport"].enabled);
            Note(player && player.GetComponent<SimpleMultiplayerPlayer>() != null);
            Note(player ? player.devices.Count : 0);
            Note(player ? player.transform.position : Vector3.zero);
            Note(player && player.camera ? player.camera.rect : default(Rect));
            if (player && i == 0)
            {
                if (!sawFirst) original = player.transform.position;
                sawFirst = true;
                sawTeleport |= original != player.transform.position;
            }
        }
        sawThree |= manager.playerCount == 3;
        if (tick % 8 == 0) End();
        if (tick == 96)
        {
            Check(sawFirst && sawTeleport, "First player did not teleport");
            Check(sawThree && manager.playerCount == 3, "Missing players");
            Check(Owner(0) && Owner(1) && Owner(2), "Missing pairing");
            complete = true;
        }
    }
}
