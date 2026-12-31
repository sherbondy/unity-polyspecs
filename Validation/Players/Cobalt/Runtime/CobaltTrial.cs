using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using DamageNumbersPro;
// The installed runtime still sets Renderer.allowOcclusionWhenDynamic.
#pragma warning disable CS0618
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CobaltTrial : MonoBehaviour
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


    public Material ink;
    int fired, tick;
    GameObject plate;
    void Hide()
    {
        fired++;
        plate.SetActive(false);
    }

    void RecordRenderer(MeshRenderer r)
    {
        Note(r.receiveShadows); Note(r.allowOcclusionWhenDynamic);
        Note((int)r.lightProbeUsage); Note((int)r.reflectionProbeUsage);
        Note((int)r.shadowCastingMode);
        Note(r.enabled);
        End();
    }

    void Start()
    {
        gameObject.layer = 5;
        transform.localScale = new Vector3(3, 5, 2);
        transform.localPosition = new Vector3(1, -3, 1);
        plate = DamageNumber.NewMesh("Score", transform);
        Note(plate.layer); Note(plate.name == "Score");
        Note(plate.transform.localPosition); Note(plate.transform.localScale); Note(plate.transform.localRotation);
        Check(plate.layer == gameObject.layer && plate.transform.parent == transform, "label parent");
        Check(plate.GetComponent<MeshFilter>() != null, "label geometry");
        End();
        var r = plate.GetComponent<MeshRenderer>();
        RecordRenderer(r);
        Check(!r.allowOcclusionWhenDynamic && !r.receiveShadows &&
            r.lightProbeUsage == LightProbeUsage.Off && r.reflectionProbeUsage == ReflectionProbeUsage.Off &&
            r.shadowCastingMode == ShadowCastingMode.Off, "label probes and shadows");
        r.reflectionProbeUsage = ReflectionProbeUsage.BlendProbes;
        r.lightProbeUsage = LightProbeUsage.BlendProbes;
        r.allowOcclusionWhenDynamic = true;
        r.receiveShadows = true;
        r.shadowCastingMode = ShadowCastingMode.TwoSided;
        RecordRenderer(r);

        var filter = plate.GetComponent<MeshFilter>();
        var m = new Mesh();
        m.vertices = new[] { Vector3.zero, Vector3.up, Vector3.right };
        m.triangles = new[] { 0, 1, 2 };
        filter.sharedMesh = m;
        r.sharedMaterial = ink;
        var copy = r.material;
        int key = Shader.PropertyToID("_Color");
        Note(copy != ink); Note(copy == r.sharedMaterial);
        Note(copy.HasProperty(key));
        copy.SetVector(key, new Vector4(.25f, .5f, .75f, 1f));
        Vector4 tint = copy.GetVector(key);
        Note(tint.x); Note(tint.y); Note(tint.z); Note(tint.w);
        Note(ink.GetVector(key).x);
        Check(copy != ink && tint.z == .75f && ink.GetVector(key).x == 1, "per-label color");
        End();

        Note(IsInvoking(nameof(Hide))); Note(IsInvoking());
        Invoke(nameof(Hide), 2f);
        Note(IsInvoking(nameof(Hide)));
        Check(IsInvoking(nameof(Hide)), "queued hide");
        CancelInvoke(nameof(Hide));
        Note(IsInvoking()); Note(fired);
        Check(!IsInvoking() && plate.activeSelf, "cancel by name");
        End();
        InvokeRepeating(nameof(Hide), 3f, 1f);
        Invoke(nameof(Hide), 4f);
        Note(IsInvoking(nameof(Hide))); Note(IsInvoking());
        CancelInvoke(nameof(Hide));
        Note(IsInvoking(nameof(Hide))); Note(IsInvoking());
        Check(!IsInvoking(), "cancel all matches");
        End();

        Invoke(nameof(Hide), .05f);
        Note(plate.activeSelf);
        Note(IsInvoking(nameof(Hide)));
        End();
    }
    void Update()
    {
        if (complete || ++tick < 12) return;
        Note(plate.activeSelf); Note(fired); Note(IsInvoking(nameof(Hide)));
        Check(!plate.activeSelf && fired == 1 && !IsInvoking(), "settled hide");
        End();
        plate.SetActive(true);
        var r = plate.GetComponent<MeshRenderer>();
        Check(r.allowOcclusionWhenDynamic && r.receiveShadows && r.shadowCastingMode == ShadowCastingMode.TwoSided, "reactivated");
        RecordRenderer(r);
        complete = true;
    }
}
#pragma warning restore CS0618
