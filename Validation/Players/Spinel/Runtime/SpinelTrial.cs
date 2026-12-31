using System;
using System.Collections.Generic;
using UnityEngine;
using TMPro;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SpinelTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[512];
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


    public Font sourceFont;
    readonly FastAction changes = new FastAction();
    readonly FastAction<int> updates = new FastAction<int>();
    int runs, balance;
    void First() { runs = runs * 10 + 1; changes.Remove(First); }
    void Second() { runs = runs * 10 + 2; }
    void Add(int x) { balance += x; }
    void Discount(int x) { balance -= x / 2; updates.Remove(Discount); }

    void Move(TMP_InputField field, KeyCode key, bool extend)
    {
        // Use the word modifier for either a desktop or a mobile player.
        var e = new Event { type = EventType.KeyDown, keyCode = key,
            modifiers = EventModifiers.Control | EventModifiers.Command |
                (extend ? EventModifiers.Shift : EventModifiers.None) };
        field.ProcessEvent(e);
        Note(field.selectionStringAnchorPosition);
        Note(field.selectionStringFocusPosition);
        Note(field.stringPosition);
        Note(field.text.Length);
        End();
    }

    void Start()
    {
        changes.Add(First); changes.Add(First); changes.Add(Second);
        changes.Call(); Note(runs);
        changes.Call(); Note(runs);
        changes.Remove(First); changes.Remove(Second);
        changes.Call(); Note(runs);
        Check(runs == 122, "ordered removal while invoking"); End();

        updates.Add(Add); updates.Add(Discount);
        updates.Call(8); Note(balance);
        updates.Call(6); Note(balance);
        updates.Remove(Add);
        updates.Call(4); Note(balance);
        Check(balance == 10, "typed subscriber lifetime"); End();

        var a = new TMP_Offset(1, 2, 3, 4);
        var b = new TMP_Offset(1, 2, 3, 4);
        var c = new TMP_Offset(1, 2, 4, 3);
        Note(a.Equals(b)); Note(a.Equals((object)b)); Note(a.GetHashCode() == b.GetHashCode());
        Note(a.Equals(c)); Note(a == b); Note(a != c);
        Check(a.Equals(b) && !a.Equals(c), "offset field equality"); End();
        var red = new Color32(237, 60, 35, 91);
        var one = new HighlightState(red, a);
        var two = new HighlightState(red, b);
        var other = new HighlightState(red, c);
        var colors = new Dictionary<HighlightState, int> { [one] = 4, [other] = 3 };
        Note(one.Equals(two)); Note(one.Equals((object)two)); Note(one.Equals(other));
        Note(one.GetHashCode() == two.GetHashCode()); Note(colors[two]); Note(colors.Count);
        Check(colors[two] == 4 && colors[other] == 3, "nested padding in highlight key"); End();
        var hud = new GameObject("HUD", typeof(RectTransform));
        hud.AddComponent<Canvas>().renderMode = RenderMode.WorldSpace;
        var panel = new GameObject("Seat", typeof(RectTransform));
        panel.SetActive(false);
        panel.transform.SetParent(hud.transform, false);
        var viewport = new GameObject("Frame", typeof(RectTransform));
        viewport.transform.SetParent(panel.transform, false);
        var box = new GameObject("Label", typeof(RectTransform));
        box.transform.SetParent(viewport.transform, false);
        var face = TMP_FontAsset.CreateFontAsset(sourceFont, 40, 5, UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA, 512, 512);
        var label = box.AddComponent<TextMeshProUGUI>();
        label.font = face;
        label.fontSize = 32;
        label.rectTransform.sizeDelta = new Vector2(280, 92);
        var field = panel.AddComponent<TMP_InputField>();
        field.textComponent = label;
        field.textViewport = (RectTransform)viewport.transform;
        var graphic = panel.AddComponent<Image>();
        field.targetGraphic = graphic;
        panel.SetActive(true);
        field.shouldHideSoftKeyboard = true;
        field.SetTextWithoutNotify("Salt lime.pear,ice");
        field.ForceLabelUpdate();
        field.MoveTextStart(false);
        Move(field, KeyCode.RightArrow, false);
        Check(field.stringPosition == 5, "advance by word");
        Move(field, KeyCode.RightArrow, true);
        Move(field, KeyCode.RightArrow, true);
        field.MoveTextEnd(false);
        Move(field, KeyCode.LeftArrow, false);
        Check(field.stringPosition == 15, "back by word");
        Move(field, KeyCode.LeftArrow, true);
        Move(field, KeyCode.LeftArrow, true);
        Destroy(hud); Destroy(face);
        complete = true;
    }
}
