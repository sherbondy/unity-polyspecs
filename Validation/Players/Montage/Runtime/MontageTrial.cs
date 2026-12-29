using System;
using UnityEngine;
using UnityEngine.Playables;
using UnityEngine.Timeline;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MontageTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[20];
    public float[] samples = new float[8400];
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

    public TrackAsset score, beacon;
    public PlayableDirector director;
    public GameObject target;
    public Transform moving;
    TimelineClip left, right, visible;

    void Start()
    {
        foreach(var c in score.GetClips())
        {
            if(c.displayName == "First") left = c;
            if(c.displayName == "Last") right = c;
        }
        foreach(var c in beacon.GetClips()) { visible = c; break; }
        Check(left != null && right != null && visible != null, "Track clips");
        Check(left.GetParentTrack()==score && visible.GetParentTrack()==beacon,"Track identity");
        Check(left.animationClip != null && visible.animationClip == null,"Animation reference");
        director.Play();
    }

    void Record(TimelineClip c)
    {
        Note((float)c.start); Note((float)c.duration); Note((float)c.end);
        Note((float)c.timeScale); Note((float)c.clipIn); Note((int)c.clipCaps);
        Note((float)c.easeInDuration); Note((float)c.easeOutDuration);
        Note((float)c.blendInDuration); Note((float)c.blendOutDuration);
        Note((float)c.mixInDuration); Note((float)c.mixOutDuration);
        Note(c.hasBlendIn?1:0); Note(c.hasBlendOut?1:0);
        Note(c.mixInPercentage); Note(c.mixOutPercentage);
        Note((float)c.mixOutTime); Note((float)c.easeOutTime);
        Note((int)c.blendInCurveMode); Note((int)c.blendOutCurveMode);
        Note((float)c.extrapolatedStart); Note((float)c.extrapolatedDuration);
        Note(c.hasPreExtrapolation?1:0); Note(c.hasPostExtrapolation?1:0);
        Note((int)c.preExtrapolationMode); Note((int)c.postExtrapolationMode);
        Note(c.recordable?1:0); Note(c.hasCurves?1:0);
        Note(c.displayName=="Edited"?1:0);
        for (int i=-1; i<=9; i++)
        {
            double t = i*.5;
            Note((float)c.ToLocalTime(t)); Note((float)c.ToLocalTimeUnbound(t));
            Note(c.EvaluateMixIn(t)); Note(c.EvaluateMixOut(t));
            Note(c.IsExtrapolatedTime(t)?1:0);
            Note(c.IsPreExtrapolatedTime(t)?1:0); Note(c.IsPostExtrapolatedTime(t)?1:0);
        }
    }

    void Update()
    {
        if(complete) return;
        switch(stage)
        {
            case 1: left.displayName = "Edited"; left.clipIn=.25; left.timeScale=.5; break;
            case 2: left.easeInDuration=1.5; left.easeOutDuration=1.5; left.ConformEaseValues(); break;
            case 3: left.blendInDuration=1.25; left.blendOutDuration=.25; break;
            case 4:
                left.blendInCurveMode=TimelineClip.BlendCurveMode.Manual;
                left.blendOutCurveMode=TimelineClip.BlendCurveMode.Manual;
                left.mixInCurve=AnimationCurve.Linear(0,0,1,1);
                left.mixOutCurve=AnimationCurve.Linear(0,1,1,0);
                break;
            case 5: visible.start=.25; visible.duration=.5; visible.timeScale=2; visible.clipIn=1; break;
            case 6: right.duration=1; break;
            case 7: right.start=4; break;
            case 8: left.duration=1.5; left.timeScale=0; left.clipIn=-1; break;
            case 9: left.timeScale=2; left.clipIn=.25; break;
            case 10: left.start=-1; break;
            case 11: left.start=.5; right.start=2.5; visible.duration=1.5; break;
            case 12: right.start=1.25; break;
            case 13:
                left.mixOutCurve=AnimationCurve.Linear(0,1,1,.25f);
                right.start=1;
                break;
            case 14:
                right.blendInCurveMode=TimelineClip.BlendCurveMode.Manual;
                right.mixInCurve=AnimationCurve.Linear(0,.25f,1,.75f);
                right.duration=1.5;
                break;
            case 15:
                left.blendOutCurveMode=TimelineClip.BlendCurveMode.Auto;
                right.blendInCurveMode=TimelineClip.BlendCurveMode.Auto;
                right.start=1.375;
                break;
            case 16: right.start=.75; right.duration=.5; break;
            case 17: right.start=.5; break;
            case 18: right.start=.25; right.duration=1; break;
            case 19: left.start=2; break;
        }
        director.RebuildGraph();
        director.time = stage % 4 * .5 + .375;
        director.Evaluate();
        Note((float)director.time); Note((float)director.duration);
        Note((float)score.start); Note((float)score.end); Note((float)score.duration);
        Note((float)beacon.start); Note((float)beacon.end); Note((float)beacon.duration);
        Note(target.activeSelf?1:0);
        Note(moving.localScale.x);
        Record(left); Record(right); Record(visible);
        Check(left.GetParentTrack()==score && right.GetParentTrack()==score, "Parent after edit");
        End();
        if (stage == sections.Length) { complete = true; director.Stop(); }
    }
}
