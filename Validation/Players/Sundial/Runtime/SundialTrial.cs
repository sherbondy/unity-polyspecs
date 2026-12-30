using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Threading;
using DG.Tweening;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class SundialTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[4];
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

    void Start(){Trial().Forget();}
    async UniTask Trial(){
        DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
        var go=new GameObject("Stop");
        float progress=0;
        int signals=0;
        var ride=DOTween.Sequence().SetUpdate(UpdateType.Manual);
        ride.Append(go.transform.DOLocalMove(new Vector3(3,4,0),1).SetEase(Ease.Linear));
        ride.Join(DOTween.To(()=>progress,x=>progress=x,20f,1).SetEase(Ease.Linear));
        ride.InsertCallback(.55f,()=>signals++);
        ride.OnComplete(()=>signals+=3);
        var done=ride.AwaitForComplete();
        Note(done.Status==UniTaskStatus.Pending); Note(ride.IsActive()); End();
        for(int i=1;i<=5;i++){
            DOTween.ManualUpdate(.2f,.2f); Note(go.transform.localPosition); Note(progress);Note(signals);
        }
        End();
        await done; Note(signals); Note(go.transform.localPosition); Note(progress);
        Check(signals==4,"callback order"); End();
        var ctl=new CancellationTokenSource();
        var restart=go.transform.DOScale(3f,1).SetUpdate(UpdateType.Manual).SetEase(Ease.Linear);
        var exit=restart.ToUniTask(TweenCancelBehaviour.KillAndCancelAwait,ctl.Token);
        DOTween.ManualUpdate(.25f,.25f);
        Note(go.transform.localScale);ctl.Cancel();
        Note(await exit.SuppressCancellationThrow()); Note(restart.IsActive());
        ctl.Dispose(); Destroy(go); End(); complete=true;
    }
}
