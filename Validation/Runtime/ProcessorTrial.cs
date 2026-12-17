using System;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;
using UnityEngine.InputSystem.Processors;

public class GainProcessor : InputProcessor<float>
{
    public enum Mode
    {
        Half = 2, Normal = 7, Fast = 14
    }
    public Mode mode = Mode.Normal;
    public float strength = 1.5f;
    public int steps = 2;
    public bool negative;
    public override float Process(float value, InputControl control)
    {
        float polarity = negative ? -1 : 1;
        float kind = control is KeyControl ? steps : 1;
        return value * strength * polarity * kind;
    }
}
public sealed class DriftProcessor : InputProcessor<Vector2>
{
    public float factor = 3;
    public override Vector2 Process(Vector2 value, InputControl control) =>
        new Vector2(value.y, -value.x) * factor * (control == null ? 2 : 1);
}

public sealed class ProcessorTrial : MonoBehaviour
{
    public int checks;
    public string summary;
    public float scaled, alias, half;
    public Vector2 stick;
    InputAction throttle, turn, trim, reverse;

    void Check(bool ok)
    {
        if (!ok)
            throw new InvalidOperationException("Processor check " + checks);
        checks++;
    }
    void Awake()
    {
        InputSystem.RegisterProcessor<GainProcessor>();
        InputSystem.RegisterProcessor(typeof(GainProcessor), "alt_gain");
        InputSystem.RegisterProcessor<DriftProcessor>();
        Check(InputSystem.TryGetProcessor("gaIN") == typeof(GainProcessor));
        Check(InputSystem.TryGetProcessor("Alt_Gain") == typeof(GainProcessor));
        Check(InputSystem.TryGetProcessor("Drift") == typeof(DriftProcessor));
        Check(InputSystem.TryGetProcessor("invert") == typeof(InvertProcessor));
        Check(InputSystem.TryGetProcessor("NoSuchProcessor") == null);
        Check(InputSystem.ListProcessors().Contains("Gain"));
        InputProcessor processor = new GainProcessor { strength = 7 };
        Check((float)processor.ProcessAsObject(0.5f, null) == 3.5f);
        bool rejected = false;
        try
        {
            processor.ProcessAsObject(1, null);
        }
        catch (ArgumentException) { rejected = true; }
        Check(rejected);
        // Versionless action assets store enum positions. Schema 1 stores values.
        const string stored = "{\"name\":\"Stored\",\"maps\":[{\"name\":\"Move\",\"actions\":[{\"name\":\"Motor\",\"type\":\"Value\",\"processors\":\"Gain(mode=1,negative,strength=1.00),invert\",\"bindings\":[{\"path\":\"<Keyboard>/w\"}]}]}]}";
        var migrated = InputActionAsset.FromJson(stored);
        string setting = migrated.FindAction("Move/Motor", true).processors;
        Check(setting == "Gain(mode=7,negative=true,strength=1);invert");
        var current = InputActionAsset.FromJson(migrated.ToJson());
        Check(current.FindAction("Motor", true).processors == setting);
        Destroy(current);
        Destroy(migrated);
        throttle = new InputAction("Throttle", binding: "<Keyboard>/w", processors: "gain(streNGth=1.25,steps=4),invert");
        turn = new InputAction("Turn", processors: "drift(factor=2)");
        turn.AddCompositeBinding("2DVector").With("Right", "<Keyboard>/d").With("Left", "<Keyboard>/a");
        reverse = new InputAction("Reverse", binding: "<Keyboard>/w", processors: "alt_gain(negative,steps=3)");
        trim = new InputAction("Trim", processors: "Scale(factor=0.5)");
        trim.AddBinding("<Keyboard>/w").WithProcessor<GainProcessor>();
        throttle.Enable();
        turn.Enable();
        trim.Enable();
        reverse.Enable();
        summary = "Processors ready";
    }
    void Update()
    {
        scaled = throttle.ReadValue<float>();
        alias = reverse.ReadValue<float>();
        half = trim.ReadValue<float>();
        stick = turn.ReadValue<Vector2>();
    }
    void OnDestroy()
    {
        throttle?.Dispose();
        turn?.Dispose();
        reverse?.Dispose();
        trim?.Dispose();
    }
}
