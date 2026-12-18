using System;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

// Parameter curves feed scripts and conditions even without visible transforms.
// The same controller also drives a separate, manually evaluated playable.
public sealed class SignalsTrial : MonoBehaviour
{
    public Animator driver, layered, first, custom;
    public RuntimeAnimatorController controller;
    public int checks;
    public string summary;

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Signals step " + checks);
        checks++;
    }

    void Near(float value, float target) => Check(Mathf.Abs(value - target) < .00001f);

    const string Channel = "Hand.Strength";

    void Read(float expected)
    {
        int id = Animator.StringToHash(Channel);
        Check(driver.IsParameterControlledByCurve(Channel));
        Check(driver.IsParameterControlledByCurve(id));
        Check(!driver.IsParameterControlledByCurve("Free"));
        Check(driver.IsParameterControlledByCurve("Count"));
        Near(driver.GetFloat(Channel), expected);
        Near(driver.GetFloat(id), expected);
        Near(driver.GetFloat("Free"), .8f);
        Check(driver.GetInteger("Count") == 5);
    }

    void Sample(float expected)
    {
        driver.Update(.05f);
        Read(expected);
    }

    void SampleGraph()
    {
        var graph = PlayableGraph.Create("Signals");
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        var port = AnimationPlayableOutput.Create(graph, "Play", layered);
        var play = AnimatorControllerPlayable.Create(graph, controller);
        port.SetSourcePlayable(play);
        graph.Play();
        int id = Animator.StringToHash(Channel);
        Check(!play.IsParameterControlledByCurve(id));
        play.SetFloat(Channel, 7);
        graph.Evaluate(0);
        Check(play.IsParameterControlledByCurve(Channel));
        Check(play.IsParameterControlledByCurve(id));
        Near(play.GetFloat(Channel), 7);
        play.Play("Raise", 0, .25f);
        graph.Evaluate(0);
        Near(play.GetFloat(Channel), 1.25f);
        graph.Evaluate(.2f);
        Near(play.GetFloat(Channel), 1.45f);
        play.CrossFadeInFixedTime("Rest", .2f, 0, 0);
        graph.Evaluate(.05f);
        Check(play.IsInTransition(0));
        Near(play.GetAnimatorTransitionInfo(0).normalizedTime, .25f);
        Near(play.GetFloat(Channel), 2.875f);
        for (int i = 0; i < 4; i++) graph.Evaluate(.05f);
        play.SetFloat(id, 99);
        Near(play.GetFloat(id), 7);
        Near(layered.GetFloat(Channel), 3);
        graph.Destroy();
    }

    void Offset(Animator a, float dt, float curve, float position, float scale, float angle)
    {
        a.Update(dt);
        var child = a.transform.GetChild(0);
        Near(a.GetFloat(Channel), curve);
        Near(child.localPosition.x, position);
        Near(child.localScale.y, scale);
        Check(Mathf.Abs(Mathf.DeltaAngle(child.localEulerAngles.z, angle)) < .001f);
    }

    void Layers()
    {
        first.Rebind();
        custom.Rebind();
        Offset(first, 0, 3, 10, 6, 10);
        Offset(custom, 0, 3.3f, 8.5f, 5.4f, 324.423035f);
        Offset(first, .3f, 2.82f, 10.9f, 6.36f, 35.940186f);
        Offset(custom, .3f, 3.12f, 9.4f, 5.76f, 352.983643f);
        Offset(first, .2f, 2.7f, 11.5f, 6.6f, 55.57695f);
        Offset(custom, .2f, 3, 10, 6, 10);
        Offset(first, .05f, 2.67f, 11.65f, 6.66f, 61.026703f);
        Offset(custom, .05f, 2.97f, 10.15f, 6.06f, 14.20334f);
        first.SetLayerWeight(1, 0);
        custom.SetLayerWeight(1, 0);
        Offset(first, .1f, 3, 10, 6, 10);
        Offset(custom, .1f, 3, 10, 6, 10);
        first.SetLayerWeight(1, .3f);
        custom.SetLayerWeight(1, .3f);
        Offset(first, .1f, 2.775f, 11.125f, 6.45f, 52.707787f);
        Offset(custom, .1f, 2.925f, 10.375f, 6.15f, 20.80702f);
    }

    public void Evaluate()
    {
        driver.Rebind();
        driver.Update(0);
        driver.SetFloat(Channel, 8);
        driver.SetFloat("Free", .8f);
        driver.SetInteger("Count", 9);
        Read(3);
        driver.Update(.3f);
        Read(3);
        driver.Play("Raise", 0, .25f);
        driver.Update(0);
        Read(1.25f);
        driver.SetFloat(Animator.StringToHash(Channel), 9, .1f, .2f);
        Read(1.25f);
        Sample(1.3f);
        driver.CrossFadeInFixedTime("Drop", .2f, 0, 0);
        Sample(.7625f);
        Sample(.175f);
        Sample(-.4625f);
        Sample(-1.15f);
        Sample(-1.2f);
        driver.CrossFadeInFixedTime("Rest", .2f, 0, 0);
        Sample(-.1875f);
        Sample(.85f);
        Sample(1.9125f);
        Sample(3);
        Sample(3);
        driver.SetFloat(Channel, 7);
        Sample(3);
        driver.CrossFadeInFixedTime("Raise", .2f, 0, 0);
        Sample(2.5f);
        Sample(2.025f);
        Sample(1.575f);
        Sample(1.15f);
        Sample(1.2f);
        SampleGraph();
        Read(1.2f);
        driver.Rebind();
        driver.Update(0);
        Near(driver.GetFloat(Channel), 3);
        Near(driver.GetFloat("Free"), .25f);
        Layers();
        summary = "Signals PASS";
    }

    void Update()
    {
        if (checks == 0) Evaluate();
    }
}
