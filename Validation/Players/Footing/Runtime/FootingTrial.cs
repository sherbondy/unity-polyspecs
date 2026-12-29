using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class FootingTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[50];
    public float[] samples = new float[10240];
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

    public Animator walker;
    public float period;
    static readonly Vector3 goal = new Vector3(1.5f,.5f,2.25f);
    static readonly Quaternion facing = Quaternion.Euler(0,60,0);
    static readonly int march = Animator.StringToHash("Base Layer.Walk");

    void StartMove(float time = 0)
    {
        if (walker.isMatchingTarget) walker.InterruptMatchTarget(false);
        walker.speed = 1;
        walker.transform.SetPositionAndRotation(new Vector3(.5f,0,-.25f), Quaternion.Euler(0,15,0));
        walker.Play(march, 0, time);
        walker.Update(0);
    }

    void Record(bool readTarget)
    {
        var info = walker.GetCurrentAnimatorStateInfo(0);
        Note(info.normalizedTime);
        Note(walker.isMatchingTarget);
        Note(walker.rootPosition);
        Note(walker.rootRotation);
        Note(walker.transform.position);
        Note(walker.transform.rotation);
        Note(walker.deltaPosition);
        Note(walker.deltaRotation);
        if (readTarget) { Note(walker.targetPosition); Note(walker.targetRotation); }
    }

    void Update()
    {
        if (complete) return;
        var full = new MatchTargetWeightMask(Vector3.one, 1);
        if (stage < 6) {
            StartMove();
            walker.SetTarget((AvatarTarget)stage, .75f);
            walker.Update(period * .125f);
            Check(walker.isHuman && walker.GetCurrentAnimatorStateInfo(0).fullPathHash == march, "Humanoid walk");
            Record(true);
            walker.SetTarget((AvatarTarget)stage, 1.25f);
            walker.Update(period * .25f);
            Record(true);
        } else if (stage == 6) {
            StartMove();
            walker.rootPosition = goal;
            walker.rootRotation = facing;
            Record(false);
            walker.Update(period * .125f);
            Record(false);
        } else if (stage == 30) {
            walker.applyRootMotion = false;
            StartMove();
            walker.SetTarget(AvatarTarget.Body, .75f);
            walker.MatchTarget(goal, facing, AvatarTarget.Root, full, .25f, .75f);
            walker.Update(period * .375f);
            Record(true);
            walker.Update(period * .5f);
            Record(true);
            walker.applyRootMotion = true;
        } else if (stage == 31 || stage == 32) {
            StartMove(1.125f);
            walker.SetTarget(stage == 31 ? AvatarTarget.Root : AvatarTarget.RightFoot, .75f);
            walker.Update(period * .125f);
            Record(true);
            walker.SetTarget(stage == 31 ? AvatarTarget.Root : AvatarTarget.RightFoot, .125f);
            walker.Update(period * .25f);
            Record(true);
        } else if (stage == 34 || stage == 36) {
            walker.applyRootMotion = false;
            StartMove();
            walker.MatchTarget(goal, facing, AvatarTarget.Root, full, .25f, .75f);
            walker.Update(period * .375f);
            Record(true);
            if (stage == 34) walker.CrossFade("Base Layer.Run", .25f, 0, 0);
            else walker.InterruptMatchTarget(false);
            walker.Update(period * .25f);
            Record(true);
            walker.Update(period * .5f);
            Record(true);
        } else if (stage == 35 || stage == 37) {
            walker.applyRootMotion = true;
            StartMove(stage==35 ? 0f : 2f);
            walker.SetTarget(AvatarTarget.RightFoot, .625f);
            walker.Update(period * .125f);
            Record(true);
            walker.SetTarget(AvatarTarget.Root, 2.25f);
            walker.Update(period * .25f);
            Record(true);
        } else if (stage == 38 || stage == 39) {
            StartMove();
            Record(true);
            walker.SetTarget(AvatarTarget.RightFoot, .625f);
            Record(true);
            walker.Update(period * .125f);
            Record(true);
            if (stage == 39) walker.applyRootMotion = false;
            Record(true);
            walker.Update(period * .25f);
            Record(true);
            walker.Update(period * .5f);
            Record(true);
            if (stage == 39) walker.applyRootMotion = true;
        } else if (stage == 40) {
            StartMove();
            walker.SetTarget(AvatarTarget.Root, .75f);
            walker.Update(period * .25f);
            Record(true);
            walker.transform.SetPositionAndRotation(goal, facing);
            Record(true);
            walker.Update(0);
            Record(true);
            walker.Update(period * .125f);
            Record(true);
            walker.applyRootMotion = false;
            Record(true);
            walker.applyRootMotion = true;
            Record(true);
        } else if (stage >= 41) {
            Record(true);
            StartMove();
            Record(true);
            if (stage == 41) walker.SetTarget(AvatarTarget.Root,1.25f);
            if (stage == 42) walker.SetTarget(AvatarTarget.LeftFoot,.25f);
            if (stage == 45) walker.SetTarget(AvatarTarget.LeftHand,.25f);
            if (stage == 46) walker.SetTarget(AvatarTarget.RightHand,.5f);
            if (stage == 47) walker.SetTarget(AvatarTarget.Body,.75f);
            if (stage == 49) walker.SetTarget(AvatarTarget.RightFoot,.25f);
            Record(true);
            walker.Update(period * .375f);
            Record(true);
            if(stage==43||stage==48)walker.MatchTarget(goal,facing,AvatarTarget.RightFoot,full,.25f,.75f);
            Record(true);
            walker.Update(period * .25f);
            Record(true);
            if(stage==49)walker.applyRootMotion=false;
            walker.Update(period * .25f);
            Record(true);
            if(stage==49)walker.applyRootMotion=true;
        } else if (stage == 33) {
            StartMove();
            walker.transform.SetPositionAndRotation(goal, facing);
            Record(false);
            walker.Update(0);
            Record(false);
        } else {
            var limb = stage >= 17 && stage <= 21 ? (AvatarTarget)(stage - 16) : AvatarTarget.Root;
            walker.feetPivotActive = stage == 26 || stage == 29 ? 0 : stage == 27 ? .5f : 1;
            StartMove(stage==12 ? .5f : stage==22 ? .875f : stage==23 ? .25f : 0);
            if (stage == 8) { full.positionXYZWeight = new Vector3(1,.25f,0); full.rotationWeight = .5f; }
            Note(full.positionXYZWeight);
            Note(full.rotationWeight);
            if (stage == 24) walker.MatchTarget(goal, facing, limb, full, .4f, .7f);
            else if (stage == 25) walker.MatchTarget(goal, Quaternion.Euler(20,-110,15), limb, full, .25f, .75f);
            else if (stage == 9) walker.MatchTarget(goal, facing, limb, full, .25f);
            else if (stage == 10) walker.MatchTarget(goal, facing, limb, full, .25f, 1.25f);
            else if (stage != 7 && stage!=28 && stage!=29) walker.MatchTarget(goal, facing, limb, full, .25f, .75f, stage!=16);
            Note(walker.isMatchingTarget);
            if (stage == 11) walker.MatchTarget(Vector3.back, Quaternion.identity, limb, full, .5f, .75f);
            for (int i=1;i<=11;i++) {
                if (i==5) {
                    if (stage==13) walker.InterruptMatchTarget(false);
                    if (stage==14) walker.InterruptMatchTarget();
                    if (stage==15 || stage==16 || stage>=26) walker.CrossFade("Base Layer.Run", .25f, 0, 0);
                }
                walker.Update(period * .125f);
                if (i==6 && (stage == 11 || stage==14 || stage==15 || stage==25))
                    Check(!walker.isMatchingTarget && Vector3.Distance(walker.rootPosition,walker.transform.position) < .001f,"Root after deadline");
                if (i==6 && (stage==11 || stage==25))
                    Check(Vector3.Distance(walker.transform.position,goal)<.001f, "Reached the root target");
                Record(false);
            }
        }
        walker.speed = 0;
        Check(!float.IsNaN(walker.rootPosition.x) && !float.IsInfinity(walker.deltaPosition.z), "Finite motion");
        if (stage == 49) complete = true;
        End();
    }
}
