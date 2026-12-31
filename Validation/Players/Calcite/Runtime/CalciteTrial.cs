using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CalciteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[18];
    public float[] samples = new float[6000];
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

    public UIDocument board;
    ScrollView list;
    Slider level;
    Toggle pin;
    TextField label;
    DropdownField mode;
    Button apply;
    Image icon;
    int tick, levels, pins, names, modes, clicks;
    float previous, current;
    bool fromKeyboard;

    void Start()
    {
        list = new ScrollView(ScrollViewMode.Vertical);
        list.style.width = 224;
        list.style.height = 156;
        list.usageHints = UsageHints.DynamicTransform;
        board.rootVisualElement.Add(list);
        level = new Slider("Glow", 0, 10);
        pin = new Toggle("Pin");
        label = new TextField("Call sign");
        label.selectAllOnFocus = false;
        label.selectAllOnMouseUp = true;
        mode = new DropdownField("Map", new List<string>{"Sea", "Air", "Rail"}, 1);
        apply = new Button { name = "Go", text = "Apply" };
        var trigger = new Clickable(() => clicks++);
        trigger.clickedWithEventInfo += Inspect;
        apply.clickable = trigger;
        icon = new Image { image = Texture2D.whiteTexture };
        list.Add(level); list.Add(pin); list.Add(label); list.Add(mode); list.Add(apply); list.Add(icon);
        foreach (var e in list.Children()) { e.style.height = 26; e.style.flexShrink = 0; }
        level.RegisterValueChangedCallback(Capture);
        pin.RegisterValueChangedCallback(_ => pins++);
        label.RegisterValueChangedCallback(_ => names++);
        mode.RegisterValueChangedCallback(_ => modes++);
        VisualElement query = list.Query<Button>("Go");
        Check(query == apply, "Query by button name");
        Check(list.contentContainer.childCount == 6, "Six controls");
        level.SetValueWithoutNotify(2); pin.SetValueWithoutNotify(true);
        label.SetValueWithoutNotify("Luma"); mode.SetValueWithoutNotify("Rail");
    }
    void Capture(ChangeEvent<float> e)
    {
        previous = e.previousValue; current = e.newValue; levels++;
        apply.text = current >= 5 ? "Apply" : "Dim";
    }
    void Inspect(EventBase e) { fromKeyboard = e is NavigationSubmitEvent; }

    void Update()
    {
        if (complete || ++tick % 2 != 0) return;
        switch (stage)
        {
            case 1:
                level.value = 4; label.value = "Star"; mode.value = "Air"; pin.value = false; break;
            case 2:
                label.value = "Star"; level.value = 22; mode.value = "Unlisted"; break;
            case 3:
                label.maxLength = 3; mode.choices = new List<string>{"Air", "Balloon", "Sea"}; break;
            case 4:
                mode.index = 1; level.highValue = 7; level.lowValue = 5; apply.Focus(); break;
            case 5:
                level.SetValueWithoutNotify(-10); mode.index = 77; break;
            case 6:
                label.value = "Beacon"; label.isReadOnly = true; break;
            case 7:
                apply.style.visibility = Visibility.Hidden; mode.value = "Sea"; pin.value = true; break;
            case 8:
                apply.style.visibility = StyleKeyword.Null;
                level.SetEnabled(false); label.SetValueWithoutNotify("North"); break;
            case 9:
                level.value = 6; pin.SetValueWithoutNotify(false); mode.SetValueWithoutNotify("Air"); break;
            case 10:
                label.maxLength = -1; label.isReadOnly = false; label.value = "South";
                apply.clickable.clickedWithEventInfo -= Inspect; break;
            case 11:
                apply.text = "Done"; level.SetEnabled(true); pin.Focus(); break;
            case 12:
                level.lowValue = 8; level.highValue = -2; level.value = .25f; break;
            case 13:
                mode.choices = new List<string>(); mode.value = "Sea"; break;
            case 14:
                level.value = -12; level.value = 18; mode.choices = new List<string>{"Red","Blue"}; break;
            case 15:
                mode.SetValueWithoutNotify("Blue"); level.Focus(); break;
            case 16:
                level.Blur(); list.scrollOffset = new Vector2(0, 18); break;
        }
        Note((int)list.panel.contextType); Note((int)list.usageHints);
        Note(level.lowValue); Note(level.highValue); Note(level.value); Note(levels);
        Note(previous); Note(current); Note(level.enabledInHierarchy);
        Note(pin.value); Note(pins); Note(label.value.Length); Note(names); Note(label.isReadOnly);
        Note(mode.index); Note(mode.choices.Count); Note(mode.value == "Air"); Note(mode.value == "Sea");
        Note(mode.value == "Unlisted"); Note(mode.value == "Blue"); Note(modes);
        Note(apply.text == "Dim"); Note(apply.text == "Done"); Note(clicks); Note(fromKeyboard);
        Note((int)apply.resolvedStyle.visibility);
        Note(apply.style.visibility == Visibility.Hidden);
        Note(apply.style.visibility != StyleKeyword.Null);
        var focus = list.focusController.focusedElement;
        Note(focus == apply); Note(focus == pin); Note(focus == level); Note(focus == null);
        Note(icon.image == Texture2D.whiteTexture); Note(list.verticalScroller.lowValue);
        Check(apply.panel == list.panel && pin.panel == list.panel, "Panel membership");
        End();
        complete = stage == sections.Length;
    }
}
