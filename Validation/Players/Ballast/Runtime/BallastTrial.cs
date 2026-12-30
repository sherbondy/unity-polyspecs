using System;
using UnityEngine;
using Cysharp.Threading.Tasks;
using System.Globalization;
using UnityEngine.UI;
using DG.Tweening;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BallastTrial : MonoBehaviour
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
        var host=new GameObject("Show");
        var cam=host.AddComponent<Camera>();
        cam.fieldOfView=55;
        var panel=new GameObject("Score",typeof(RectTransform));
        var score=panel.AddComponent<Text>();
        var seq=DOTween.Sequence().SetUpdate(UpdateType.Manual);
        seq.Append(cam.DOFieldOfView(85,1).SetEase(Ease.Linear));
        seq.Join(score.DOCounter(1000,9000,1,true,CultureInfo.InvariantCulture).SetEase(Ease.Linear));
        var task=seq.AsyncWaitForCompletion();
        var finished=seq.AwaitForComplete();
        Note(!task.IsCompleted); Note(finished.Status==UniTaskStatus.Pending); End();
        for(int i=1;i<=8;i++){
            DOTween.ManualUpdate(.125f,.125f);
            Note(cam.fieldOfView); Note(score.text.Length); Note(score.text==(i+1).ToString()+",000");
            await UniTask.NextFrame();
        }
        End();
        await finished;
        await task;
        Note(task.IsCompleted);Note(cam.fieldOfView);
        Check(score.text=="9,000","counter");Check(cam.fieldOfView==85,"fov");End();
        Destroy(host); Destroy(panel);
        await UniTask.NextFrame();Note(cam==null);Note(score==null);End();complete=true;
    }
}
