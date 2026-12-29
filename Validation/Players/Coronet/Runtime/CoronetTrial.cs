using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CoronetTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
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

    public UIDocument menu;
    public GameObject results;
    const string Key = "muteMusic";
    int elapsed, hadPreference, preference, changes;
    UIDocument overlay;
    VisualElement title, options, about;
    SliderInt speed;
    Toggle setting;
    Label speedText;
    ScrollView scroll;

    void Awake()
    {
        hadPreference = PlayerPrefs.HasKey(Key) ? 1 : 0;
        preference = PlayerPrefs.GetInt(Key);
        PlayerPrefs.SetInt(Key, 0);
        Application.targetFrameRate = 60;
    }

    void Click(VisualElement panel, string name)
    {
        var control = panel.Q<Button>(name);
        Check(control != null && control.panel != null, "Button missing from panel");
        using (var click = ClickEvent.GetPooled())
        {
            click.target = control;
            control.SendEvent(click);
        }
    }

    void Snap(VisualElement e)
    {
        Note(e.name.Length);
        Note(e.resolvedStyle.display == DisplayStyle.Flex);
        Note(e.enabledInHierarchy);
        Note(e.panel != null);
    }

    void Advance()
    {
        elapsed = 0;
        End();
    }

    void OnDestroy()
    {
        if (hadPreference == 0) PlayerPrefs.DeleteKey(Key);
        else PlayerPrefs.SetInt(Key, preference);
    }

    void Update()
    {
        if (complete) return;
        ++elapsed;
        if (elapsed < 3) return;
        if (stage == 0)
        {
            var root = menu.rootVisualElement;
            title = root.Q("TitleScreen");
            options = root.Q("OptionsScreen");
            about = root.Q("AboutScreen");
            Check(title != null && options != null && about != null, "Nested UXML templates");
            if (failure != null && failure.Length > 0) return;
            speed = options.Q<SliderInt>("speed-slider");
            setting = options.Q<Toggle>("music-toggle");
            speedText = options.Q<Label>("speed-value-label");
            scroll = about.Q<ScrollView>();
            Check(speed != null && setting != null && speedText != null && scroll != null, "Screen controls");
            if (!string.IsNullOrEmpty(failure)) return;
            speed.RegisterValueChangedCallback(_ => changes++);
            setting.RegisterValueChangedCallback(_ => changes++);
        }
        if (stage <= 9)
        {
            if (stage == 8 && (elapsed < 8 || scroll.transform.position.y != 0)) return;
            Snap(title); Snap(options); Snap(about);
            Note(title.Q<Button>("start").text == "Start");
            if (stage == 0) Click(title, "options");
            if (stage >= 1 && stage <= 6)
            {
                Note(speed.value); Note(speed.lowValue); Note(speed.highValue);
                Note(speedText.text == speed.value.ToString());
                Note(Time.timeScale); Note(setting.value);
                Note(setting.text == "ON"); Note(PlayerPrefs.GetInt(Key));
                Note(changes);
                if (stage == 1) { speed.value = 2; setting.value = true; }
                if (stage == 2) { speed.value = 20; setting.value = false; }
                if (stage == 3) { speed.value = -1; setting.value = true; }
                if (stage == 4) { speed.SetValueWithoutNotify(2); setting.SetValueWithoutNotify(false); }
                if (stage == 5) { speed.value = 1; setting.value = true; }
                if (stage == 6)
                {
                    // Opening options syncs the authored slider from 2 to the
                    // current speed, then the four pairs of edits fire.
                    Check(changes == 9 && Time.timeScale == 1 && speedText.text == "1", "Options callbacks");
                    Click(options, "back-button");
                }
            }
            if (stage == 7) Click(title, "about");
            if (stage == 8)
            {
                Note(scroll.transform.position);
                Check(about.resolvedStyle.display == DisplayStyle.Flex, "About screen");
                Click(about, "back-button");
            }
            if (stage == 9)
            {
                Check(title.resolvedStyle.display == DisplayStyle.Flex, "Return to title");
                overlay = Instantiate(results).GetComponent<UIDocument>();
            }
            Advance();
            return;
        }
        var doc = overlay.rootVisualElement;
        var labels = new VisualElement[] {
            doc.Q<Label>("match-over-label"), doc.Q<Label>("winner-is-label"),
            doc.Q<Label>("winner-label"), doc.Q<Button>("main-menu-button")
        };
        int n = stage - 10;
        if (labels[n].style.opacity.value < 1f) return;
        for (int i = 0; i < labels.Length; ++i)
        {
            var element = labels[i];
            Note(element != null && element.panel != null);
            if (i <= n)
            {
                Note(element.style.opacity.value); Note(element.style.top.value.value);
                Check(element.style.opacity.value == 1, "Completion order");
            }
        }
        if (n == 3)
        {
            Note(doc.Q<Label>("winner-label").text.EndsWith("!!"));
            Note(doc.Q<Button>("main-menu-button").text == "Main Menu");
            complete = true;
        }
        Advance();
    }
}
