using System;
using System.Collections.Generic;
using UnityEngine;
using Cysharp.Threading.Tasks;
using DG.Tweening;
using UnityEngine.UI;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BerylTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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


    public MeshRenderer plate;
    int loops, ended;
    void NoteColor(Vector4 value)
    {
        Note(value.x); Note(value.y); Note(value.z); Note(value.w);
    }
    void Start() { Animate().Forget(); }

    async UniTask Animate()
    {
        DOTween.Init(false, true, LogBehaviour.ErrorsOnly);
        var original = plate.sharedMaterial;
        var ink = plate.material;
        int color = Shader.PropertyToID("_Color");
        var target = new Vector4(.125f, .25f, .5f, 1f);
        NoteColor(ink.GetVector(color));
        Note(ink != original); Note(ink.HasProperty(color));
        Check(ink != original && ink.HasProperty(color), "instanced material");
        End();
        var group = new GameObject("Indicators", typeof(RectTransform));
        group.AddComponent<Canvas>().renderMode = RenderMode.WorldSpace;
        var marker = new GameObject("Marker", typeof(RectTransform));
        marker.transform.SetParent(group.transform, false);
        var display = marker.AddComponent<Image>();
        display.color = Color.white;
        var motion = DOTween.Sequence().SetUpdate(UpdateType.Manual);
        var vector = ink.DOVector(target, color, .5f).SetEase(Ease.Linear);
        var fade = display.DOFade(.25f, .5f).SetEase(Ease.Linear);
        _ = motion.Append(vector);
        _ = motion.Join(fade);
        _ = motion.SetLoops(2, LoopType.Yoyo);
        _ = motion.OnStepComplete(() => loops++);
        _ = motion.OnComplete(() => ended++);
        var done = motion.AwaitForComplete();
        for (int i = 0; i < 8; ++i)
        {
            DOTween.ManualUpdate(.125f, .125f);
            var expected = i < 4 ? (i + 1) * .25f : (7 - i) * .25f;
            Vector4 shown = ink.GetVector(color);
            NoteColor(shown);
            NoteColor(original.GetVector(color));
            NoteColor(plate.sharedMaterial.GetVector("_Color"));
            Note(display.color.a); Note(loops); Note(ended);
            Check(Mathf.Abs(shown.x - (1f - .875f * expected)) < .0001f, "material interpolation");
            Check(Mathf.Abs(display.color.a - (1f - .75f * expected)) < .0001f, "UI interpolation");
            Check(original.GetVector(color).x == 1, "original material");
            End();
            await UniTask.NextFrame();
        }
        await done;
        Note(ended); Note(loops); Note(motion.IsActive());
        Check(ended == 1 && loops == 2, "loop callbacks");
        End();
        Destroy(group);
        complete = true;
    }
}
