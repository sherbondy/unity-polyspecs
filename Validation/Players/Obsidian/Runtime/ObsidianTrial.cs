using System;
using System.Collections.Generic;
using UnityEngine;
using System.Threading;
using Cysharp.Threading.Tasks;
using TMPro;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ObsidianTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[9];
    public float[] samples = new float[2048];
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
    int changes, callbacks;
    void Start() { Track().Forget(); }

    void Record((string text, int anchor, int focus) range, string text, int anchor, int focus)
    {
        Note(range.text == text);
        Note(range.text.Length); Note(range.anchor); Note(range.focus);
        Note(callbacks);
        Check(range.text == text && range.anchor == anchor && range.focus == focus, "selection");
        End();
    }

    async UniTask Track()
    {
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
        var ink = graphic.material;
        Note(ink != null);
        Note(ink == graphic.defaultMaterial);
        Note(ink == graphic.material);
        Note(field.targetGraphic == graphic);
        Check(field.targetGraphic == graphic && ink != null, "selection surface");
        End();

        using (var stop = new CancellationTokenSource())
        {
            field.onTextSelection.AddListener((s, a, b) => callbacks++);
            field.onValueChanged.AddListener(s => changes++);
            var value = field.OnValueChangedAsync(stop.Token);
            Note((int)value.Status);
            field.text = "Quest 387";
            var edited = await value;
            Note(edited == field.text);
            Note(edited.Length); Note(changes);
            Check(edited == "Quest 387" && changes == 1, "input event");
            End();

            using (var selection = field.GetAsyncTextSelectionEventHandler(stop.Token))
            {
                var first = selection.OnTextSelectionAsync();
                field.onTextSelection.Invoke(edited, 1, 4);
                Record(await first, edited, 1, 4);
                var second = selection.OnTextSelectionAsync();
                await UniTask.NextFrame();
                field.onTextSelection.Invoke(edited, 8, 3);
                Record(await second, edited, 8, 3);
            }
            field.onTextSelection.Invoke(edited, 0, 0);
            Note(callbacks);
            Check(callbacks == 3, "subscribe and dispose");
            End();

            var chosen = field.OnTextSelectionAsync(stop.Token);
            var end = field.OnEndTextSelectionAsync(stop.Token);
            field.onTextSelection.Invoke(edited, 3, 5);
            Record(await chosen, edited, 3, 5);
            field.onEndTextSelection.Invoke(edited, 3, 5);
            Record(await end, edited, 3, 5);

            var cancelled = field.OnTextSelectionAsync(stop.Token);
            stop.Cancel();
            bool handled = false;
            try { await cancelled; }
            catch (OperationCanceledException) { handled = true; }
            Note(handled);
            field.onTextSelection.Invoke(edited, 2, 6);
            Note(callbacks);
            Check(handled && callbacks == 5, "cancel converted event");
            End();
        }
        field.SetTextWithoutNotify("Prize");
        field.ForceLabelUpdate();
        Note(changes); Note(field.text == "Prize");
        Check(changes == 1 && field.text == "Prize", "silent update");
        Destroy(hud);
        await UniTask.NextFrame();
        Note(field == null);
        End();
        complete = true;
    }
}
