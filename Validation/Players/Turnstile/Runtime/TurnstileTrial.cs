using System;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.EventSystems;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(-29000)]
public sealed class TurnstileTrial : MonoBehaviour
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

    public UIvsGameInputHandler controls;
    Gamepad pad;
    int tick;
    bool sawTurn, sawShot, sawChoice, sawMenu;
    Quaternion start;
    string status;

    // PlayerInput chooses devices in OnEnable. Supply the pad before it runs.
    void Awake() => pad = InputSystem.AddDevice<Gamepad>();

    void Start()
    {
        UnityEngine.Random.InitState(78);
        controls.playerInput.SwitchCurrentControlScheme("Gamepad", pad);
        start = controls.transform.rotation;
        status = controls.statusBarText.text;
    }

    void Update()
    {
        if (complete) return;
        ++tick;
        var state = new GamepadState
        {
            rightStick = tick >= 9 && tick < 16 ? new Vector2(.67f, .22f)
                : tick >= 65 && tick < 73 ? new Vector2(-.83f, -.19f) : Vector2.zero,
            leftTrigger = tick >= 25 && tick < 57 ? 1f : 0f,
            rightTrigger = tick == 17 || tick == 39 || tick == 73 ? 1f : 0f
        };
        if (tick == 33 || tick == 49) state = state.WithButton(GamepadButton.South);
        if (tick == 41) state = state.WithButton(GamepadButton.DpadRight);
        if (tick == 81) state = state.WithButton(GamepadButton.East);
        InputSystem.QueueStateEvent(pad, state);
    }

    void StringState(string text)
    {
        int h = 0;
        if (text != null)
            for (int i = 0; i < text.Length; i++) h = unchecked(h * 31 + text[i]);
        Note(h & 65535); Note((h >> 16) & 65535);
    }

    void LateUpdate()
    {
        if (complete) return;
        var player = controls.playerInput;
        var chosen = EventSystem.current.currentSelectedGameObject;
        var active = player.actions;
        Check(controls.inGameUI.activeSelf != controls.mainMenuUI.activeSelf, "Menu visibility");
        Check(player.GetDevice<Gamepad>() == pad, "Pairing");
        Note(controls.inGameUI.activeSelf);
        Note(controls.mainMenuUI.activeSelf);
        Note(controls.menuButton.activeSelf);
        Note(player.inputIsActive);
        Note(active.FindAction("Player/Fire").enabled);
        Note(active.FindAction("Player/UIEngage").enabled);
        Note(active.FindAction("UI/Submit").enabled);
        Note(active.FindAction("Player/Look").ReadValue<Vector2>());
        Note(controls.transform.forward);
        Note(controls.transform.up);
        Note(chosen == controls.firstNavigationSelection);
        Note(chosen == controls.firstButtonInMainMenu);
        StringState(chosen ? chosen.name : "");
        StringState(controls.statusBarText.text);
        StringState(player.currentControlScheme);
        var bodies = FindObjectsByType<Rigidbody>();
        int shots = 0;
        foreach (var b in bodies)
            if (b.name == controls.projectile.name + "(Clone)") shots++;
        Note(shots);
        sawTurn |= Quaternion.Angle(start, controls.transform.rotation) > .25f;
        sawShot |= shots > 0;
        sawChoice |= controls.statusBarText.text != status;
        sawMenu |= controls.mainMenuUI.activeSelf;
        if (tick % 8 == 0) End();
        if (tick == 96)
        {
            Check(sawTurn && sawShot, "Missing look or projectile");
            Check(sawChoice, "No button submission");
            Check(sawMenu, "Menu never displayed");
            complete = true;
        }
    }
}
