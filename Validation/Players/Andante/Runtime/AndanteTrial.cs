using System;
using UnityEngine;
using TMPro;
using UnityEngine.Timeline;
using UnityEngine.Playables;
using UnityEngine.Animations;
using global::Timeline.Samples;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class AndanteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[24];
    public float[] samples = new float[1024];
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

    public PlayableDirector director;
    public TrackAsset pace;
    public Transform moving;
    public TMP_Text caption;
    TimelineClip ramp;
    PlayableGraph graph;
    ScriptPlayable<TimeDilationBehaviour> direct;
    static readonly float[] times = { 0f, .125f, .25f, .375f, .5f, .75f, 1f, 1.25f, 1.5f, 1.625f, 1.75f, 1.875f, 2f, 2.25f,
        2.5f, 2.75f, 3f, 3.125f, 3.24f, .75f, 2f, 1.75f, 0f, 1f };

    void Start()
    {
        foreach (var clip in pace.GetClips()) { ramp = clip; break; }
        Check(ramp != null && ramp.hasCurves && !pace.hasCurves, "Speed ramp binding");
        graph = PlayableGraph.Create("Direct");
        graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
        direct = ScriptPlayable<TimeDilationBehaviour>.Create(graph);
        direct.SetAnimatedProperties(ramp.curves);
        var output = ScriptPlayableOutput.Create(graph, "Observe");
        output.SetSourcePlayable(direct);
        graph.Play();
        director.Play();
    }

    void Record()
    {
        var c = caption.color;
        var p = moving.position;
        var q = moving.rotation;
        var message = caption.text;
        Note(message == "Ready" ? 1 : message == "North" ? 2 : message == "West" ? 3 : 0);
        Note(caption.fontSize);
        Note(c.r); Note(c.g); Note(c.b); Note(c.a);
        Note(p.x); Note(p.y); Note(p.z);
        Note(q.x); Note(q.y); Note(q.z); Note(q.w);
        Note(Time.timeScale);
        Note(direct.GetBehaviour().timeScale);
        Note((float)director.time);
        Note((float)director.duration);
        Note((float)ramp.start); Note((float)ramp.duration);
        Note(ramp.hasCurves ? 1 : 0);
        Note(ramp.curves.length);
    }
    void Update()
    {
        if (complete) return;
        float t = times[stage];
        direct.SetTime(Mathf.Max(0,t-.25f));
        graph.Evaluate(0);
        director.time = t;
        director.Evaluate();
        Record();
        Check(caption.text == "Ready" || caption.text == "North" || caption.text == "West", "Caption text");
        if (t >= .25f && t < 3.25f)
            Check(Mathf.Abs(Time.timeScale-direct.GetBehaviour().timeScale) < .0001f, "Direct curve and Timeline");
        if (stage == times.Length-1)
        {
            director.Stop();
            graph.Destroy();
            Time.timeScale = 1;
            complete = true;
        }
        End();
    }
}
