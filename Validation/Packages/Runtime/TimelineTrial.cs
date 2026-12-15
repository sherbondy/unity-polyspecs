using UnityEngine;
using UnityEngine.UI;
using DG.Tweening;

public sealed class TimelineTrial : PackageTrial
{
    public Transform actor;
    public Image progress;
    Sequence sequence;
    float meter, automatic, late;
    int autoDone, lateDone;
    Tween autoTween;
    int frame, started, updates, callbacks, laps, completed, killed;
    void Start()
    {
        DOTween.Init(false, true, LogBehaviour.ErrorsOnly);
        autoTween=DOTween.To(()=>automatic,x=>automatic=x,5f,.5f).SetEase(Ease.Linear)
            .SetUpdate(UpdateType.Normal).OnComplete(()=>autoDone++);
        DOTween.To(()=>late,x=>late=x,-3f,.75f).SetEase(Ease.InOutQuad)
            .SetUpdate(UpdateType.Late).OnComplete(()=>lateDone++);
        var goal = new Vector3(.4f, .25f, -.1f);
        sequence = DOTween.Sequence().SetId("level-up").SetUpdate(UpdateType.Manual).SetAutoKill(false);
        sequence.Append(actor.DOLocalMove(goal, .4f).SetEase(Ease.InOutSine));
        sequence.Join(actor.DOScale(1.6f, .3f).SetEase(Ease.OutBack));
        sequence.Insert(.08f, progress.DOFillAmount(1f, .32f).SetEase(Ease.Linear));
        sequence.AppendCallback(() => callbacks++);
        sequence.AppendInterval(.05f);
        sequence.Append(DOTween.To(() => meter, value => meter = value, 10f, .25f).SetEase(Ease.OutQuad));
        sequence.Join(actor.DOLocalRotate(new Vector3(15, 60, 0), .25f));
        sequence.SetLoops(2, LoopType.Yoyo)
            .OnStart(() => started++).OnUpdate(() => updates++).OnStepComplete(() => laps++)
            .OnComplete(() => completed++).OnKill(() => killed++);
    }
    void Update()
    {
        if (complete) return;
        if (frame == 10) autoTween.Pause();
        if (frame == 18) autoTween.Play();
        if (frame == 12) sequence.Pause();
        if (frame == 16) sequence.Play();
        if (frame == 23) sequence.Goto(.38f, true);
        DOTween.ManualUpdate(.02f, .02f);
        Position(actor.localPosition);
        Position(actor.localScale);
        Position(actor.forward);
        Record(progress.fillAmount);
        Record(meter);
        Record(sequence.Elapsed());
        Record(sequence.IsPlaying() ? 1 : 0);
        if (frame >= 12 && frame < 16) Check(!sequence.IsPlaying(), "pause");
        Record(automatic);Record(late);
        if (frame > 10 && frame < 18) Check(!autoTween.IsPlaying(), "automatic pause");
        if (++frame < 80) return;
        Check(autoDone==1 && lateDone==1 && automatic==5 && late==-3, "automatic updates");
        Check(started == 1 && completed == 1 && laps == 2 && callbacks == 2, "sequence event order");
        Check(updates > 50 && Mathf.Abs(meter) < .001f && actor.localPosition.magnitude < .001f, "yoyo reset");
        Record(updates); Record(laps); Record(callbacks);
        sequence.Restart();
        DOTween.ManualUpdate(.1f, .1f);
        Position(actor.localPosition);
        Check(sequence.IsPlaying(), "restart");
        DOTween.Kill("level-up");
        Check(killed == 1 && !sequence.IsActive(), "kill by id");
        Finish();
    }
}
