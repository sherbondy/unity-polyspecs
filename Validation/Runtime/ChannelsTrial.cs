using System;
using UnityEngine;

// Compare script reads from the same animated channels in Unity and Lens.
public sealed class ChannelsTrial : MonoBehaviour
{
    [Serializable]
    public struct Stats { public float rate; }
    public Stats state;
    public float[] samples = new float[] { 2f, 4f };
    public bool stateEnabled;
    public int counter;
    public Animator driver;
    public Renderer surface;
    public ParticleSystem emitter;
    public CanvasGroup group;
    public RectTransform child;
    public int checks;
    public string summary;

    void Near(float actual, float expected)
    {
        if (!(Mathf.Abs(actual - expected) < .0004f))
            throw new InvalidOperationException("Channels " + checks + " read " + actual + " expected " + expected);
        checks++;
    }

    void Sample(float t, bool changed)
    {
        driver.Play("Move", 0, t);
        driver.Update(0);
        Near(state.rate, t * 6 + 1);
        Near(samples[0], 2);
        // Unity excludes list and array elements from animatable script fields.
        Near(samples[1], 4);
        Near(counter, t < .5f ? 7 : 9);
        Near(stateEnabled ? 1 : 0, t < .5f ? 0 : 1);
        var block = new MaterialPropertyBlock();
        surface.GetPropertyBlock(block);
        Near(block.GetColor("_BaseColor").r, .3f + .6f * t);
        Near(block.GetColor("_BaseColor").b, changed ? 1 : 0);
        Near(block.GetFloat("_Metallic"), .1f + .8f * t);
        Near(block.GetFloat("_Extra"), changed ? .27f : 0);
        var uv = block.GetVector("_BaseMap_ST");
        Near(uv.x, 1 + 2 * t);
        Near(uv.y, .5f);
        Near(uv.z, .2f - .4f * t);
        Near(uv.w, 0);
        Near(block.GetVector("_OtherVector").w, 1 - 2 * t);
        Near(block.GetColor("_OtherColor").a, .3f + .5f * t);
        surface.GetPropertyBlock(block, 0);
        Near(block.GetFloat("_OnlyHere"), changed ? 7 : 0);
        Near(block.GetFloat("_Metallic"), 0);
        Near(surface.sharedMaterial.GetFloat("_Metallic"), .36f);
        Near(child.anchorMin.x, .15f);
        Near(child.anchorMin.y, .2f + .15f * t);
        Near(child.anchorMax.x, .65f + .2f * t);
        Near(child.anchorMax.y, .75f);
        Near(child.anchoredPosition.x, -10f + 34f * t);
        Near(child.anchoredPosition.y, 15);
        Near(child.sizeDelta.y, 20f - 32f * t);
        Near(child.rect.width, 400 * (.5f + .2f * t) + 40f);
        Near(child.rect.height, 200 * (.55f - .15f * t) + 20f - 32f * t);
        Near(child.pivot.x, .25f + .5f * t);
        Near(Mathf.DeltaAngle(child.localEulerAngles.z, 15 + 50 * t), 0);
        Near(group.alpha, .12f + .8f * t);
        Near(emitter.emission.rateOverTime.constant, 3f + 17f * t);
        Near(emitter.main.startSize.constantMin, .03f + .08f * t);
        Near(emitter.main.startSize.constantMax, .1f + .6f * t);
        Near(emitter.main.startSpeed.constant, 1 - t);
        Near(emitter.main.startColor.color.a, .5f + .4f * t);
        Near(emitter.main.startColor.color.g, .2f + .6f * t);
    }

    public void Evaluate()
    {
        driver.Rebind();
        Sample(.25f, false);
        var block = new MaterialPropertyBlock();
        block.SetFloat("_Extra", .27f);
        block.SetColor("_BaseColor", Color.blue);
        surface.SetPropertyBlock(block);
        block.Clear();
        block.SetFloat("_OnlyHere", 7);
        surface.SetPropertyBlock(block, 0);
        Sample(.75f, true);
        Sample(.875f, true);
        Sample(.125f, true);
        summary = "Channels PASS";
    }

    void Update()
    {
        if (checks == 0) Evaluate();
    }
}
