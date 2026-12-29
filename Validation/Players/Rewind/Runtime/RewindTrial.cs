using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class RewindTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[11];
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

    public Animator motor;
    public Transform spindle;
    public Light bulb;
    static readonly int idle = Animator.StringToHash("Base Layer.Swing");
    static readonly int run = Animator.StringToHash("Base Layer.Return");

    void Read()
    {
        Note((int)motor.recorderMode);
        Note(motor.recorderStartTime);
        Note(motor.recorderStopTime);
        if(motor.recorderMode == AnimatorRecorderMode.Playback) Note(motor.playbackTime);
        var a = motor.GetCurrentAnimatorStateInfo(0);
        Note(a.normalizedTime);
        Note(a.fullPathHash == idle);
        Note(a.fullPathHash == run);
        Note(motor.IsInTransition(0));
        Note(motor.GetFloat("Reach"));
        Note(spindle.localPosition);
        Note(spindle.localRotation);
        Note(spindle.localScale);
        Note(bulb.intensity);
    }

    void Tick(float seconds)
    {
        motor.Update(seconds);
        Read();
    }

    void Take(int capacity, bool transition)
    {
        motor.Play(idle, 0, 0);
        motor.SetFloat("Reach", .125f);
        motor.Update(0);
        motor.StartRecording(capacity);
        Check(motor.recorderMode==AnimatorRecorderMode.Record, "Recording active");
        Check(motor.recorderStartTime==-1 && motor.recorderStopTime==-1, "No frames yet");
        Read();
        for (int i = 0; i < 10; i++) {
            motor.SetFloat("Reach", (i + 1) * .125f);
            if (i == 4 && transition) motor.CrossFade(run, .375f, 0, 0);
            Tick(i % 2 == 0 ? .0625f : .125f);
        }
        motor.StopRecording();
        Check(motor.recorderMode==AnimatorRecorderMode.Offline, "Recording stopped");
        Check(motor.recorderStopTime==.875f, "First sample defines zero");
        Check(motor.recorderStartTime==(capacity==4 ? .5625f : 0f), "Retained time span");
        Read();
        motor.Update(.125f);
        Read();
        motor.StartPlayback();
        Check(motor.recorderMode==AnimatorRecorderMode.Playback, "Playback active");
        Read();
    }

    void Seek(float fraction)
    {
        motor.playbackTime = Mathf.Lerp(motor.recorderStartTime, motor.recorderStopTime, fraction);
        Tick(0);
    }

    void Finish()
    {
        motor.StopPlayback();
        Check(motor.recorderMode==AnimatorRecorderMode.Offline, "Playback stopped");
        Read();
        Tick(.25f);
    }

    void Update()
    {
        if (complete) return;
        switch (stage) {
            case 0: Take(12,false); break;
            case 1: Seek(0); Seek(1); Seek(.5f); break;
            case 2: Seek(.125f); Seek(.8f); Tick(.125f); break;
            case 3: Finish(); break;
            case 4: Take(4,false); break;
            case 5: Seek(0); Seek(.25f); Seek(.975f); Seek(.5f); break;
            case 6: Finish(); break;
            case 7: Take(0,true); break;
            case 8: Seek(0); Seek(.3125f); Seek(.4f); Seek(.5f); break;
            case 9:
                Seek(.625f);
                Check(motor.IsInTransition(0), "Fade active");
                Seek(.6875f); Seek(.75f); Seek(.78125f); Seek(.8125f);
                Seek(1);
                Check(!motor.IsInTransition(0) && motor.GetCurrentAnimatorStateInfo(0).fullPathHash==run, "Arrived");
                Seek(.6f);
                Check(motor.GetFloat("Reach")==.75f, "Discrete value before the cursor");
                break;
            case 10: Finish(); complete = true; break;
        }
        End();
    }
}
