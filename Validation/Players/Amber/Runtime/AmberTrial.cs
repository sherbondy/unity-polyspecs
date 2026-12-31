using System;
using System.Collections.Generic;
using UnityEngine;
using TMPro;
using Cysharp.Threading.Tasks;
using DamageNumbersPro;
// The installed runtime still sets Renderer.allowOcclusionWhenDynamic.
#pragma warning disable CS0618
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AmberTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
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
    int returns;

    void Start() => Round().Forget();

    async UniTask Round()
    {
        var font = TMP_FontAsset.CreateFontAsset(sourceFont, 40, 5,
            UnityEngine.TextCore.LowLevel.GlyphRenderMode.SDFAA, 512, 512);
        font.isMultiAtlasTexturesEnabled = true;
        bool added = font.TryAddCharacters("0123456789+é", out string missing);
        Note(added); Note(string.IsNullOrEmpty(missing)); Note(font.isMultiAtlasTexturesEnabled);
        Note(font.atlasWidth); Note(font.atlasHeight);
        Check(added && font.HasCharacter('8'), "numeric font");
        End();

        var origin = new GameObject("Reward");
        origin.SetActive(false);
        var text = new GameObject("TMP", typeof(RectTransform));
        text.transform.SetParent(origin.transform, false);
        var label = text.AddComponent<TextMeshPro>();
        label.font = font;
        label.fontSize = 32;
        label.rectTransform.sizeDelta = new Vector2(280, 80);
        label.text = "0";
        DamageNumber.NewMesh("MeshA", origin.transform);
        DamageNumber.NewMesh("MeshB", origin.transform);
        var prefab = origin.AddComponent<DamageNumberMesh>();
        prefab.permanent = true;
        prefab.enablePooling = true;
        prefab.enableLerp = false;
        prefab.enableScaleFadeIn = false;
        prefab.enableOffsetFadeIn = false;
        prefab.GetReferences();
        Note(prefab.GetTextMesh() == label);
        Note(prefab.GetFontMaterial() == font);
        Note(prefab.IsMesh());
        Check(prefab.GetFontMaterial() == font && prefab.IsMesh(), "score prefab");
        End();

        var reward = prefab.Spawn(Vector3.zero, 18f);
        Note(reward != prefab); Note(reward.gameObject.activeSelf);
        Note(reward.GetFontMaterial() == font);
        Check(reward != prefab && reward.GetTextMesh() != label, "independent label");
        End();
        await UniTask.NextFrame();
        await UniTask.NextFrame();
        reward.OnDespawn += () => returns++;
        Inspect(reward, "18");
        End();

        reward.number = 782;
        reward.SetColor(new Color(.25f,.5f,.75f,1f));
        reward.UpdateText();
        Inspect(reward, "782");
        End();

        reward.DestroyDNP();
        Note(returns); Note(reward.gameObject.activeSelf);
        Check(returns == 1 && !reward.gameObject.activeSelf, "returned to pool");
        End();
        await UniTask.NextFrame();
        var next = prefab.Spawn(Vector3.zero, 7f);
        Note(next == reward); Note(next.GetFontMaterial() == font);
        Check(next == reward && next.GetFontMaterial() == font, "font survives reuse");
        await UniTask.NextFrame();
        await UniTask.NextFrame();
        Inspect(next, "7");
        End();
        next.DestroyDNP();
        Note(next.gameObject.activeSelf);
        Note(returns); Note(origin.activeSelf);
        Note(label.text == "0");
        Check(!next.gameObject.activeSelf && !origin.activeSelf && label.text == "0", "retired");
        End();
        complete = true;
    }

    void Inspect(DamageNumber score, string digits)
    {
        var tmp = score.GetTextMesh();
        Note(tmp.text.Contains(digits)); Note(tmp.textInfo.characterCount);
        var a = score.transform.Find("MeshA").GetComponent<MeshFilter>().sharedMesh;
        var b = score.transform.Find("MeshB").GetComponent<MeshFilter>().sharedMesh;
        Note(a != null); Note(a == b);
        Note(a.vertexCount); Note(a.triangles.Length); Note(a.colors32.Length); Note(a.uv.Length);
        Note(a.bounds.size.x > 0); Note(a.bounds.size.y > 0);
        Check(a == b && a.vertexCount >= digits.Length * 4 && tmp.text.Contains(digits), "score geometry");
    }
}
