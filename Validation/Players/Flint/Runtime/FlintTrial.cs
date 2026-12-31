using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;
using RootMotion.FinalIK;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FlintTrial : MonoBehaviour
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


    public Animation legacy;
    public Animator animator;
    int ordinal, received, signaled;
    Transform messageTarget;

    void Latch()
    {
        signaled = ++ordinal;
    }

    void Picked(Transform target)
    {
        messageTarget = target;
        received = ++ordinal;
    }

    void Trace(AnimationCurve curve, float height)
    {
        Note(curve.length);
        Note(curve.Evaluate(0f));
        Note(curve.Evaluate(.5f));
        Note(curve.Evaluate(1f));
        Check(curve.length == 3 && curve[1].value == height, "step height");
        var keys = curve.keys;
        for (int i = 0; i < keys.Length; i++)
        {
            Note(keys[i].time); Note(keys[i].value);
            Note(keys[i].inTangent); Note(keys[i].outTangent);
        }
        End();
    }

    void Pose(bool shifted)
    {
        animator.Update(0f);
        var state = animator.GetCurrentAnimatorStateInfo(0);
        Note(state.IsName("Catch"));
        Note(state.IsName("Rest"));
        Note(animator.IsInTransition(0));
        Note(animator.applyRootMotion);
        Check(state.IsName(shifted ? "Catch" : "Rest"), "controller state");
        End();
    }

    void Start()
    {
        var solver = new IKSolverVR();
        solver.locomotion.stepHeight = null;
        solver.locomotion.heelHeight = new AnimationCurve();
        solver.DefaultAnimationCurves();
        Trace(solver.locomotion.stepHeight, .03f);
        Trace(solver.locomotion.heelHeight, .03f);
        var step = solver.locomotion.stepHeight;
        step.AddKey(.25f, .046875f);
        solver.DefaultAnimationCurves();
        Note(step.length); Note(step.Evaluate(.25f));
        Note(solver.locomotion.stepHeight.length);
        Check(solver.locomotion.stepHeight == step && step.length == 4, "authored curve");
        End();
        Pose(false);
        var events = new InteractionObject.InteractionEvent {
            pickUp = true,
            unityEvent = new UnityEvent(),
            animations = new[] {
                new InteractionObject.AnimatorEvent { animation = legacy, animationState = "Catch", layer = 3, crossfadeTime = 0f, resetNormalizedTime = true },
                new InteractionObject.AnimatorEvent { animator = animator, animationState = "Catch", layer = 0, crossfadeTime = 0f }
            },
            messages = new[] { new InteractionObject.Message { recipient = gameObject, function = nameof(Picked) } }
        };
        events.unityEvent.AddListener(Latch);
        events.Activate(legacy.transform);
        Note(ordinal);
        Note(signaled);
        Note(received);
        Note(messageTarget == legacy.transform);
        Check(signaled == 1 && received == 2 && messageTarget == legacy.transform, "interaction order and payload");
        End();
        Pose(true);
        var action = legacy["Catch"];
        Note(action.layer); Note(action.length);
        Note(legacy.IsPlaying("Catch"));
        Note(action.normalizedTime);
        Check(action.layer == 3 && legacy.IsPlaying("Catch"), "legacy crossfade");
        End();
        action.normalizedTime = .5f;
        legacy.Sample();
        var arm = legacy.transform.GetChild(0);
        Note(arm.localPosition);
        Check(Mathf.Abs(arm.localPosition.y - .5f) < .001f, "sampled legacy clip");
        End();
        events.unityEvent.RemoveListener(Latch);
        events.animations[0].resetNormalizedTime = false;
        events.animations[1].resetNormalizedTime = true;
        events.Activate(animator.transform);
        Note(ordinal); Note(signaled); Note(received); Note(messageTarget == animator.transform);
        Note(action.normalizedTime);
        Check(signaled == 1 && received == 3 && messageTarget == animator.transform, "second activation");
        End();
        complete = true;
    }
}
